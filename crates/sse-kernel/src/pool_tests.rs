//! Several kernels give one kernel's answers ([`crate::pool`]): the same bytes, whatever the number of workers, the
//! order they finish in, and whoever is lost on the way.
use crate::pool::Asked;
use crate::Kernel;
use serde_json::{json, Value as J};
use sse_kept::Mode;
use std::cell::{Cell, RefCell};
use std::collections::BTreeMap;
use std::sync::mpsc;

const SOL: &str = "u:home/sys:sol";

thread_local! {
    /// Set while a pool answers: its own asks go straight to the kernel.
    static INSIDE: Cell<bool> = const { Cell::new(false) };
    /// This thread's workers between calls, and the physics, build and galaxy they were made for.
    static CREW: RefCell<Option<(String, Crew)>> = const { RefCell::new(None) };
}

/// A host's workers, each a thread, started when there is work for it.
struct Crew {
    tell: mpsc::Sender<(u32, Vec<u8>)>,
    told: mpsc::Receiver<(u32, Vec<u8>)>,
    /// How to give each a job, and whether it has one.
    workers: Vec<(mpsc::Sender<Vec<u8>>, bool)>,
}

impl Crew {
    fn new() -> Self {
        let (tell, told) = mpsc::channel();
        let workers = vec![];
        Crew {
            tell,
            told,
            workers,
        }
    }
    /// `jumble`: each result waits a while first, its own while, so that they come in out of order.
    fn start(&mut self, k: &Kernel, jumble: bool) {
        let (send, jobs) = mpsc::channel::<Vec<u8>>();
        let (tell, make, n) = (self.tell.clone(), k.worker(), self.workers.len() as u32);
        std::thread::spawn(move || {
            let mut w = make();
            for (i, job) in jobs.into_iter().enumerate() {
                let made = w.run_job(&job);
                if jumble {
                    let ms = (n as u64 * 37 + i as u64 * 61) % 90;
                    std::thread::sleep(std::time::Duration::from_millis(ms));
                }
                if tell.send((n, made)).is_err() {
                    return;
                }
            }
        });
        self.workers.push((send, false));
    }

    /// All of `asks` at once on `k`, with up to `most` workers.
    fn answer(
        &mut self,
        k: &mut Kernel,
        asks: &[String],
        most: usize,
        jumble: bool,
    ) -> Vec<String> {
        let mut out = vec![None; asks.len()];
        let mut waiting: BTreeMap<u32, usize> = BTreeMap::new();
        let mut open: Vec<(usize, Option<u32>)> = (0..asks.len()).map(|i| (i, None)).collect();
        loop {
            for (i, ticket) in std::mem::take(&mut open) {
                match k.ask(&asks[i], false, ticket) {
                    Asked::Answer(a, _) => out[i] = Some(a),
                    Asked::Waiting(t) => {
                        waiting.insert(t, i);
                    }
                }
            }
            if waiting.is_empty() {
                return out.into_iter().map(Option::unwrap).collect();
            }
            let idle = self.workers.iter().filter(|w| !w.1).count();
            let more = k.workers_wanted().saturating_sub(idle);
            for _ in 0..more.min(most - self.workers.len()) {
                self.start(k, jumble);
            }
            for (n, (send, busy)) in self.workers.iter_mut().enumerate().filter(|(_, w)| !w.1) {
                if let Some(job) = k.next_job(n as u32) {
                    send.send(job).unwrap();
                    *busy = true;
                }
            }
            let (n, made) = self
                .told
                .recv_timeout(std::time::Duration::from_secs(900))
                .expect("a worker is busy");
            self.workers[n as usize].1 = false;
            for t in k.job_done(n, &made) {
                open.push((waiting.remove(&t).unwrap(), Some(t)));
            }
        }
    }
}

fn pooled(k: &mut Kernel, asks: &[String], most: usize, jumble: bool) -> (Vec<String>, usize) {
    let mut crew = Crew::new();
    let out = crew.answer(k, asks, most, jumble);
    (out, crew.workers.len())
}

