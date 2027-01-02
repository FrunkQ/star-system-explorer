//! Tags a flow puts on the thing it runs for, or takes off it, by blocks of
//! its own (Alex, 1 Jan 2027: a box to add a tag, so it is obvious and users
//! can fine tune). A tag says what was found. It is a flow's result and
//! never its publish: nothing worked out reads it, and the physics that
//! ships may not (the physics wall).

use crate::flow::{Evaluation, Flow, NodeDoc, ParamValue};
use crate::Val;
use serde::{Deserialize, Serialize};

/// The block that puts a tag on, and the one that takes it off.
pub const ADD: &str = "tag.add";
pub const REMOVE: &str = "tag.remove";
/// Their input, their setting and their output.
pub const VALUE: &str = "value";
pub const ABOVE: &str = "above";
pub const HOLDS: &str = "holds";

/// What one tag block said of the thing.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct TagSaid {
    pub node: String,
    pub tag: String,
    /// Takes the tag off, where it is not putting it on.
    pub off: bool,
    /// What the value is: the kind the flow publishes it as, else the port
    /// it comes from.
    pub of: String,
    /// The number it went by, SI; none for a flag.
    pub value: Option<f64>,
    /// That number's dimension in SI base units ("s").
    pub dim: String,
    /// The limit it had to be above, in `unit` (SI where it has none).
    pub above: f64,
    pub unit: Option<String>,
}

/// The tag a block puts on or takes off, if it is a tag block.
pub fn tag_of(n: &NodeDoc) -> Option<&str> {
    matches!(n.atom.as_deref(), Some(ADD | REMOVE))
        .then(|| n.config.as_ref()?.get("tag")?.as_str())
        .flatten()
}

impl Flow {
    /// Whether any block of the flow puts a tag on or takes one off.
    pub fn tags_any(&self) -> bool {
        self.doc.nodes.iter().any(|n| tag_of(n).is_some())
    }
}

impl Evaluation<'_> {
    /// What the tag blocks whose condition holds say, in node order.
    pub fn tags(&self) -> Vec<TagSaid> {
        let doc = &self.flow().doc;
        doc.nodes
            .iter()
            .filter_map(|n| {
                let tag = tag_of(n)?;
                if !self.value_of(&format!("{}.{HOLDS}", n.id))?.flag()? {
                    return None;
                }
                let to = format!("{}.{VALUE}", n.id);
                let from = &doc.wires.iter().find(|w| w.to == to)?.from;
                let of = doc
                    .publishes
                    .iter()
                    .find(|p| p.from == *from)
                    .map(|p| &p.kind)
                    .or_else(|| {
                        let name = from.strip_prefix("in.")?;
                        Some(&doc.inputs.iter().find(|i| i.name == name)?.kind)
                    })
                    .unwrap_or(from);
                Some(TagSaid {
                    node: n.id.clone(),
                    tag: tag.to_string(),
                    off: n.atom.as_deref() == Some(REMOVE),
                    of: of.clone(),
                    value: self.value_of(from).and_then(Val::num),
                    dim: self.flow().dim_into(&n.id).to_string(),
                    above: match n.params.get(ABOVE) {
                        Some(ParamValue::Si(x) | ParamValue::InUnit { value: x, .. }) => *x,
                        None => 0.0,
                    },
                    unit: n
                        .config
                        .as_ref()
                        .and_then(|c| c.get("unit")?.as_str().map(str::to_string)),
                })
            })
            .collect()
    }
}
