//! Port of program/config.ts. Runtime guard for `programs.config`.
//! Divergences (documented): `answers` / `block.fixed` are validated as in TS but then deserialized
//! into typed structs, so unknown extra keys inside them are dropped and a malformed `block.fixed`
//! object (kept verbatim by TS) is dropped instead.
use super::rules::PROGRAM_RULES as R;
use super::types::*;
use crate::jsmath;
use serde_json::Value;

fn is_obj(v: &Value) -> bool {
    v.is_object()
}
fn is_num(v: &Value) -> bool {
    v.as_f64().map_or(false, |x| x.is_finite())
}
fn parse_range(v: &Value) -> Option<[f64; 2]> {
    let a = v.as_array()?;
    if a.len() != 2 || !a.iter().all(is_num) {
        return None;
    }
    Some([a[0].as_f64()?, a[1].as_f64()?])
}

fn parse_schedule(v: &Value) -> Option<ProgramSchedule> {
    if !is_obj(v) {
        return None;
    }
    let kind = v.get("kind").and_then(|k| k.as_str());
    if kind == Some("interval") {
        let d = v.get("everyDays").and_then(|x| x.as_f64());
        if matches!(d, Some(x) if x == 1.0 || x == 2.0 || x == 3.0) {
            return Some(ProgramSchedule::Interval { every_days: d.unwrap_or(2.0) });
        }
    }
    if kind == Some("weekdays") {
        if let Some(days) = v.get("days").and_then(|d| d.as_array()) {
            let mut out = Vec::new();
            for d in days {
                let x = d.as_f64()?;
                if !(x.fract() == 0.0 && (0.0..=6.0).contains(&x)) {
                    return None;
                }
                out.push(x as u8);
            }
            return Some(ProgramSchedule::Weekdays { days: out });
        }
    }
    None
}

fn parse_answers(v: &Value) -> Option<BuilderAnswers> {
    if !is_obj(v) {
        return None;
    }
    let schedule = parse_schedule(v.get("schedule")?)?;
    let goal = match v.get("goal").and_then(|x| x.as_str())? {
        "muscle" => ProgramGoal::Muscle,
        "strength" => ProgramGoal::Strength,
        "general" => ProgramGoal::General,
        "maintain" => ProgramGoal::Maintain,
        _ => return None,
    };
    let status = match v.get("status").and_then(|x| x.as_str())? {
        "new" => TrainingStatus::New,
        "intermediate" => TrainingStatus::Intermediate,
        "experienced" => TrainingStatus::Experienced,
        _ => return None,
    };
    let eq = v.get("equipment")?.as_array()?;
    let mut equipment = Vec::new();
    for e in eq {
        equipment.push(e.as_str()?.to_string());
    }
    let minutes = v.get("minutes").and_then(|x| x.as_f64())?;
    if ![30.0, 45.0, 60.0, 75.0, 90.0].contains(&minutes) {
        return None;
    }
    Some(BuilderAnswers { schedule, goal, status, equipment, minutes })
}

fn parse_override(v: &Value) -> Option<SlotOverride> {
    if !is_obj(v) {
        return None;
    }
    let slot = v.get("slot")?.as_str()?.to_string();
    let mut o = SlotOverride { slot, ..Default::default() };
    if let Some(s) = v.get("session").and_then(|x| x.as_str()) {
        o.session = Some(s.to_string());
    }
    if let Some(x) = v.get("sets") {
        if is_num(x) {
            o.sets = x.as_f64();
        }
    }
    o.reps = v.get("reps").and_then(parse_range);
    o.rir = v.get("rir").and_then(parse_range);
    o.rest_sec = v.get("restSec").and_then(parse_range);
    if let Some(s) = v.get("exerciseId").and_then(|x| x.as_str()) {
        o.exercise_id = Some(s.to_string());
    }
    if v.get("remove") == Some(&Value::Bool(true)) {
        o.remove = Some(true);
    }
    Some(o)
}

pub fn parse_saved_program_config(v: &Value) -> Option<SavedProgramConfig> {
    if !is_obj(v) {
        return None;
    }
    let template_id = v.get("templateId")?.as_str()?.to_string();
    let answers = parse_answers(v.get("answers")?)?;
    let empty = Value::Object(Default::default());
    let ph = match v.get("philosophy") {
        Some(p) if is_obj(p) => p,
        _ => &empty,
    };
    let philosophy = Philosophy {
        first_set: match ph.get("firstSet").and_then(|x| x.as_str()) {
            Some("off") => FirstSet::Off,
            Some("top") => FirstSet::Top,
            Some("max") => FirstSet::Max,
            _ => DEFAULT_PHILOSOPHY.first_set,
        },
        rep_bias: if ph.get("repBias").and_then(|x| x.as_str()) == Some("research") { RepBias::Research } else { RepBias::Heavy },
        grouping: if ph.get("grouping").and_then(|x| x.as_str()) == Some("region") { Grouping::Region } else { Grouping::JointAction },
    };
    let b = match v.get("block") {
        Some(b) if is_obj(b) => b,
        _ => &empty,
    };
    let every_weeks = match b.get("everyWeeks") {
        Some(x) if is_num(x) => {
            let r = jsmath::round(x.as_f64().unwrap_or(6.0));
            f64::min(R.deload_interval_weeks[1], f64::max(R.deload_interval_weeks[0], r))
        }
        _ => 6.0,
    };
    let fixed: Option<FixedBlock> = match b.get("fixed") {
        Some(f) if is_obj(f) => serde_json::from_value(f.clone()).ok(),
        _ => None,
    };
    let overrides = match v.get("overrides") {
        Some(Value::Array(a)) => a.iter().filter_map(parse_override).collect(),
        _ => Vec::new(),
    };
    let started_at = match b.get("startedAt") {
        Some(x) if is_num(x) => x.as_f64(),
        _ => None,
    };
    Some(SavedProgramConfig { template_id, answers, philosophy, block: SavedBlock { started_at, every_weeks, fixed }, overrides })
}

/// TS `opts` of buildSavedConfig. `started_at: null` and absent both give `None`.
#[derive(Debug, Clone, Default, PartialEq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct BuildOpts {
    pub philosophy: Option<Philosophy>,
    pub overrides: Option<Vec<SlotOverride>>,
    pub started_at: Option<f64>,
    pub every_weeks: Option<f64>,
}

pub fn build_saved_config(template: &ProgramTemplate, answers: &BuilderAnswers, opts: &BuildOpts) -> SavedProgramConfig {
    SavedProgramConfig {
        template_id: template.id.clone(),
        answers: answers.clone(),
        philosophy: opts.philosophy.unwrap_or(template.philosophy),
        block: SavedBlock {
            started_at: opts.started_at,
            every_weeks: opts.every_weeks.unwrap_or(template.block.deload().every_weeks),
            fixed: match &template.block {
                BlockPlan::Fixed { fixed, .. } => Some(fixed.clone()),
                _ => None,
            },
        },
        overrides: opts.overrides.clone().unwrap_or_default(),
    }
}