/// `SSE_POOL=4 cargo test -p sse-kernel`: every read of every kernel test, the goldens' and the contract's among them, is
/// answered by a pool of that many workers finishing in a jumbled order. The workers are kept from call to call.
pub(crate) fn through_a_pool(k: &mut Kernel, req: &str) -> Option<String> {
    let most: usize = std::env::var("SSE_POOL").ok()?.parse().ok()?;
    if crate::lane::is_open() {
        return None;
    }
    if INSIDE.replace(true) {
        return None;
    }
    struct Out;
    impl Drop for Out {
        fn drop(&mut self) {
            INSIDE.set(false);
        }
    }
    let _out = Out;
    let of = format!(
        "{:?} {} {}",
        k.physics,
        k.stamp,
        crate::cosmos::is_reference_home()
    );
    let kept = CREW.take().filter(|c| c.0 == of);
    let mut crew = kept.map_or_else(Crew::new, |c| c.1);
    let answer = crew.answer(k, &[req.to_string()], most, true).pop();
    CREW.set(Some((of, crew)));
    answer
}

fn worlds(k: &mut Kernel) -> Vec<(String, String)> {
    let r: J = serde_json::from_str(
        &k.handle_json(&json!({"op":"resolved_system","system":SOL}).to_string()),
    )
    .unwrap();
    let name = |a: &str| r["facts"][a]["name"].as_str().unwrap_or("?").to_string();
    let all = r["surfaces"].as_array().unwrap().iter();
    all.map(|s| s["address"].as_str().unwrap())
        .map(|a| (name(a), a.to_string()))
        .collect()
}
fn ground(body: &str, level: u8, keys: impl Iterator<Item = (u8, u32, u32)>) -> String {
    let tiles: Vec<J> = keys
        .map(|(f, x, y)| json!({"body":body,"face":f,"level":level,"x":x,"y":y}))
        .collect();
    json!({"op":"resolved_system","system":SOL,"tiles_only":true,"packed":true,"tiles":tiles})
        .to_string()
}
fn globe(body: &str) -> String {
    ground(body, 0, (0..6).map(|f| (f, 0, 0)))
}
fn stars(limit: f64, part: u8) -> String {
    json!({"op":"sky_from_here","points":true,"nebulae":true,"galaxies":false,"bands":["B","V","Ks"],"limit_mag":limit,"part":part})
        .to_string()
}
/// A giant's cells from above: a face of its globe, and a closer patch.
fn giant(body: &str, seen_only: bool) -> [String; 2] {
    let ask = |rest: J| {
        let mut a = json!({"op":"weather","system":SOL,"body":body,"at_s":0,"day":0.0,"n":24,"colour":true,"seen_only":seen_only});
        a.as_object_mut()
            .unwrap()
            .extend(rest.as_object().unwrap().clone());
        a.to_string()
    };
    [
        ask(json!({"want":"field","tile":[2,0,0,0]})),
        ask(json!({"want":"patch","lat":-19.0,"lon":40.0,"half_km":9000.0})),
    ]
}
fn fresh(mode: Mode) -> Kernel {
    INSIDE.set(true); // these tests are their own hosts, under `SSE_POOL` too
    let k = crate::sol_tests::open_sol(&[]);
    k.kept().clear();
    k.kept().set_mode(mode);
    k
}
fn same(a: &[String], b: &[String], asks: &[String]) {
    assert_eq!(a.len(), b.len());
    for (i, (a, b)) in a.iter().zip(b).enumerate() {
        assert!(a == b, "{} answered differently", asks[i]);
        assert!(!a.starts_with("{\"type\":\"error"), "{a}");
    }
}

fn body(k: &mut Kernel, name: &str) -> String {
    worlds(k).into_iter().find(|x| x.0 == name).unwrap().1
}
fn glow(part: u8) -> String {
    json!({"op":"sky_glow","nside":4,"bands":["V"],"strands_apart":true,"part":part}).to_string()
}

