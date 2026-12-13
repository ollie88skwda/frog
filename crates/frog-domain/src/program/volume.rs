//! Port of program/volume.ts. Weekly fractional-set meter (R6/R7/R7b).
use super::rules::PROGRAM_RULES as R;
use super::schedule::occurrences_per_week;
use super::types::*;
use crate::jsmath;
use serde::ser::{Serialize, SerializeMap, Serializer};
use serde::Deserialize;

/// Insertion-ordered string-keyed map (JS object iteration order for non-integer keys); serializes as a JSON object.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct Ordered<V>(pub Vec<(String, V)>);

impl<V> Ordered<V> {
    pub fn new() -> Self {
        Ordered(Vec::new())
    }
    pub fn get(&self, k: &str) -> Option<&V> {
        self.0.iter().find(|(key, _)| key == k).map(|(_, v)| v)
    }
    pub fn get_mut(&mut self, k: &str) -> Option<&mut V> {
        self.0.iter_mut().find(|(key, _)| key == k).map(|(_, v)| v)
    }
    pub fn entry_or(&mut self, k: &str, default: V) -> &mut V {
        if let Some(i) = self.0.iter().position(|(key, _)| key == k) {
            return &mut self.0[i].1;
        }
        self.0.push((k.to_string(), default));
        let last = self.0.len() - 1;
        &mut self.0[last].1
    }
    pub fn iter(&self) -> impl Iterator<Item = &(String, V)> {
        self.0.iter()
    }
}

impl<V: Serialize> Serialize for Ordered<V> {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        let mut m = s.serialize_map(Some(self.0.len()))?;
        for (k, v) in &self.0 {
            m.serialize_entry(k, v)?;
        }
        m.end()
    }
}

#[derive(Debug, Clone, Copy, Default, PartialEq, serde::Serialize, Deserialize)]
pub struct MuscleSets {
    pub direct: f64,
    pub indirect: f64,
    pub total: f64,
}

#[derive(Debug, Clone, PartialEq, serde::Serialize)]
pub struct TopMuscle {
    pub muscle: String,
    pub sets: f64,
}

#[derive(Debug, Clone, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionSummary {
    pub id: String,
    pub name: String,
    pub total_sets: f64,
    pub direct_by_muscle: Ordered<f64>,
    pub top: Option<TopMuscle>,
}

/// Per-muscle weekly fractional sets across the program's cycle.
pub fn weekly_sets(schedule: &ProgramSchedule, sessions: &[ViewSession], indirect_weight: f64) -> Ordered<MuscleSets> {
    let occ = occurrences_per_week(schedule, sessions);
    let mut out: Ordered<MuscleSets> = Ordered::new();
    for s in sessions {
        for slot in &s.slots {
            for m in &slot.credits.direct {
                out.entry_or(m, MuscleSets::default()).direct += slot.rx.sets * occ;
            }
            for m in &slot.credits.indirect {
                out.entry_or(m, MuscleSets::default()).indirect += slot.rx.sets * occ * indirect_weight;
            }
        }
    }
    for (_, m) in out.0.iter_mut() {
        m.total = m.direct + m.indirect;
    }
    out
}

/// Convenience: `weeklySets(view)` with the default indirect weight.
pub fn weekly_sets_view(view: &ProgramView) -> Ordered<MuscleSets> {
    weekly_sets(&view.schedule, &view.sessions, R.indirect_weight)
}

pub fn summarize_session(id: &str, name: &str, slots: &[ViewSlot]) -> SessionSummary {
    let mut direct_by_muscle: Ordered<f64> = Ordered::new();
    let mut total_sets = 0.0;
    for slot in slots {
        total_sets += slot.rx.sets;
        for m in &slot.credits.direct {
            *direct_by_muscle.entry_or(m, 0.0) += slot.rx.sets;
        }
    }
    let mut top: Option<TopMuscle> = None;
    for (muscle, sets) in direct_by_muscle.iter() {
        if top.as_ref().map_or(true, |t| *sets > t.sets) {
            top = Some(TopMuscle { muscle: muscle.clone(), sets: *sets });
        }
    }
    SessionSummary { id: id.to_string(), name: name.to_string(), total_sets, direct_by_muscle, top }
}

/// Sessions of the program per week that train the muscle (any credit).
pub fn weekly_frequency(schedule: &ProgramSchedule, sessions: &[ViewSession], muscle: &str) -> f64 {
    let occ = occurrences_per_week(schedule, sessions);
    let mut n = 0.0;
    for s in sessions {
        let trains = s.slots.iter().any(|slot| {
            slot.rx.sets > 0.0
                && (slot.credits.direct.iter().any(|m| m == muscle) || slot.credits.indirect.iter().any(|m| m == muscle))
        });
        if trains {
            n += occ;
        }
    }
    n
}

