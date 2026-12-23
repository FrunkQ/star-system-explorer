//! ND3b: the blocks that moved from Rust into formula files, as their Rust
//! was before the move. Test-only: `moved_blocks_keep_their_faces_and_bits`
//! checks each formula block against its old self, face and bits. `oxygen`,
//! `plasma` and `redox` are sums the engine once ran beside their blocks
//! (RB8); tests hold those blocks to them. A block whose face or numbers
//! changed on purpose since has no entry here.
#![allow(dead_code, unused_imports, unused_variables, clippy::all)]

pub mod activity;
pub mod air;
pub mod belts;
pub mod chem;
pub mod climate;
pub mod convection;
pub mod field;
pub mod heat;
pub mod layers;
pub mod light;
pub mod magnetic;
pub mod nebula;
pub mod oxygen;
pub mod planet;
pub mod plasma;
pub mod redox;
pub mod shield;
pub mod tides;

pub fn atoms() -> Vec<Box<dyn sse_flow::Atom>> {
    let mut all = vec![];
    all.extend(activity::atoms());
    all.extend(air::atoms());
    all.extend(belts::atoms());
    all.extend(chem::atoms());
    all.extend(climate::atoms());
    all.extend(convection::atoms());
    all.extend(field::atoms());
    all.extend(heat::atoms());
    all.extend(layers::atoms());
    all.extend(light::atoms());
    all.extend(magnetic::atoms());
    all.extend(nebula::atoms());
    all.extend(planet::atoms());
    all.extend(shield::atoms());
    all.extend(tides::atoms());
    all
}
