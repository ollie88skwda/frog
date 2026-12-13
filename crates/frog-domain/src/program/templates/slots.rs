//! Port of program/templates/slots.ts. TS module-level constants become zero-arg fns (owned Strings).
use crate::program::rules::PROGRAM_RULES as R;
use crate::program::types::*;

#[derive(Clone, Copy, PartialEq)]
enum Kind {
    Heavy,
    Accessory,
}

fn rx(sets: f64, reps: [f64; 2], kind: Kind, warmup: Warmup) -> SlotPrescription {
    SlotPrescription {
        sets,
        reps,
        rir: R.rir_default,
        rest_sec: if kind == Kind::Heavy { R.rest_heavy_sec } else { R.rest_accessory_sec },
        warmup,
    }
}

fn m(match_key: &str, stability: SlotStability, joint_action: &str, why: Option<&str>) -> MenuEntry {
    MenuEntry {
        match_key: match_key.to_string(),
        stability,
        joint_action: joint_action.to_string(),
        why: why.map(|s| s.to_string()),
    }
}

fn strs(xs: &[&str]) -> Vec<String> {
    xs.iter().map(|s| s.to_string()).collect()
}

fn heavy_iso() -> [f64; 2] {
    [R.reps_most[0], R.reps_most[1]]
}

use SlotStability::{Free, Moderate, Stable};

pub fn slot_leg_press() -> SlotTemplate {
    SlotTemplate {
        slot: "1a".into(),
        role: SlotRole::MainCompound,
        credits: Credits { direct: strs(&["quads"]), indirect: strs(&["glutes"]) },
        region: RegionCellKey::QuadsVasti,
        joint_actions: strs(&["knee-extension", "hip-extension"]),
        menu: vec![
            m("Leg Press", Stable, "knee-extension", Some("Easy to load and progress (R13).")),
            m("Hack Squat", Stable, "knee-extension", None),
            m("Squat", Free, "knee-extension", None),
            m("Dumbbell Lunges", Moderate, "knee-extension", None),
            m("Bodyweight Squat", Moderate, "knee-extension", None),
        ],
        rx: rx(3.0, [5.0, 7.0], Kind::Heavy, Warmup::Ramp2),
        heavy_reps: None,
        per_session: None,
        only_sessions: None,
        first_set_max: Some(true),
        rules: strs(&["R8b", "R12b", "R13", "R15", "R17b"]),
        note: None,
    }
}

pub fn slot_leg_ext() -> SlotTemplate {
    SlotTemplate {
        slot: "1b".into(),
        role: SlotRole::Isolation,
        credits: Credits { direct: strs(&["quads"]), indirect: vec![] },
        region: RegionCellKey::QuadsRf,
        joint_actions: strs(&["knee-extension"]),
        menu: vec![m(
            "Leg Extension",
            Stable,
            "knee-extension",
            Some("Adds the rectus femoris, which squats and presses train less (R12b)."),
        )],
        rx: rx(2.0, [10.0, 15.0], Kind::Accessory, Warmup::None),
        heavy_reps: Some(heavy_iso()),
        per_session: None,
        only_sessions: None,
        first_set_max: None,
        rules: strs(&["R8b", "R12b", "R15"]),
        note: Some("Practical default, not tested in a study.".into()),
    }
}

pub fn slot_rdl() -> SlotTemplate {
    SlotTemplate {
        slot: "2".into(),
        role: SlotRole::Compound,
        credits: Credits { direct: strs(&["hamstrings"]), indirect: strs(&["glutes"]) },
        region: RegionCellKey::HamsHinge,
        joint_actions: strs(&["hip-extension"]),
        menu: vec![
            m("Romanian Deadlift", Free, "hip-extension", None),
            m("Stiff-Legged Dumbbell Deadlift", Free, "hip-extension", None),
        ],
        rx: rx(3.0, [6.0, 8.0], Kind::Heavy, Warmup::Ramp1),
        heavy_reps: None,
        per_session: None,
        only_sessions: None,
        first_set_max: Some(true),
        rules: strs(&["R8b", "R12b", "R15", "R17b"]),
        note: None,
    }
}