#[derive(Debug, Clone, Copy, PartialEq, serde::Serialize, Deserialize)]
pub struct SessionTimeEstimate {
    pub min: f64,
    pub max: f64,
}

/// Working-time estimate (R15/R15b; "inference, not measured").
pub fn estimate_minutes(slots: &[ViewSlot]) -> SessionTimeEstimate {
    let active: Vec<&ViewSlot> = slots.iter().filter(|s| s.rx.sets > 0.0).collect();
    let mut work_sec = 0.0;
    let mut rest_min_sec = 0.0;
    let mut rest_max_sec = 0.0;
    for s in &active {
        work_sec += s.rx.sets * R.time.work_sec_per_set;
        let gaps = f64::max(0.0, s.rx.sets - 1.0);
        rest_min_sec += gaps * s.rx.rest_sec[0];
        rest_max_sec += gaps * s.rx.rest_sec[1];
    }
    let change_sec = f64::max(0.0, active.len() as f64 - 1.0) * R.time.change_sec_per_exercise;
    SessionTimeEstimate {
        min: jsmath::round((work_sec + rest_min_sec + change_sec) / 60.0),
        max: jsmath::round((work_sec + rest_max_sec + change_sec) / 60.0),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::program::templates::{frog_default::frog_default, research_a::research_a, research_b::research_b};
    use crate::program::templates::research_c::research_c;
    use crate::program::schedule::sessions_per_week;
    use crate::program::view::view_of;
    use crate::program::recommend::program_templates;
    use crate::program::rules::PROGRAM_RULES as R;

    #[test]
    fn weekly_sets_match_program_docs() {
        for t in program_templates() {
            let w = weekly_sets_view(&view_of(&t, &Default::default()));
            for (m, exp) in &t.expected_weekly {
                assert!((w.get(m).map_or(f64::NAN, |x| x.total) - exp).abs() < 1e-5, "{} {}", t.id, m);
            }
        }
        assert_eq!(sessions_per_week(&frog_default().schedule), 3.5);
        let v = view_of(&research_a(), &Default::default());
        assert_eq!(summarize_session("full", "full", &v.sessions[0].slots).total_sets, 24.0);
    }
    #[test]
    fn program_b_session_totals() {
        let v = view_of(&research_b(), &Default::default());
        let total = |id: &str| summarize_session(id, id, &v.sessions.iter().find(|s| s.id == id).unwrap().slots);
        assert_eq!((total("mon").total_sets, total("wed").total_sets, total("fri").total_sets), (28.0, 28.0, 27.0));
        for s in &v.sessions {
            assert!(summarize_session(&s.id, &s.name, &s.slots).top.unwrap().sets <= R.direct_per_session[1]);
        }
        let has = |id: &str| v.sessions.iter().find(|s| s.id == id).unwrap().slots.iter().any(|x| x.slot == "9");
        assert_eq!([has("mon"), has("wed"), has("fri")], [false, true, false]);
    }
    #[test]
    fn program_c_deload_12_12_11() {
        use crate::program::deload::*;
        use crate::program::types::*;
        let v = view_of(&research_c(), &Default::default());
        let count = |id: &str| -> usize {
            let slots = &v.sessions.iter().find(|s| s.id == id).unwrap().slots;
            let exs: Vec<RoutineExerciseInput> = slots
                .iter()
                .enumerate()
                .map(|(i, s)| RoutineExerciseInput {
                    exercise_id: format!("e{i}"),
                    order_index: i as f64,
                    superset_group: None,
                    rest_sec: None,
                    note: None,
                    sets: (0..s.rx.sets as usize)
                        .map(|k| RoutineSetInput { set_no: k as f64, set_type: Some("normal".into()), target_weight_kg: Some(100.0), ..Default::default() })
                        .collect(),
                })
                .collect();
            let out = apply_deload(&exs, &default_set_rule());
            assert!(out.iter().flat_map(|e| &e.sets).all(|s| s.target_weight_kg == Some(100.0) && s.target_rir_min == Some(3.0) && s.target_rir_max == Some(4.0)));
            out.iter().map(|e| e.sets.len()).sum()
        };
        assert_eq!([count("mon"), count("wed"), count("fri")], [12, 12, 11]);
    }
    #[test]
    fn estimate_minutes_in_doc_range() {
        let e = estimate_minutes(&view_of(&research_a(), &Default::default()).sessions[0].slots);
        assert!(e.min >= 45.0 && e.max <= 62.0);
    }
}
