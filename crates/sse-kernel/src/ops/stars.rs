//! Stars in pairs and their remnants: ageing a pair, flows between them, novae, white dwarfs, neutron stars, promoting a star.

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
}
