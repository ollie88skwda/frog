//! Port of domain/plan.ts (which routine to offer next).
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlanRoutine {
    pub id: String,
    pub folder_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlanHistoryEntry {
    pub routine_id: Option<String>,
    pub ended_at: Option<f64>,
}

/// When each routine was last completed.
pub fn last_performed_by_routine(history: &[PlanHistoryEntry]) -> HashMap<String, f64> {
    let mut out: HashMap<String, f64> = HashMap::new();
    for s in history {
        let (Some(rid), Some(end)) = (&s.routine_id, s.ended_at) else { continue };
        match out.get(rid) {
            Some(&prev) if !(end > prev) => {}
            _ => {
                out.insert(rid.clone(), end);
            }
        }
    }
    out
}

pub fn suggest_routine_id(routines: &[PlanRoutine], last_performed: &HashMap<String, f64>, program_folder_id: Option<&str>) -> Option<String> {
    let in_program: Vec<&PlanRoutine> = match program_folder_id {
        None => vec![],
        Some(f) => routines.iter().filter(|r| r.folder_id.as_deref() == Some(f)).collect(),
    };
    let pool: Vec<&PlanRoutine> = if !in_program.is_empty() { in_program } else { routines.iter().collect() };
    let mut it = pool.iter();
    let mut best = *it.next()?;
    let mut best_at = last_performed.get(&best.id).copied().unwrap_or(0.0);
    for r in pool.iter() {
        let at = last_performed.get(&r.id).copied().unwrap_or(0.0);
        if at < best_at {
            best = r;
            best_at = at;
        }
    }
    Some(best.id.clone())
}

#[cfg(test)]
mod tests {
    use super::*;
    const DAY: f64 = 86_400_000.0;
    const NOW: f64 = 1_785_000_000_000.0;
    fn r(id: &str, f: Option<&str>) -> PlanRoutine { PlanRoutine { id: id.into(), folder_id: f.map(String::from) } }
    fn program() -> Vec<PlanRoutine> { vec![r("push", Some("F")), r("pull", Some("F")), r("legs", Some("F"))] }
    fn loose() -> Vec<PlanRoutine> { vec![r("a", None), r("b", None), r("c", None)] }
    fn m(v: &[(&str, f64)]) -> HashMap<String, f64> { v.iter().map(|(k, x)| (k.to_string(), *x)).collect() }
    fn h(id: Option<&str>, e: Option<f64>) -> PlanHistoryEntry { PlanHistoryEntry { routine_id: id.map(String::from), ended_at: e } }
    #[test]
    fn last_performed() {
        let map = last_performed_by_routine(&[h(Some("push"), Some(NOW - 5.0 * DAY)), h(Some("push"), Some(NOW - DAY)), h(Some("pull"), Some(NOW - 3.0 * DAY))]);
        assert_eq!(map["push"], NOW - DAY);
        assert_eq!(map["pull"], NOW - 3.0 * DAY);
        assert_eq!(map.len(), 2);
        assert!(last_performed_by_routine(&[h(None, Some(NOW)), h(Some("push"), None)]).is_empty());
    }
    #[test]
    fn program_rotation() {
        let p = program();
        assert_eq!(suggest_routine_id(&p, &HashMap::new(), Some("F")).as_deref(), Some("push"));
        let mut last = m(&[("push", NOW - DAY)]);
        assert_eq!(suggest_routine_id(&p, &last, Some("F")).as_deref(), Some("pull"));
        last.insert("pull".into(), NOW);
        assert_eq!(suggest_routine_id(&p, &last, Some("F")).as_deref(), Some("legs"));
        let cycle = m(&[("push", NOW - 3.0 * DAY), ("pull", NOW - 2.0 * DAY), ("legs", NOW - DAY)]);
        assert_eq!(suggest_routine_id(&p, &cycle, Some("F")).as_deref(), Some("push"));
        let skipped = m(&[("legs", NOW - 20.0 * DAY), ("pull", NOW - 4.0 * DAY), ("push", NOW - DAY)]);
        assert_eq!(suggest_routine_id(&p, &skipped, Some("F")).as_deref(), Some("legs"));
        let mut rs = program();
        rs.push(r("extra", None));
        let l2 = m(&[("push", NOW - 3.0 * DAY), ("pull", NOW - 2.0 * DAY), ("legs", NOW - DAY), ("extra", NOW - 900.0 * DAY)]);
        assert_eq!(suggest_routine_id(&rs, &l2, Some("F")).as_deref(), Some("push"));
        assert_eq!(suggest_routine_id(&loose(), &m(&[("a", NOW - DAY)]), Some("empty")).as_deref(), Some("b"));
    }
    #[test]
    fn loose_routines() {
        let l = loose();
        assert_eq!(suggest_routine_id(&l, &m(&[("a", NOW - DAY), ("c", NOW - 30.0 * DAY)]), None).as_deref(), Some("b"));
        assert_eq!(suggest_routine_id(&l, &m(&[("a", NOW - DAY), ("b", NOW - 2.0 * DAY), ("c", NOW - 11.0 * DAY)]), None).as_deref(), Some("c"));
        assert_eq!(suggest_routine_id(&l, &m(&[("a", NOW - 5.0 * DAY), ("b", NOW - 5.0 * DAY), ("c", NOW - 5.0 * DAY)]), None).as_deref(), Some("a"));
        assert_eq!(suggest_routine_id(&[], &HashMap::new(), None), None);
        assert_eq!(suggest_routine_id(&[], &HashMap::new(), Some("F")), None);
    }
}