pub fn slot_chest_press() -> SlotTemplate {
    let a = "shoulder-horizontal-adduction";
    SlotTemplate {
        slot: "3".into(),
        role: SlotRole::Compound,
        credits: Credits { direct: strs(&["pecs"]), indirect: strs(&["triceps"]) },
        region: RegionCellKey::Chest,
        joint_actions: strs(&[a, "elbow-extension"]),
        menu: vec![
            m("Leverage Chest Press", Stable, a, None),
            m("Machine Bench Press", Stable, a, None),
            m("Dumbbell Bench Press", Moderate, a, None),
            m("Cable Chest Press", Moderate, a, None),
            m("Bench Press", Free, a, None),
            m("Pushups", Moderate, a, None),
        ],
        rx: rx(3.0, [6.0, 8.0], Kind::Heavy, Warmup::Ramp1),
        heavy_reps: None,
        per_session: None,
        only_sessions: None,
        first_set_max: Some(true),
        rules: strs(&["R8b", "R12b", "R15", "R17b"]),
        note: None,
    }
}

pub fn slot_incline_press() -> SlotTemplate {
    let a = "shoulder-horizontal-adduction";
    SlotTemplate {
        slot: "3".into(),
        role: SlotRole::Compound,
        credits: Credits { direct: strs(&["upper-pecs"]), indirect: strs(&["triceps"]) },
        region: RegionCellKey::UpperChest,
        joint_actions: strs(&[a, "elbow-extension"]),
        menu: vec![
            m("Leverage Incline Chest Press", Stable, a, None),
            m("Incline Dumbbell Press", Moderate, a, None),
            m("Incline Cable Chest Press", Moderate, a, None),
            m("Incline Bench Press", Free, a, None),
        ],
        rx: rx(3.0, [6.0, 8.0], Kind::Heavy, Warmup::Ramp1),
        heavy_reps: None,
        per_session: None,
        only_sessions: None,
        first_set_max: Some(true),
        rules: strs(&["R8b", "R12b", "R15", "R17b"]),
        note: None,
    }
}

pub fn slot_row() -> SlotTemplate {
    SlotTemplate {
        slot: "4".into(),
        role: SlotRole::Compound,
        credits: Credits { direct: strs(&["lats", "mid-traps-rhomboids"]), indirect: strs(&["biceps"]) },
        region: RegionCellKey::Back,
        joint_actions: strs(&["shoulder-extension", "scapular-retraction", "elbow-flexion"]),
        menu: vec![
            m("Lying T-Bar Row", Stable, "shoulder-extension", Some("Chest-supported.")),
            m("Dumbbell Incline Row", Stable, "shoulder-extension", Some("Chest-supported.")),
            m("Seated Cable Row", Stable, "shoulder-extension", None),
            m("Lat Pulldown", Stable, "shoulder-adduction", None),
            m("Chin-Up", Moderate, "shoulder-adduction", None),
        ],
        rx: rx(3.0, [6.0, 8.0], Kind::Heavy, Warmup::Ramp1),
        heavy_reps: None,
        per_session: None,
        only_sessions: None,
        first_set_max: Some(true),
        rules: strs(&["R8b", "R12b", "R15", "R17b"]),
        note: None,
    }
}

pub fn slot_pull() -> SlotTemplate {
    SlotTemplate {
        menu: vec![
            m("Lat Pulldown", Stable, "shoulder-adduction", None),
            m("Seated Cable Row", Stable, "shoulder-extension", None),
            m("Lying T-Bar Row", Stable, "shoulder-extension", None),
            m("Dumbbell Incline Row", Stable, "shoulder-extension", None),
            m("Chin-Up", Moderate, "shoulder-adduction", None),
        ],
        ..slot_row()
    }
}