/// What ran for a world is noted on the kernel that asked, though another worked it out: the same report either way.
#[test]
fn what_ran_on_a_worker_is_noted_where_it_was_asked() {
    let told = |pool: bool| {
        let mut k = fresh(Mode::On);
        let mars = body(&mut fresh(Mode::On), "Mars");
        k.physics = std::sync::Arc::new(k.physics.again());
        // Io's vents run flows of their own while its ground is made.
        let io = body(&mut fresh(Mode::On), "Io");
        let asks = [
            json!({"op":"resolved_system","system":SOL}).to_string(),
            globe(&mars),
            globe(&io),
        ];
        if pool {
            pooled(&mut k, &asks, 3, true);
            assert!(k.went().tasks > 40);
            assert_eq!(k.went().refused, 0, "every result came back whole");
        } else {
            asks.iter().for_each(|a| drop(k.handle_json(a)));
        }
        let notes = format!("{:?}", sse_physics::starts::Noted::take(&k.physics));
        let ran = sse_physics::starts::all_ran(&k.physics);
        let when = k.handle_json(&json!({"op":"flow_starts","thing":mars}).to_string());
        (notes, ran, when)
    };
    let alone = told(false);
    assert!(alone.1.len() >= 2, "{:?}", alone.1);
    let pooled = told(true);
    assert_eq!(alone.0, pooled.0);
    assert_eq!(alone.1, pooled.1);
    assert_eq!(alone.2, pooled.2);
}

#[test]
fn several_kernels_give_one_kernels_answers() {
    let mut k = fresh(Mode::On);
    let system = json!({"op":"resolved_system","system":SOL}).to_string();
    let mars = body(&mut k, "Mars");
    let saturn = body(&mut k, "Saturn");
    let [face, patch] = giant(&saturn, true);
    let [whole, _] = giant(&saturn, false);
    let asks = [
        face,
        patch,
        whole,
        system,
        globe(&body(&mut k, "Io")),
        globe(&mars),
        ground(&mars, 1, [(0, 0, 0), (3, 1, 1)].into_iter()),
        // The same tile asked for by two at once is worked out once.
        ground(&mars, 0, [(2, 0, 0)].into_iter()),
        stars(3.5, 1),
        stars(3.5, 6),
        glow(0),
        glow(5),
    ];
    let mut k = fresh(Mode::On);
    let alone: Vec<String> = asks.iter().map(|a| k.handle_json(a)).collect();
    for (most, mode) in [(1, Mode::On), (3, Mode::On), (4, Mode::Check)] {
        let mut k = fresh(mode);
        let (got, started) = pooled(&mut k, &asks, most, true);
        same(&alone, &got, &asks);
        assert!(started > 0, "nothing was given out");
        let w = k.went();
        assert_eq!((w.refused, w.lost), (0, 0), "{w:?}");
    }
}

/// What a giant's picture is drawn from is the same whether the rest of the cells comes with it or not.
#[test]
fn a_giants_cells_seen_from_above_are_the_whole_cells() {
    let mut k = fresh(Mode::On);
    let saturn = body(&mut k, "Saturn");
    for (few, all) in giant(&saturn, true).iter().zip(giant(&saturn, false)) {
        let (few_s, all_s) = (k.handle_json(few), k.handle_json(&all));
        assert!(few_s.len() * 4 < all_s.len());
        let read = |s: &str| -> Vec<J> {
            let v: J = serde_json::from_str(s).unwrap();
            v["data"]["cells"].as_array().unwrap().clone()
        };
        let (few, all) = (read(&few_s), read(&all_s));
        assert_eq!((few.len(), all.len()), (24 * 24, 24 * 24));
        for (f, a) in few.iter().zip(&all) {
            for k in ["lat_deg", "lon_deg", "seen_rgb"] {
                assert_eq!(f[k], a[k]);
            }
            let l = &f["layers"][0];
            let same = |x: &&J| {
                ["cloud_cover", "optical_depth", "wind_m_s"]
                    .iter()
                    .all(|k| x[k] == l[k])
            };
            assert!(a["layers"].as_array().unwrap().iter().any(|x| same(&x)));
        }
    }
}

