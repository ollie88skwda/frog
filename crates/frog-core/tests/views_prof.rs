#[path = "views_perf.rs"]
#[allow(dead_code)]
mod perf;
use frog_core::views::common::*;
use frog_core::views::*;
use frog_domain::tz::Tz;
extern "C" { fn clock_gettime(c: i32, ts: *mut [i64; 2]) -> i32; }
fn cpu() -> f64 { let mut t = [0i64; 2]; unsafe { clock_gettime(16, &mut t) }; t[0] as f64 * 1e3 + t[1] as f64 / 1e6 }
macro_rules! t { ($n:expr, $e:expr) => {{ let a = cpu(); let r = $e; eprintln!("{:<28}{:8.2} ms", $n, cpu() - a); r }}; }
#[test]
fn prof() {
    let src = perf::big_source();
    let env = ViewEnv { now: 1_797_174_000_000, tz: Tz::utc(), first_weekday: 0 };
    let h = t!("records_history", records_history(&src));
    t!("compute_records", frog_domain::records::records::compute_records(&h, Default::default()));
    t!("muscle_map", muscle_map(&src));
    let ci = t!("progress::coach_input", frog_core::views::progress::coach_input(&src, &env));
    {
        use frog_domain::coach::evaluate::evaluate_exercise;
        let mut ids: Vec<String> = vec![]; for s in &ci.sessions { for e in &s.exercises { if !ids.contains(&e.exercise_id) { ids.push(e.exercise_id.clone()); } } }
        t!("evaluate_exercise all", for id in &ids { evaluate_exercise(&ci, id, None); });
        let sets: usize = ci.sessions.iter().map(|s| s.exercises.iter().map(|e| e.sets.len()).sum::<usize>()).sum();
        eprintln!("ex ids {} sessions {} sets {}", ids.len(), ci.sessions.len(), sets);
    }
    t!("evaluate_coach", frog_domain::coach::evaluate::evaluate_coach(&ci));
    {
        use frog_domain::findings::{teaser::*, conditions::*};
        let c = progress::Cache::new();
        let hh = c.hist(&src);
        let fs: Vec<frog_domain::findings::types::FindingsSessionInput> = hh.history.iter().map(|s| frog_domain::findings::types::FindingsSessionInput { session_id: s.session_id.clone(), started_at: s.started_at as f64, condition_values: None, sets: s.exercises.iter().flat_map(|b| b.sets.iter().map(move |x| frog_domain::findings::types::FindingsSet { exercise_id: b.exercise_id.clone(), exercise_name: "x".into(), weight_kg: x.weight_kg, reps: x.reps, set_type: Some(x.set_type.clone()), rir: x.rir, rir_min: x.rir_min, rir_max: x.rir_max, rpe: x.rpe })).collect() }).collect();
        let pf = t!("progression_findings", progression_findings(&fs));
        let defs: Vec<_> = src.metrics.iter().filter(|m| m.scope == "session").map(|m| frog_domain::findings::conditions::ConditionMetricDef { id: m.id.clone(), name: m.name.clone() }).collect();
        t!("condition_findings", condition_findings(&fs, &defs));
        t!("condition_countdowns", condition_countdowns(&fs, &defs));
        t!("recs", for t in &pf.trends { frog_domain::findings::recommendations::recommendations_for_exercise(&t.exercise_id, &fs, t); });
    }
    let hi = HistoryIndex_new();
    t!("HistoryIndex build", hi.get(&src));
    let c = progress::Cache::new();
    t!("hist build + lab", progress::get_with(&c, &src, &env, "lab", "12w").unwrap());
    t!("year", reports::year_with(&c, &src, &env, 2026).unwrap());
    t!("session.get", session::get(&src, &env, &src.sessions[5].id).unwrap());
}
fn HistoryIndex_new() -> frog_core::views::history::HistoryIndex { frog_core::views::history::HistoryIndex::new() }
