//! `reference_tiles`: a catalogued Solar System body's surface without a
//! campaign. The size comparison and any other reference view show Mars,
//! Venus or the Moon as their own faces from `packs/base-sol`'s measured
//! values. The Solar System is entered as the start sheet's door enters it,
//! into a private reference universe kept apart from the campaign (never
//! saved, never in its chronicle), and read with `resolved_system`. The
//! reference universe is kept, so its worlds' orbit runs are reused, until
//! the stack is loaded again.

use crate::protocol::args;
use crate::protocol::{Request, Response};
use crate::{err, Kernel, Universe};

const SYSTEM: &str = "u:reference/sys:sol";

/// A sheet's own spelling of its system's age (`sheets` holds it in seconds).
pub(crate) const SHEET_AGE: &str = "system.age_gyr";

/// The base-sol sheet, as built in.
pub(crate) fn sol() -> &'static serde_json::Value {
    static SOL: std::sync::OnceLock<serde_json::Value> = std::sync::OnceLock::new();
    SOL.get_or_init(|| {
        let mut p: serde_json::Value =
            sse_core::json::from_text(sse_builtin::text("packs/base-sol/pack.json"))
                .expect("base-sol pack");
        p["provides"]["other"]["systems"]["sol"].take()
    })
}

impl Kernel {
    /// The reference universe, opened and filled on first use.
    fn reference_universe(&mut self) -> Result<Universe, Response> {
        if let Some(u) = self.reference.take() {
            return Ok(u);
        }
        let campaign = self.universe.take();
        let opened = self.dispatch(Request::OpenUniverse {
            id: "reference".into(),
            seed: "reference".into(),
        });
        let out = match opened {
            Ok(Response::UniverseOpened { .. }) => {
                match self.enter_sheet(args::EnterSheet {
                    system: SYSTEM.into(),
                    title: "Solar System".into(),
                    pack: "sse.base-sol".into(),
                    id: "sol".into(),
                    sheet: None,
                    evidence: None,
                    apply: Some(true),
                }) {
                    Ok(Response::SheetEntered { .. }) => self
                        .universe
                        .take()
                        .ok_or_else(|| err("bad_reference", "the reference universe did not open")),
                    Ok(r) | Err(r) => Err(r),
                }
            }
            Ok(r) | Err(r) => Err(r),
        };
        self.universe = campaign;
        out
    }

    /// `reference_tiles`: tiles of one base-sol body, by its sheet id.
    pub(crate) fn reference_tiles(
        &mut self,
        args::ReferenceTiles { body, tiles }: args::ReferenceTiles,
    ) -> Result<Response, Response> {
        let body: &str = &body;
        let tiles: &[crate::protocol::ReferenceTile] = &tiles;
        let system = SYSTEM.parse().expect("a valid address");
        let addr = crate::sheets::lay(crate::sheets::sol(), &system, "")
            .map_err(|e| err("bad_sheet", e))?
            .addresses;
        let Some(address) = addr
            .iter()
            .find(|(id, _)| id == body)
            .map(|x| x.1.to_string())
        else {
            return Err(err(
                "no_reference_body",
                format!(
                    "no {body} in base-sol; it has {}",
                    addr.iter()
                        .map(|x| x.0.as_str())
                        .collect::<Vec<_>>()
                        .join(", ")
                ),
            ));
        };
        let u = self.reference_universe()?;
        let campaign = self.universe.replace(u);
        let r = self.dispatch(Request::ResolvedSystem {
            system: SYSTEM.into(),
            at_s: None,
            branch: None,
            tiles_only: None,
            packed: None,
            core_steps: None,
            picture_keys: None,
            tiles: Some(
                tiles
                    .iter()
                    .map(|t| crate::protocol::TileRequest {
                        body: address.clone(),
                        face: t.face,
                        level: t.level,
                        x: t.x,
                        y: t.y,
                        samples: None,
                    })
                    .collect(),
            ),
        });
        self.reference = std::mem::replace(&mut self.universe, campaign);
        match r? {
            Response::SystemResolved {
                tiles,
                refused,
                surfaces,
                ..
            } => Ok(Response::ReferenceTiles {
                body: body.into(),
                regime_label: surfaces
                    .iter()
                    .find(|s| s["address"] == address.as_str())
                    .and_then(|s| s["regime_label"].as_str())
                    .map(str::to_string),
                address,
                tiles,
                refused,
            }),
            other => Err(other),
        }
    }
}