/// On the lane too: the bytes a worker set aside are the ones the answer names.
#[test]
fn the_lane_is_the_same_through_a_worker() {
    let ask = |k: &mut Kernel| {
        let mut w = k.worker()();
        let mut ticket = None;
        loop {
            match k.ask(&glow(2), true, ticket) {
                Asked::Answer(a, segs) => return (a, segs, ticket.is_some()),
                Asked::Waiting(t) => ticket = Some(t),
            }
            while let Some(job) = k.next_job(0) {
                k.job_done(0, &w.run_job(&job));
            }
        }
    };
    let alone = fresh(Mode::On).handle_lane(&glow(2));
    let (a, segs, waited) = ask(&mut fresh(Mode::On));
    assert!(waited && !segs.is_empty());
    assert!((a, segs) == alone);
}

/// A task is made only once what it is made from is in, and the master does itself what a worker that stopped had in
/// hand, and what comes back as anything but the very result asked for.
#[test]
fn only_the_very_result_asked_for_is_filed() {
    let mut k = fresh(Mode::On);
    let io = globe(&body(&mut k, "Io"));
    let right = fresh(Mode::On).handle_json(&io);
    let mut k = fresh(Mode::On);
    let mut w = k.worker()();
    let Asked::Waiting(first) = k.ask(&io, false, None) else {
        panic!("answered at once");
    };
    // Every world's envelope first, side by side; not one tile is known of yet.
    assert_eq!(k.workers_wanted(), 40);
    let lost = k.next_job(0).unwrap();
    assert!(k.worker_gone(0).is_empty(), "39 more to wait for");
    let mut ready = vec![];
    while let Some(job) = k.next_job(1) {
        assert_ne!(job, lost, "not tried on another kernel");
        ready = k.job_done(1, &w.run_job(&job));
    }
    assert_eq!(ready, [first]);
    let Asked::Waiting(again) = k.ask(&io, false, Some(first)) else {
        panic!("no tiles wanted");
    };
    assert_eq!(k.went().lost, 1);
    // Now its six tiles: one kernel makes the atlas, and too few wait for it to be worth making on another.
    assert_eq!((again, k.workers_wanted()), (first, 1));
    // A kernel under other physics works out something else, under another key.
    let job = k.next_job(1).unwrap();
    let other = Kernel::new().run_job(&job);
    assert!(k.job_done(1, &other).is_empty());
    assert_eq!(k.went().refused, 1);
    let mut ready = vec![];
    while let Some(job) = k.next_job(1) {
        let mut made = w.run_job(&job);
        made.truncate(made.len() - 1); // cut short on the way
        ready = k.job_done(1, &made);
    }
    assert_eq!((ready, k.went().refused), (vec![first], 6));
    let Asked::Answer(a, _) = k.ask(&io, false, Some(first)) else {
        panic!("still waiting");
    };
    assert!(a == right);
}

/// `cargo test --release -p sse-kernel --lib pool_bench -- --ignored --nocapture`
#[test]
#[ignore = "timings"]
#[allow(clippy::disallowed_methods)] // a timing on this machine, not a kernel
fn pool_bench() {
    let mut k = fresh(Mode::On);
    let names = worlds(&mut k);
    let earth = &names.iter().find(|x| x.0 == "Earth").unwrap().1;
    let system = json!({"op":"resolved_system","system":SOL}).to_string();
    let each = |l: &[(String, String)]| l.iter().map(|x| globe(&x.1)).collect::<Vec<_>>();
    let near = (0..24).map(|i| (i / 4, (i % 2) as u32, (i / 2 % 2) as u32));
    let sets: Vec<(&str, Vec<String>)> = vec![
        ("open the system", vec![system.clone()]),
        ("Earth's globe", vec![globe(earth)]),
        ("Earth, 24 finer tiles", vec![ground(earth, 1, near)]),
        ("all the worlds' globes", each(&names)),
        ("Saturn's face, 18 reads", {
            let saturn = &names.iter().find(|x| x.0 == "Saturn").unwrap().1;
            (0..18)
                .map(|i| json!({"op":"weather","system":SOL,"body":saturn,"at_s":0,"day":0.0,"n":48,"colour":true,"seen_only":true,"want":if i < 6 {"field"} else {"patch"},"tile":[i % 6,0,0,0],"lat":-80.0 + 9.0 * i as f64,"lon":10.0,"half_km":9000.0}).to_string())
                .collect()
        }),
        (
            "stars to 5.5, 8 parts",
            (0..8).map(|p| stars(5.5, p)).collect(),
        ),
        (
            "the glow, 8 parts",
            (0..8)
                .map(|p| json!({"op":"sky_glow","nside":16,"part":p}).to_string())
                .collect(),
        ),
    ];
    let only = std::env::var("ONLY").unwrap_or_default();
    let sizes: Vec<usize> = std::env::var("SIZES").map_or(vec![1, 2, 4, 7], |s| {
        s.split(',').map(|x| x.parse().unwrap()).collect()
    });
    for (what, asks) in sets.into_iter().filter(|s| s.0.contains(&only)) {
        let mut k = fresh(Mode::On);
        k.kept().set_budget(1 << 30);
        if what.starts_with("Earth") || what.starts_with("all") {
            k.handle_json(&system);
        }
        let t = std::time::Instant::now();
        let alone: Vec<String> = asks.iter().map(|a| k.handle_json(a)).collect();
        let solo = t.elapsed().as_secs_f64();
        print!("{what:<24} alone {solo:6.2} s");
        for most in sizes.iter().copied() {
            let mut k = fresh(Mode::On);
            k.kept().set_budget(1 << 30);
            if what.starts_with("Earth") || what.starts_with("all") {
                k.handle_json(&system);
            }
            let t = std::time::Instant::now();
            let (got, started) = pooled(&mut k, &asks, most, false);
            let s = t.elapsed().as_secs_f64();
            same(&alone, &got, &asks);
            print!("  | {started} workers {s:5.2} s x{:.1}", solo / s);
            let w = k.went();
            assert_eq!((w.refused, w.lost), (0, 0));
            if most == 7 {
                print!("  {w:?}");
            }
        }
        println!();
    }
}

