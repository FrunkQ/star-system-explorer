//! Light and what senses it: light paths, spectra, air optics, detection, hazards, fields and nebulae.

use crate::protocol::args;
use crate::*;

impl Kernel {
    pub(crate) fn read_light(
        &mut self,
        args::ReadLight { fixture, bodies }: args::ReadLight,
    ) -> Result<Response, Response> {
        systems::read_light(fixture.as_deref(), bodies)
    }

    pub(crate) fn read_light_paths(
        &mut self,
        args::ReadLightPaths {
            fixture,
            bodies,
            table,
        }: args::ReadLightPaths,
    ) -> Result<Response, Response> {
        systems::read_light_paths(fixture.as_deref(), bodies, table.unwrap_or(false))
    }

    pub(crate) fn bake(
        &mut self,
        args::Bake {
            table,
            subject,
            tier,
            values,
        }: args::Bake,
    ) -> Result<Response, Response> {
        bake::bake(&self.physics, &table, subject, tier, values.unwrap_or(true))
    }

    pub(crate) fn read_spectrum(
        &mut self,
        args::ReadSpectrum { targets, observer }: args::ReadSpectrum,
    ) -> Result<Response, Response> {
        systems::read_spectrum(targets, observer)
    }

    pub(crate) fn read_air_optics(
        &mut self,
        args::ReadAirOptics {
            airs,
            wavelengths_m,
        }: args::ReadAirOptics,
    ) -> Result<Response, Response> {
        systems::read_air_optics(airs, wavelengths_m)
    }

    pub(crate) fn light_through_gas(
        &mut self,
        args::LightThroughGas { passages }: args::LightThroughGas,
    ) -> Result<Response, Response> {
        systems::light_through_gas(passages, &self.observe.reference)
    }

    pub(crate) fn read_limb(
        &mut self,
        args::ReadLimb { discs }: args::ReadLimb,
    ) -> Result<Response, Response> {
        systems::read_limb(discs)
    }

    pub(crate) fn read_scattering(
        &mut self,
        args::ReadScattering { items }: args::ReadScattering,
    ) -> Result<Response, Response> {
        systems::read_scattering(items)
    }

    pub(crate) fn read_shadow_light(
        &mut self,
        args::ReadShadowLight { items }: args::ReadShadowLight,
    ) -> Result<Response, Response> {
        systems::read_shadow_light(items, &self.observe.reference)
    }

    pub(crate) fn read_photometry(
        &mut self,
        args::ReadPhotometry { stars, bands }: args::ReadPhotometry,
    ) -> Result<Response, Response> {
        systems::read_photometry(stars, bands.unwrap_or_default())
    }

    pub(crate) fn detect(
        &mut self,
        args::Detect {
            targets,
            sensors,
            radar,
            range_bands,
        }: args::Detect,
    ) -> Result<Response, Response> {
        systems::detect(
            targets,
            sensors,
            radar,
            range_bands.unwrap_or_default(),
            &self.observe.reference,
        )
    }

    pub(crate) fn effect_at_range(
        &mut self,
        args::EffectAtRange { asks }: args::EffectAtRange,
    ) -> Result<Response, Response> {
        systems::effect_at_range(asks, &self.observe.reference)
    }

    pub(crate) fn hazard_map(
        &mut self,
        args::HazardMap {
            asks,
            fixture,
            body,
            ship,
            line,
        }: args::HazardMap,
    ) -> Result<Response, Response> {
        systems::hazard_map(
            asks,
            fixture.as_deref(),
            body.as_deref(),
            ship,
            line.as_deref(),
            &self.observe.reference,
        )
    }

    pub(crate) fn fog_of_war(
        &mut self,
        args::FogOfWar { seats }: args::FogOfWar,
    ) -> Result<Response, Response> {
        systems::fog_of_war(seats)
    }

    pub(crate) fn read_bows(
        &mut self,
        args::ReadBows { items }: args::ReadBows,
    ) -> Result<Response, Response> {
        systems::read_bows(items)
    }

    pub(crate) fn read_activity(
        &mut self,
        args::ReadActivity {
            stars,
            seed,
            at_s,
            window,
            prominences,
        }: args::ReadActivity,
    ) -> Result<Response, Response> {
        systems::read_activity(
            stars,
            self.seed_or_universe(seed).as_deref(),
            at_s,
            window,
            prominences,
        )
    }

    pub(crate) fn read_light_curve(
        &mut self,
        args::ReadLightCurve {
            stars,
            seed,
            at_s,
            from_s,
            to_s,
            samples,
        }: args::ReadLightCurve,
    ) -> Result<Response, Response> {
        systems::read_light_curve(
            stars,
            self.seed_or_universe(seed).as_deref(),
            at_s.map(|t| t.0),
            from_s.map(|t| t.0),
            to_s.map(|t| t.0),
            samples.unwrap_or(0),
        )
    }

    pub(crate) fn read_field(&mut self, a: args::ReadField) -> Result<Response, Response> {
        Ok(match a {
            args::ReadField {
                bodies,
                fixture,
                system: None,
                ..
            } => systems::read_field(bodies, fixture.as_deref(), &self.observe.reference)?,
            args::ReadField {
                system: Some(system),
                at_s,
                ..
            } => {
                let a: Address = system
                    .parse()
                    .map_err(|e| err("bad_address", format!("{e}")))?;
                let u = self
                    .universe
                    .as_mut()
                    .ok_or_else(|| err("no_universe", "open a universe first"))?;
                if !u.root.contains(&a) {
                    return Err(err(
                        "bad_address",
                        format!("{a} is not in universe {}", u.root),
                    ));
                }
                if !u.runs.contains_key(&system) {
                    if let Some(req) = adopt::formation_request(&u.chronicle, &a) {
                        let (_, run, _) = systems::form(req.into())?;
                        u.runs.insert(system.clone(), run);
                    }
                }
                fields::read_system(
                    &u.chronicle,
                    &u.seed,
                    &a,
                    at_s,
                    u.runs.get(&system),
                    &self.observe.reference,
                )?
            }
        })
    }

    pub(crate) fn read_composition(
        &mut self,
        args::ReadComposition {
            system,
            body,
            level,
            at_s,
        }: args::ReadComposition,
    ) -> Result<Response, Response> {
        let a: Address = system
            .parse()
            .map_err(|e| err("bad_address", format!("{e}")))?;
        let u = self
            .universe
            .as_mut()
            .ok_or_else(|| err("no_universe", "open a universe first"))?;
        if !u.root.contains(&a) {
            return Err(err(
                "bad_address",
                format!("{a} is not in universe {}", u.root),
            ));
        }
        if !u.runs.contains_key(&system) {
            if let Some(req) = adopt::formation_request(&u.chronicle, &a) {
                let (_, run, _) = systems::form(req.into())?;
                u.runs.insert(system.clone(), run);
            }
        }
        composition::read(
            &u.chronicle,
            &a,
            body.as_deref(),
            level.as_deref(),
            at_s,
            u.runs.get(&system),
            &self.observe.reference,
        )
    }

    pub(crate) fn read_nebulae(
        &mut self,
        args::ReadNebulae {
            at_s,
            seed,
            deaths,
            planetary,
            remnants,
            glows,
            giants,
            young,
        }: args::ReadNebulae,
    ) -> Result<Response, Response> {
        systems::read_nebulae(
            at_s,
            self.seed_or_universe(seed).as_deref(),
            deaths,
            planetary,
            remnants,
            glows,
            giants,
            young,
        )
    }
}
