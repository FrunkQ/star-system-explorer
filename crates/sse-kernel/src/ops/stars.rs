//! Stars in pairs and their remnants: ageing a pair, flows between them, novae, white dwarfs, neutron stars, promoting a star, keeping one through the one engine.

use crate::protocol::args;
use crate::*;

impl Kernel {
    pub(crate) fn age_pair(
        &mut self,
        args::AgePair {
            node,
            to_myr,
            z,
            planets,
            seed,
        }: args::AgePair,
    ) -> Result<Response, Response> {
        systems::age_pair(
            node,
            to_myr,
            z,
            planets,
            self.seed_or_universe(seed),
            self.time.as_ref(),
        )
    }

    pub(crate) fn pair_flow(
        &mut self,
        args::PairFlow {
            node,
            age_myr,
            z,
            seed,
        }: args::PairFlow,
    ) -> Result<Response, Response> {
        systems::pair_flow(
            node,
            age_myr,
            z,
            self.seed_or_universe(seed),
            self.time.as_ref(),
        )
    }

    pub(crate) fn pair_now(
        &mut self,
        args::PairNow { pairs }: args::PairNow,
    ) -> Result<Response, Response> {
        systems::pair_now(pairs, self.time.as_ref())
    }

    pub(crate) fn read_novae(
        &mut self,
        args::ReadNovae {
            node,
            from_myr,
            to_myr,
            z,
            seed,
            limit,
        }: args::ReadNovae,
    ) -> Result<Response, Response> {
        systems::read_novae(
            node,
            from_myr,
            to_myr,
            z,
            self.seed_or_universe(seed),
            limit,
            self.time.as_ref(),
        )
    }

    pub(crate) fn read_white_dwarf(
        &mut self,
        args::ReadWhiteDwarf {
            mass_msun,
            z,
            ages_myr,
            address,
            belt,
            seed,
        }: args::ReadWhiteDwarf,
    ) -> Result<Response, Response> {
        systems::read_white_dwarf(
            mass_msun,
            z,
            ages_myr,
            address,
            belt,
            self.seed_or_universe(seed),
            self.time.as_ref(),
        )
    }

    pub(crate) fn read_neutron_star(
        &mut self,
        args::ReadNeutronStar {
            mass_msun,
            z,
            ages_myr,
            address,
            glitches,
            bursts,
            seed,
        }: args::ReadNeutronStar,
    ) -> Result<Response, Response> {
        systems::read_neutron_star(
            mass_msun,
            z,
            ages_myr,
            address,
            glitches,
            bursts,
            self.seed_or_universe(seed),
            self.time.as_ref(),
        )
    }

    pub(crate) fn promote_star(
        &mut self,
        args::PromoteStar { address }: args::PromoteStar,
    ) -> Result<Response, Response> {
        self.promote(&address)
    }

    /// `keep_thing` (R0): make a stub permanent through the one engine, for one
    /// reason. The address says the level: a system's star, or a feature of a
    /// world by the kind in its key.
    pub(crate) fn keep_thing(
        &mut self,
        args::KeepThing { address, reason }: args::KeepThing,
    ) -> Result<Response, Response> {
        let (address, reason) = (address.as_str(), reason.as_str());
        let why = levels::reason(reason).map_err(|e| err("bad_request", e))?;
        if why == sse_resolve::Keep::Pin {
            return Err(err(
                "bad_request",
                "a pin is made by the authoring ops (set_star_slot), never by keep_thing",
            ));
        }
        let a = in_universe(&self.universe()?.root, address)?;
        if let Some(level) = features::generated(&a) {
            return self.keep_feature(&a, level, why);
        }
        if small::in_cloud(&a).is_some() {
            return self.keep_small(&a, why);
        }
        if !a.to_string().contains("/sys:") || a.last().kind() != "sys" {
            return Err(err(
                "no_level",
                format!("{a}: no level row keeps this kind of thing"),
            ));
        }
        let (address, already, event_id, _, state_hash) = self.keep_star(address, why, false)?;
        let u = self.universe()?;
        let state = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
        let t = sse_resolve::kept(&state, &a)
            .ok_or_else(|| err("bad_record", format!("{a}: kept but not readable")))?;
        Ok(Response::ThingKept {
            address,
            level: t.level,
            how: t.how.name().to_string(),
            kept_by: t.kept_by.iter().map(|k| k.name().to_string()).collect(),
            new: !already,
            event_id,
            state_hash,
        })
    }
}
