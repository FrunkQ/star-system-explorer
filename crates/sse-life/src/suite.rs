//! The empty life suite of stage L0.

use crate::*;

pub const NO_MODEL: &str = "no life model installed";

/// Installed, takes inputs, claims nothing, and says so when asked why.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct NoLifeModel;

impl LifeSuite for NoLifeModel {
    fn id(&self) -> &str {
        "life"
    }
    fn evidence(&self) -> LifeEvidence {
        LifeEvidence::NoModel
    }
    fn envelope(
        &self,
        address: &Address,
        epoch: UniverseTime,
        profiles: &[LifeRequirementProfile],
    ) -> LifeEnvelope {
        LifeEnvelope {
            address: address.clone(),
            epoch,
            p_present: None,
            origin_time: None,
            energy_budget_w: None,
            biomass_class: None,
            capabilities: BTreeMap::new(),
            complexity: BTreeMap::new(),
            fluxes: Vec::new(),
            signatures: BTreeMap::new(),
            uncertainty: format!("{NO_MODEL}: nothing is known either way"),
            evidence: LifeEvidence::NoModel,
            inputs: ContentHash::of(&profiles.to_vec()).ok(),
        }
    }
    fn resolve(
        &self,
        _: &LifeEnvelope,
        _: &sse_core::Seed,
    ) -> Result<ResolvedBiosphere, LifeError> {
        Err(LifeError(NO_MODEL.into()))
    }
    fn query_feasible(&self, _: &LifeQuery, _: &[LifeRequirementProfile]) -> Feasibility {
        Feasibility {
            answer: None,
            reason: NO_MODEL.into(),
        }
    }
    fn explain(&self, _: &Address, _: &str) -> String {
        NO_MODEL.into()
    }
}

