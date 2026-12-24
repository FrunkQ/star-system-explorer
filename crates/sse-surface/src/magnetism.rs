//! A world's magnetic field from the state of its dynamo (CT4b): the
//! kernel's run of the flow that starts when a world's facts are worked out
//! and publishes its magnetic moment (shipped: `sse.base.body-magnetism`).
//! Rocky worlds' cores ([`crate::core`]) and giants' metallic hydrogen
//! ([`crate::giant_field`]) both ask here, so an edit to the flow reaches
//! every field in the app.

use sse_physics::starts::{self, Started};
use std::collections::BTreeMap;

/// The state of a dynamo, SI units.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Dynamo {
    pub density: f64,
    /// The dynamo's power as an equivalent heat flux, W/m².
    pub heat_flux: f64,
    /// How far the dynamo runs, 0 to 1.
    pub onset: f64,
    pub spin_period: f64,
    /// Depth of the stirred layer.
    pub shell: f64,
    pub flow_speed: f64,
    pub dynamo_radius: f64,
    /// The world's own radius.
    pub radius: f64,
}

/// What the flow gives for a world; none for what it holds back.
#[derive(Clone, Copy, PartialEq, Debug, Default)]
pub struct Field {
    /// rms field inside the dynamo, T.
    pub rms_t: Option<f64>,
    /// Equatorial dipole field at the surface, T.
    pub surface_t: Option<f64>,
    /// Dipole moment, A m².
    pub moment: Option<f64>,
}

/// The flow in force, held for a history of many steps.
pub(crate) fn law() -> std::sync::Arc<Started> {
    starts::base(
        "sse-surface.magnetism",
        starts::WORLD_RESOLVED,
        starts::MAGNETIC_MOMENT,
    )
}

impl Dynamo {
    /// The field the flow gives for `thing` (its address; empty for a state
    /// that is not the world's present one). A dynamo that does not run
    /// makes no field: the flow's own start says so, and the answer is then
    /// zero. Where the flow is held back for any other reason, or fails,
    /// there is no answer.
    pub(crate) fn field(&self, law: &Started, thing: &str) -> Field {
        let ins = BTreeMap::from(
            [
                ("dynamo_density", self.density),
                ("dynamo_heat_flux", self.heat_flux),
                ("onset", self.onset),
                ("spin_period", self.spin_period),
                ("shell", self.shell),
                ("flow_speed", self.flow_speed),
                ("dynamo_radius", self.dynamo_radius),
                ("radius", self.radius),
            ]
            .map(|(k, v)| (k.to_string(), v)),
        );
        let ran = law.run(&ins, &[], thing).ok();
        let get = |kind: &str| {
            ran.as_ref()
                .and_then(|r| r.published(kind))
                .or((self.onset <= 0.0).then_some(0.0))
        };
        Field {
            rms_t: get("magnetic.dynamo_field"),
            surface_t: get("body.surface_magnetic_field"),
            moment: get(starts::MAGNETIC_MOMENT),
        }
    }
}

impl Field {
    /// The facts it gives, by name.
    pub(crate) fn facts(&self) -> Vec<(&'static str, f64)> {
        [
            ("magnetic.dynamo_field", self.rms_t),
            ("body.surface_magnetic_field", self.surface_t),
            (starts::MAGNETIC_MOMENT, self.moment),
        ]
        .into_iter()
        .filter_map(|(k, v)| Some((k, v?)))
        .collect()
    }
}
