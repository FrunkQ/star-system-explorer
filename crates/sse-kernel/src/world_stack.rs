//! A body's world stack (P4, three-engines proposal section 3): the one
//! index of what lies where in and on any world, built from results the
//! kernel already has. It is working-out, never identity: built on a read,
//! never saved.
//!
//! One builder. The shells life's habitat rules read (air, ground, ocean, ice
//! shell, mantle) come from `sse_life::world_life::stack`, the same function
//! and the same reading the life pipeline uses, so the Cutaway and life see
//! one stack. On top of that the kernel adds what life does not read: the
//! metal core and inner core from the interior's own thermal history, the
//! cloud decks from the weather block (a giant's from its deck layout, at
//! heights over its 1 bar level), the main gas, the date and the datum. Heavy
//! tables (weather per cell, light per wavelength, ground tiles) stay with
//! their owners; the stack carries scalar summaries keyed by shell.

use crate::protocol::Response;
use crate::{err, Kernel};
use sse_world::WorldStack;

impl Kernel {
    /// The world stack of a body on the chart, and what it leaves out.
    pub(crate) fn world_stack(
        &mut self,
        body: &str,
    ) -> Result<(WorldStack, Vec<String>), Response> {
        let (reading, _, core) = self.body_reading_core(body).map_err(|r| {
            if crate::life::code_of(&r) == "no_habitats" {
                err(
                    "no_world_stack",
                    format!(
                        "{body} is not a world the kernel resolves from the chart's facts (it needs the world's star, mass and orbit), so it has no world stack"
                    ),
                )
            } else {
                r
            }
        })?;
        let packs = [sse_life::scenario::base_life_pack()];
        let p = sse_life::world_life::FromWorldParams::from_packs(&packs)
            .map_err(|e| err("world_stack_failed", format!("{body}: {e}")))?;
        let s = sse_surface::scenario::settings();
        let (mut ws, mut held) = sse_life::world_life::stack(&reading, &p, &s.climate);
        let c = &reading.conditions;
        ws.age_myr = Some(reading.age_myr);
        ws.datum = Some(
            if c.solid_surface {
                "ground"
            } else {
                "1 bar level"
            }
            .into(),
        );

        // The main gas of the air.
        if let Some(air) = ws.shells.iter_mut().find(|x| x.key == "atmosphere") {
            if let Some((g, _)) = c
                .gases
                .iter()
                .filter(|(_, x)| x.is_finite() && **x > 0.0)
                .max_by(|a, b| a.1.total_cmp(b.1).then(b.0.cmp(a.0)))
            {
                air.labels.insert("main_gas".into(), g.clone());
            }
        }

        // A giant: below its 1 bar level is deep envelope, not yet resolved
        // into layers (its core is not modelled).
        if !c.solid_surface {
            ws.shells.push(sse_world::Shell {
                key: "envelope".into(),
                kind: "envelope".into(),
                name: "Deep envelope".into(),
                top_m: 0.0,
                bottom_m: -ws.radius_m,
                ..Default::default()
            });
            held.push(
                "below the 1 bar level the envelope is one layer: a giant's interior and core are not yet resolved"
                    .into(),
            );
        }

        // The metal core, now, from the interior's thermal history.
        match core.as_ref() {
            Some(h) if h.core_radius_km > 0.0 => {
                let age_gyr = reading.age_myr / 1000.0;
                let now = h
                    .steps
                    .iter()
                    .rfind(|x| x.t_gyr <= age_gyr)
                    .or(h.steps.first());
                let inner_m = now.map_or(0.0, |x| x.inner_core_km.max(0.0) * 1000.0);
                ws.set_core(h.core_radius_km * 1000.0, inner_m, h.dynamo_now);
            }
            _ if c.solid_surface => held.push(
                "no core is shown: the interior's thermal history gives none for this world".into(),
            ),
            _ => {}
        }

        // Cloud decks.
        let block = crate::weather::rule_block();
        if c.solid_surface {
            if c.pressure_bar > 0.0 {
                if let Some(d) = sse_weather::circulation::condensation(&block.settings, c) {
                    if !ws.add_cloud_deck("cloud-0", &d.substance, d.base_m, d.base_m, None) {
                        held.push(format!(
                            "{} cloud forms {:.0} km up, above the air the stack holds",
                            d.substance,
                            d.base_m / 1000.0
                        ));
                    }
                }
            }
        } else {
            let l = sse_weather::giants::layout(&block.giants, c);
            let h = c.scale_height_m();
            for (i, d) in l.decks.iter().enumerate() {
                if !(d.base_bar > 0.0 && d.top_bar > 0.0) {
                    continue;
                }
                // W-heights: z = -H ln(p / 1 bar), as the weather block places them.
                let base = -h * sse_core::math::ln(d.base_bar);
                let top = -h * sse_core::math::ln(d.top_bar);
                if !ws.add_cloud_deck(
                    &format!("cloud-{i}"),
                    &d.condensate,
                    base,
                    top,
                    Some(d.optical_depth),
                ) {
                    held.push(format!(
                        "the {} deck lies above the air the stack holds",
                        d.condensate
                    ));
                }
            }
        }
        Ok((ws, held))
    }
}