/// A worker with nothing to do does not make another's atlas again for the last faces of a globe, as it did for 28 of the
/// Solar System's 40 worlds: each costs the time of up to six tiles and the memory to make it.
#[test]
fn a_globes_atlas_is_made_once_however_many_workers_are_free() {
    let mut k = fresh(Mode::On);
    let asks = ["Io", "Mars"].map(|n| globe(&body(&mut k, n)));
    pooled(&mut k, &asks, 4, false);
    assert_eq!((k.went().atlases_again, k.went().lost), (0, 0));
}

/// What is laid on a star is in no record of it, so neither in a job nor in its key: such a sky is read at home, and
/// the one kept from before the shell was there is not given for it.
#[test]
fn a_star_in_a_shell_is_seen_in_it_through_a_pool() {
    let mut k = crate::star_engines_tests::adopted();
    k.kept.set_mode(Mode::On);
    let ask = [crate::afar_tests::sky_ask(&mut k).1.to_string()];
    let bare = pooled(&mut k, &ask, 2, false).0;
    assert_eq!(bare[0], k.handle_json(&ask[0]));
    assert_eq!(k.went().tasks, 1);
    let shell =
        json!({"radius_m": 0.04 * sse_core::sheet::AU, "efficiency": 0.0, "sent_away": 0.0});
    crate::star_engines_tests::build(&mut k, json!({"type": "dyson-sphere", "settings": shell}));
    let shelled = pooled(&mut k, &ask, 2, false).0;
    assert_eq!(shelled[0], k.handle_json(&ask[0]));
    assert_ne!(shelled, bare);
    assert_eq!(k.went().tasks, 1);
}