pub fn slot_lateral_raise() -> SlotTemplate {
    SlotTemplate {
        slot: "5".into(),
        role: SlotRole::Isolation,
        credits: Credits { direct: strs(&["side-delts"]), indirect: vec![] },
        region: RegionCellKey::SideDelts,
        joint_actions: strs(&["shoulder-abduction"]),
        menu: vec![
            m(
                "Lateral Raise",
                Moderate,
                "shoulder-abduction",
                Some("Dumbbell and cable raises grew side delts similarly (R12b)."),
            ),
            m("Side Lateral Raise", Moderate, "shoulder-abduction", None),
        ],
        rx: rx(3.0, [10.0, 15.0], Kind::Accessory, Warmup::None),
        heavy_reps: Some(heavy_iso()),
        per_session: None,
        only_sessions: None,
        first_set_max: None,
        rules: strs(&["R8b", "R12b", "R15"]),
        note: None,
    }
}

pub fn slot_incline_curl() -> SlotTemplate {
    SlotTemplate {
        slot: "6".into(),
        role: SlotRole::Isolation,
        credits: Credits { direct: strs(&["biceps"]), indirect: vec![] },
        region: RegionCellKey::Biceps,
        joint_actions: strs(&["elbow-flexion"]),
        menu: vec![
            m(
                "Incline Dumbbell Curl",
                Moderate,
                "elbow-flexion",
                Some("Incline curls favoured the biceps brachii; total elbow-flexor growth was similar (R12b)."),
            ),
            m("Machine Bicep Curl", Stable, "elbow-flexion", None),
            m("Cable Preacher Curl", Stable, "elbow-flexion", None),
            m("Dumbbell Bicep Curl", Moderate, "elbow-flexion", None),
            m("Barbell Curl", Free, "elbow-flexion", None),
        ],
        rx: rx(2.0, [10.0, 12.0], Kind::Accessory, Warmup::None),
        heavy_reps: Some(heavy_iso()),
        per_session: None,
        only_sessions: None,
        first_set_max: None,
        rules: strs(&["R8b", "R12b", "R15"]),
        note: None,
    }
}

pub fn slot_cable_curl() -> SlotTemplate {
    SlotTemplate {
        slot: "7a".into(),
        menu: vec![
            m("Cable Preacher Curl", Stable, "elbow-flexion", None),
            m("Machine Bicep Curl", Stable, "elbow-flexion", None),
            m("Incline Dumbbell Curl", Moderate, "elbow-flexion", None),
            m("Dumbbell Bicep Curl", Moderate, "elbow-flexion", None),
        ],
        ..slot_incline_curl()
    }
}

pub fn slot_overhead_triceps() -> SlotTemplate {
    SlotTemplate {
        slot: "7".into(),
        role: SlotRole::Isolation,
        credits: Credits { direct: strs(&["triceps"]), indirect: vec![] },
        region: RegionCellKey::TricepsLong,
        joint_actions: strs(&["elbow-extension"]),
        menu: vec![
            m(
                "Triceps Overhead Extension with Rope",
                Stable,
                "elbow-extension",
                Some("Overhead extensions grew the long head more (R12b)."),
            ),
            m("Cable Rope Overhead Triceps Extension", Stable, "elbow-extension", None),
            m("Standing Dumbbell Triceps Extension", Moderate, "elbow-extension", None),
            m("Standing Overhead Barbell Triceps Extension", Free, "elbow-extension", None),
        ],
        rx: rx(2.0, [10.0, 12.0], Kind::Accessory, Warmup::None),
        heavy_reps: Some(heavy_iso()),
        per_session: None,
        only_sessions: None,
        first_set_max: None,
        rules: strs(&["R8b", "R12b", "R15"]),
        note: None,
    }
}

