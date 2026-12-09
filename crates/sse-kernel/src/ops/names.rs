//! Names and catalogues.

use crate::protocol::args;
use crate::*;

impl Kernel {
    pub(crate) fn read_catalogue(
        &mut self,
        args::ReadCatalogue {
            text,
            packed_b64,
            min_size,
            rank,
            limit,
        }: args::ReadCatalogue,
    ) -> Result<Response, Response> {
        catalogue::read(
            text.as_deref(),
            packed_b64.as_deref(),
            min_size,
            rank,
            limit,
        )
    }

    /// `name_sample` (NM1): names from one scheme at sample addresses
    /// (`u:<seed>/sys:<i / 10>/body:<i % 10>`, index `i % 10`), their faces,
    /// and a digest of every name, one per line.
    #[allow(clippy::too_many_arguments)]
    pub(crate) fn name_sample(
        &self,
        args::NameSample {
            scheme,
            kind,
            layer,
            count,
            start,
            seed,
            parent,
            facts,
        }: args::NameSample,
    ) -> Result<Response, Response> {
        let scheme: &str = &scheme;
        let kind: &str = &kind;
        let layer: &str = layer.as_deref().unwrap_or("common");
        let count: u32 = count.unwrap_or(12);
        let start: u32 = start.unwrap_or(0);
        let seed: &str = seed.as_deref().unwrap_or("sample");
        let parent: Option<&str> = parent.as_deref();
        let facts: &BTreeMap<String, String> = &facts.unwrap_or_default();
        if count == 0 || count > 10_000 {
            return Err(err("bad_request", "count is 1 to 10,000"));
        }
        let lib = &self.observe.names;
        let s = sse_core::Seed::from_text(seed);
        let root = sse_core::Address::universe("sample").expect("valid");
        let mut all = String::new();
        let mut shown = vec![];
        for i in start..start.saturating_add(count) {
            let a = root
                .child("sys", u64::from(i / 10))
                .and_then(|a| a.child("body", u64::from(i % 10)))
                .expect("valid");
            let r = sse_names::Request {
                seed: &s,
                address: &a,
                layer,
                scheme,
                kind,
                index: i % 10,
                serial: Some(u64::from(i) + 1),
                parent,
                system: None,
                facts,
            };
            let n = sse_names::name(lib, &r).map_err(|e| err("bad_request", e))?;
            let text = n.show(parent, None);
            all.push_str(&text);
            all.push('\n');
            if shown.len() < 12 {
                let mut v = serde_json::to_value(&n).expect("plain data");
                v["text"] = text.into();
                shown.push(v);
            }
        }
        Ok(Response::Names {
            value: serde_json::json!({
                "scheme": scheme,
                "kind": kind,
                "layer": layer,
                "count": count,
                "digest": sse_core::ContentHash::of_bytes(all.as_bytes()).hex(),
                "names": shown,
                "avoid_hits": lib.avoid_hits(scheme),
            }),
        })
    }
}
