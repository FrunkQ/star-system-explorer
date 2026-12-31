//! MG16: designed ground read for a GM: the plan of a ringworld's floor, a
//! spun Dyson sphere's strip or a Birch planet's top (`sse_nav::ground`), with
//! what grows in each belt by the same laws as on any world (`sse_life`), and
//! how many people its farms feed.

use crate::adopt;
use crate::forms::{form_of, host_at, no_forms, num, Row};
use crate::protocol::{args, Response};
use crate::{err, Kernel};
use serde_json::{json, Value as J};
use sse_core::order::Order as _;
use sse_life::cover::{CoverInput, CoverParams};
use sse_life::pigments::{rank, GroundLight, PigmentParams};
use sse_nav::build::ShipParts;
use sse_nav::forms::{self, Asked, Host};
use sse_nav::ground::{Ground, GroundRules, Use, BELTS, LONG, STRETCH, USES, WIDE};
use sse_physics::starts::{self, ById};

fn failed(e: String) -> Response {
    err("no_ground", e)
}

/// What grows on `g` and who it feeds, by zone (`belt * 7 + use`).
// plumbing: hands each zone's warmth, light and damp to the life laws, and its farmland to the flow `built.farm`
fn lived(g: &Ground, r: &GroundRules, h: &Host, teff_k: f64) -> Result<J, String> {
    let packs = crate::life::life_packs();
    let laws = CoverParams::from_packs(&packs)?;
    let middle = g.belts.first().map_or(0.0, |b| b.light_w_m2) * r.gets_through;
    let light = GroundLight::new(teff_k, middle, None, "the light over its ground");
    // Green crops where the light suits them, as people brought them; else what its light suits best.
    let plants = rank(&PigmentParams::from_packs(&packs)?, &light);
    let crop = (plants.iter())
        .find(|p| p.id == "chlorophyll" && p.chance > 0.0)
        .or(plants.first());
    let mut zones = vec![];
    let mut kinds: std::collections::BTreeMap<String, f64> = std::collections::BTreeMap::new();
    let mut people = 0.0;
    let farm = starts::base(
        "sse-kernel.built-farm",
        starts::BUILT_WORKED,
        "built.people_fed",
    );
    for b in &g.belts {
        for u in USES {
            let share = b.share * g.shares[u as usize];
            let damp = match u {
                Use::Farm => r.damp.farm,
                Use::Wet => r.damp.wet,
                Use::Mid => r.damp.mid,
                Use::Dry => r.damp.dry,
                Use::Sea | Use::City | Use::Industry => 0.0,
            };
            let mut z = json!({"use": u, "share": share, "t_k": b.t_k});
            // Where water boils there is no sea, and nothing it could grow.
            let boiled = b.t_k > sse_core::sheet::T0C + 100.0;
            let label = if boiled && (u == Use::Sea || damp > 0.0) {
                z["boiled"] = true.into();
                "bare hot ground".to_string()
            } else if u == Use::Sea {
                let ice = b.t_k < sse_core::sheet::T0C - 1.9;
                z["frozen"] = ice.into();
                if ice { "frozen sea" } else { "sea" }.to_string()
            } else if damp > 0.0 {
                let x = CoverInput {
                    t_k: b.t_k,
                    t_cold_k: b.t_k,
                    t_warm_k: b.t_k,
                    // Watered to plan: only the ratio is known, and it is all the cover reads.
                    pet_m_s: 1.0,
                    evap_m_s: damp,
                    ice_balance_m_s: 0.0,
                    par_w_m2: b.light_w_m2 * r.gets_through * light.par_share,
                    gravity_m_s2: g.gravity_m_s2,
                    ignition_rel: 1.0,
                };
                let c = laws.cover(&x, u != Use::Farm);
                z["trees"] = c.closure.into();
                z["green"] = c.closure.max(c.ground_cover).into();
                z["grows_kg_m2_s"] = c.grows_kg_m2_s().into();
                if u == Use::Farm {
                    let ins = [
                        ("growth", c.grows_kg_m2_s()),
                        ("area", share * g.area_m2),
                        ("eaten", r.eaten),
                        ("food_energy", r.food_j_kg),
                        ("need", r.person_w),
                    ];
                    let ins = ins.iter().map(|(k, v)| ((*k).to_string(), *v)).collect();
                    let run = farm.run(&ins, &[], &h.name)?;
                    people += run.published("built.people_fed").unwrap_or(0.0);
                    "farmland".to_string()
                } else {
                    laws.biome(&c, &x).earth
                }
            } else {
                if u == Use::City { "city" } else { "industry" }.to_string()
            };
            *kinds.entry(label.clone()).or_default() += share;
            z["label"] = label.into();
            zones.push(z);
        }
    }
    let mut kinds: Vec<(String, f64)> = kinds.into_iter().filter(|k| k.1 > 0.0).collect();
    kinds.order_by(|a, b| b.1.total_cmp(&a.1).then(a.0.cmp(&b.0)));
    Ok(json!({
        "zones": zones,
        "kinds": kinds.iter().map(|(k, s)| json!({"label": k, "share": s})).collect::<Vec<_>>(),
        "people": people,
        "plants": crop.map(|p| json!({"rgb": p.rgb, "word": p.word})),
    }))
}