/// Anything in any order: which worker is free, which is done first, which stops with a job in hand (its result may still
/// come, too late), which result is spoilt, and edits in between. Every answer is the one a kernel alone gives then.
fn jumbled(seed: u64, keeps: usize) {
    let mut x = seed.wrapping_add(1);
    let mut draw = move |n: usize| {
        x = x
            .wrapping_mul(6_364_136_223_846_793_005)
            .wrapping_add(1_442_695_040_888_963_407);
        (x >> 33) as usize % n
    };
    let mut solo = fresh(Mode::On);
    let (io, mars) = (body(&mut solo, "Io"), body(&mut solo, "Mars"));
    let mass = |kg: f64| {
        json!({"op":"set_authored","edit":{"address":mars,"field":"body.mass","value":kg,"occurred_at_s":0}})
            .to_string()
    };
    let system = json!({"op":"resolved_system","system":SOL}).to_string();
    let mut script = vec![
        system,
        globe(&io),
        globe(&mars),
        glow(1),
        mass(7.5e23),
        // Two that share their jobs.
        globe(&mars),
        globe(&mars),
        mass(5.5e23),
        stars(3.0, 6),
        ground(&mars, 1, [(0, 0, 0), (3, 1, 1)].into_iter()),
    ];
    script.reverse();
    let mut k = fresh(Mode::On);
    k.kept().set_budget(keeps);
    // Each with the job it has, by its own number; one that stops is not replaced, as in packages/kernel-client/src/pool.ts.
    let mut workers: Vec<(u32, Kernel, Option<Vec<u8>>)> =
        (0..4).map(|n| (n, k.worker()(), None)).collect();
    let mut waiting: BTreeMap<u32, String> = BTreeMap::new();
    let mut answered = 0;
    let mut ask = |k: &mut Kernel, waiting: &mut BTreeMap<u32, String>, a: String, t| match k
        .ask(&a, false, t)
    {
        Asked::Waiting(t) => drop(waiting.insert(t, a)),
        Asked::Answer(got, _) => {
            assert!(got == solo.handle_json(&a), "seed {seed}: {a}");
            answered += 1;
        }
    };
    while !script.is_empty() || !waiting.is_empty() {
        let ready = match draw(6) {
            0 | 1 => {
                if let Some(a) = script.pop() {
                    ask(&mut k, &mut waiting, a, None);
                }
                vec![]
            }
            // One worker always lives, or the script would wait for ever.
            2 if workers.len() > 1 && draw(12) == 0 => {
                let (n, mut w, job) = workers.remove(draw(workers.len()));
                let ready = k.worker_gone(n);
                if let Some(j) = job {
                    assert!(k.job_done(n, &w.run_job(&j)).is_empty(), "too late");
                }
                ready
            }
            _ => {
                let i = draw(workers.len());
                let (n, w, job) = &mut workers[i];
                match job.take() {
                    None => {
                        *job = k.next_job(*n);
                        vec![]
                    }
                    Some(j) => {
                        let mut made = w.run_job(&j);
                        if draw(25) == 0 {
                            made.truncate(made.len() / 2);
                        }
                        k.job_done(*n, &made)
                    }
                }
            }
        };
        for t in ready {
            let a = waiting.remove(&t).unwrap();
            ask(&mut k, &mut waiting, a, Some(t));
        }
    }
    assert_eq!(answered, 10);
    let left = workers.iter().all(|w| w.2.is_none());
    assert!(left && k.workers_wanted() == 0, "a job nobody waits for");
}

#[test]
fn any_order_of_things_gives_one_kernels_answers() {
    (0..4).for_each(|seed| jumbled(seed, 384 << 20));
}

/// Results that are gone again before they are read: worked out where they were asked, never asked for for ever.
#[test]
fn a_store_that_keeps_nothing_still_answers() {
    jumbled(9, 1);
}

/// Two asks that want the same share its jobs, and both hear of one that came to nothing.
#[test]
fn a_job_two_asks_share_is_done_once_and_lost_to_both() {
    let mut k = fresh(Mode::On);
    let system = json!({"op":"resolved_system","system":SOL}).to_string();
    let right = fresh(Mode::On).handle_json(&system);
    let ticket = |k: &mut Kernel| match k.ask(&system, false, None) {
        Asked::Waiting(t) => t,
        Asked::Answer(..) => panic!("answered at once"),
    };
    let two = [ticket(&mut k), ticket(&mut k)];
    assert_eq!((k.went().tasks, k.workers_wanted()), (40, 40));
    let mut w = k.worker()();
    while let Some(job) = k.next_job(0) {
        if k.workers_wanted() == 0 {
            break; // the last, which it stops with
        }
        assert!(k.job_done(0, &w.run_job(&job)).is_empty());
    }
    assert_eq!(k.worker_gone(0), two);
    for t in two {
        let Asked::Answer(a, _) = k.ask(&system, false, Some(t)) else {
            panic!("asked of another worker");
        };
        assert!(a == right);
    }
    assert_eq!((k.went().tasks, k.went().lost), (40, 1));
}
