//! Port of domain/session-reducer.ts.
use super::exercise_types::SetType;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DraftSet {
    pub weight_kg: Option<f64>,
    pub reps: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub duration_sec: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub distance_m: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub set_type: Option<SetType>,
}

/// TS `Partial<DraftSet>`: `None` = key absent (keeps existing); `Some(None)` = explicit null.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct DraftSetPatch {
    #[serde(deserialize_with = "de_opt_opt")]
    pub weight_kg: Option<Option<f64>>,
    #[serde(deserialize_with = "de_opt_opt")]
    pub reps: Option<Option<f64>>,
    #[serde(deserialize_with = "de_opt_opt")]
    pub duration_sec: Option<Option<f64>>,
    #[serde(deserialize_with = "de_opt_opt")]
    pub distance_m: Option<Option<f64>>,
    pub set_type: Option<SetType>,
}

fn de_opt_opt<'de, D: serde::Deserializer<'de>>(d: D) -> Result<Option<Option<f64>>, D::Error> {
    Ok(Some(Option::<f64>::deserialize(d)?))
}

impl DraftSetPatch {
    fn apply(&self, s: &DraftSet) -> DraftSet {
        DraftSet {
            weight_kg: self.weight_kg.unwrap_or(s.weight_kg),
            reps: self.reps.unwrap_or(s.reps),
            duration_sec: self.duration_sec.unwrap_or(s.duration_sec),
            distance_m: self.distance_m.unwrap_or(s.distance_m),
            set_type: self.set_type.or(s.set_type),
        }
    }
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct DraftState {
    pub sets: Vec<DraftSet>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum Action {
    AddSet {
        #[serde(default)]
        set: Option<DraftSetPatch>,
    },
    InsertSets { index: f64, sets: Vec<DraftSet> },
    EditSet { index: f64, patch: DraftSetPatch },
    RemoveSet { index: f64 },
}

/// JS `Array.splice` start-index normalisation (negative counts from end, clamped).
fn splice_start(index: f64, len: usize) -> usize {
    if index.is_nan() {
        return 0;
    }
    let t = index.trunc();
    let l = len as f64;
    if t < 0.0 { f64::max(l + t, 0.0) as usize } else { f64::min(t, l) as usize }
}

pub fn reducer(state: &DraftState, action: &Action) -> DraftState {
    match action {
        Action::AddSet { set } => {
            let mut sets = state.sets.clone();
            let empty = DraftSet::default();
            sets.push(match set {
                Some(p) => p.apply(&empty),
                None => empty,
            });
            DraftState { sets }
        }
        Action::InsertSets { index, sets: ins } => {
            let mut sets = state.sets.clone();
            let at = splice_start(*index, sets.len());
            sets.splice(at..at, ins.iter().cloned());
            DraftState { sets }
        }
        Action::EditSet { index, patch } => DraftState {
            sets: state
                .sets
                .iter()
                .enumerate()
                .map(|(i, s)| if (i as f64) == *index { patch.apply(s) } else { s.clone() })
                .collect(),
        },
        Action::RemoveSet { index } => DraftState {
            sets: state.sets.iter().enumerate().filter(|(i, _)| (*i as f64) != *index).map(|(_, s)| s.clone()).collect(),
        },
    }
}

/// TS `ghostFor(prev, index)`: clamps to the last prior set; empty -> blank draft.
pub fn ghost_for(prev: &[DraftSet], index: usize) -> DraftSet {
    match prev.last() {
        None => DraftSet::default(),
        Some(last) => prev.get(index).unwrap_or(last).clone(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn ds(w: f64, r: f64) -> DraftSet { DraftSet { weight_kg: Some(w), reps: Some(r), ..Default::default() } }
    #[test]
    fn adds_and_edits() {
        let mut s = reducer(&DraftState::default(), &Action::AddSet { set: None });
        s = reducer(&s, &Action::EditSet { index: 0.0, patch: DraftSetPatch { weight_kg: Some(Some(100.0)), reps: Some(Some(8.0)), ..Default::default() } });
        assert_eq!(s.sets[0], ds(100.0, 8.0));
    }
    #[test]
    fn removes() {
        let s = DraftState { sets: vec![ds(100.0, 8.0), ds(100.0, 7.0)] };
        assert_eq!(reducer(&s, &Action::RemoveSet { index: 0.0 }).sets, vec![ds(100.0, 7.0)]);
    }
    #[test]
    fn ghost() {
        let prev = vec![ds(85.0, 9.0), ds(85.0, 8.0)];
        assert_eq!(ghost_for(&prev, 1), ds(85.0, 8.0));
        assert_eq!(ghost_for(&prev, 5), ds(85.0, 8.0));
        assert_eq!(ghost_for(&[], 0), DraftSet::default());
    }
}