impl Kernel {
    pub(crate) fn built_ground(
        &mut self,
        args::BuiltGround {
            system,
            audience,
            at_s,
            address,
            try_at,
            try_form,
        }: args::BuiltGround,
    ) -> Result<Response, Response> {
        let (w, _) = self.forms_told(&system, audience, at_s, try_form.is_some())?;
        let u = self.universe()?;
        let (seed, root) = (u.seed, u.root.clone());
        let (host, form, thing) = match (address, try_at, try_form) {
            (Some(a), None, None) => {
                let x = crate::in_universe(&root, &a)?;
                let row: Option<&Row> = w.facts.get(&x);
                let f = row.and_then(form_of);
                let h = sse_core::body::host_of(&x, row);
                let (Some(f), Some(h)) = (f, h) else {
                    return Err(err("unknown_form", format!("nothing built stands at {a}")));
                };
                (h, f, x.to_string())
            }
            (None, Some(at), Some(f)) => (crate::in_universe(&root, &at)?, f, String::new()),
            _ => {
                return Err(err(
                    "bad_request",
                    "give an address, or try_at with try_form".to_string(),
                ))
            }
        };
        let p = sse_physics::read::<ShipParts>();
        let (Some(rules), Some(limits)) = (&p.forms, &p.limits) else {
            return Err(no_forms());
        };
        let t = (rules.types.iter().find(|t| t.id == form.kind))
            .ok_or_else(|| err("unknown_form", format!("no form called {}", form.kind)))?;
        let h = host_at(&w, &host, &seed)
            .ok_or_else(|| err("unknown_host", format!("{host} is not a star or a world")))?;
        let asked = Asked {
            thing: &thing,
            now_s: adopt::dated(&w),
            said: &ById,
        };
        let mut b = forms::build(t, &form, &h, limits, &asked);
        let r = rules.ground.as_ref().ok_or_else(no_forms)?;
        let Some(g) = forms::ground_of(&mut b, r, &h, &asked) else {
            return Ok(Response::BuiltGroundIs {
                ground: None,
                map: None,
            });
        };
        let sun = sse_physics::constant_or_base("T_sun").unwrap_or(f64::NAN);
        let teff = Some(num(&w.facts[&host], "star.effective_temperature"));
        let teff = teff.filter(|t| *t > 0.0).unwrap_or(sun);
        let mut v = serde_json::to_value(&g).map_err(|e| failed(e.to_string()))?;
        let more = lived(&g, r, &h, teff).map_err(failed)?;
        for (k, x) in more.as_object().into_iter().flatten() {
            v[k] = x.clone();
        }
        v["cells"] = json!({"long": LONG, "wide": WIDE, "stretch": STRETCH, "belts": BELTS});
        Ok(Response::BuiltGroundIs {
            map: Some(adopt::base64(&g.map())),
            ground: Some(v),
        })
    }
}