pub fn slot_calf() -> SlotTemplate {
    SlotTemplate {
        slot: "8".into(),
        role: SlotRole::Isolation,
        credits: Credits { direct: strs(&["calves"]), indirect: vec![] },
        region: RegionCellKey::CalvesGastroc,
        joint_actions: strs(&["ankle-plantarflexion"]),
        menu: vec![
            m("Standing Calf Raises", Stable, "ankle-plantarflexion", None),
            m("Calf Raise", Stable, "ankle-plantarflexion", None),
            m("Standing Dumbbell Calf Raise", Moderate, "ankle-plantarflexion", None),
            m("Standing Barbell Calf Raise", Free, "ankle-plantarflexion", None),
        ],
        rx: rx(3.0, [10.0, 15.0], Kind::Accessory, Warmup::None),
        heavy_reps: Some(heavy_iso()),
        per_session: None,
        only_sessions: None,
        first_set_max: None,
        rules: strs(&["R8b", "R12b", "R15"]),
        note: Some("Practical default, not tested in a study.".into()),
    }
}

pub fn slot_seated_curl() -> SlotTemplate {
    SlotTemplate {
        slot: "6".into(),
        role: SlotRole::Isolation,
        credits: Credits { direct: strs(&["hamstrings"]), indirect: vec![] },
        region: RegionCellKey::HamsBiarticular,
        joint_actions: strs(&["knee-flexion"]),
        menu: vec![
            m(
                "Seated Leg Curl",
                Stable,
                "knee-flexion",
                Some("Seated curls grew the hamstrings more than lying curls (R12b)."),
            ),
            m("Leg Curl", Stable, "knee-flexion", None),
            m("Lying Leg Curls", Stable, "knee-flexion", None),
        ],
        rx: rx(2.0, [10.0, 12.0], Kind::Accessory, Warmup::None),
        heavy_reps: Some(heavy_iso()),
        per_session: None,
        only_sessions: None,
        first_set_max: None,
        rules: strs(&["R8b", "R12b", "R15"]),
        note: None,
    }
}

pub fn slot_hip_thrust() -> SlotTemplate {
    SlotTemplate {
        slot: "9".into(),
        role: SlotRole::Compound,
        credits: Credits { direct: strs(&["glutes"]), indirect: strs(&["hamstrings"]) },
        region: RegionCellKey::Glutes,
        joint_actions: strs(&["hip-extension"]),
        menu: vec![m("Barbell Hip Thrust", Moderate, "hip-extension", None)],
        rx: rx(1.0, [8.0, 12.0], Kind::Heavy, Warmup::None),
        heavy_reps: None,
        per_session: None,
        only_sessions: None,
        first_set_max: None,
        rules: strs(&["R7b", "R12b"]),
        note: Some("Added so glutes reach 10 weekly sets without a sixth direct quad or hamstring set in one session (R7b).".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::anatomy::{JOINT_ACTIONS, MUSCLES};
    use crate::evidence::rules::evidence_rule;
    use crate::program::recommend::program_templates;

    #[test]
    fn template_data_well_formed() {
        for t in program_templates() {
            for s in &t.sessions {
                let mut ids = std::collections::HashSet::new();
                for slot in &s.slots {
                    assert!(ids.insert(slot.slot.clone()), "{} dup slot {}", t.id, slot.slot);
                    for m in slot.credits.direct.iter().chain(&slot.credits.indirect) {
                        assert!(MUSCLES.iter().any(|x| x.key == m.as_str()), "{m}");
                    }
                    for a in &slot.joint_actions {
                        assert!(JOINT_ACTIONS.iter().any(|x| x.key == a.as_str()), "{a}");
                    }
                    for e in &slot.menu {
                        assert!(JOINT_ACTIONS.iter().any(|x| x.key == e.joint_action.as_str()), "{}", e.match_key);
                    }
                    for id in &slot.rules {
                        assert!(evidence_rule(id).is_some(), "{id}");
                    }
                }
            }
            for id in &t.provenance.rules {
                assert!(evidence_rule(id).is_some(), "{id}");
            }
        }
    }
}
