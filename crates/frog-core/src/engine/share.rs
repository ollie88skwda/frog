//! `share.card`: what leaves the phone, already in the person's units (screens print these strings as they are).
use crate::views::common::{units, weight_unit_enum};
use crate::views::source::{Measurement, ViewSource};
use crate::views::types::{PostSaveSummary, RecordsView};
use frog_domain::domain::units::{format_volume_number, kg_to_lb, to_display_weight, WeightUnit};
use frog_domain::jsmath::num_to_string;
use serde::Serialize;

#[derive(Serialize)]
pub struct Stat {
    label: String,
    value: String,
}
#[derive(Serialize)]
pub struct Card {
    kind: &'static str,
    title: String,
    lines: Vec<String>,
    stats: Vec<Stat>,
}

fn stat(label: &str, value: String) -> Stat {
    Stat { label: label.into(), value }
}
/// The phone says "lb", never "lbs".
fn unit_of(u: WeightUnit) -> &'static str {
    match u {
        WeightUnit::Kg => "kg",
        WeightUnit::Lb => "lb",
    }
}
fn weight(kg: f64, u: WeightUnit) -> String {
    format!("{} {}", num_to_string(to_display_weight(kg, u)), unit_of(u))
}
/// Same rounding and shape as the history screen: "1,875 lb", "15.5k lb".
fn volume(kg: f64, u: WeightUnit) -> String {
    let shown = frog_domain::jsmath::round(if u == WeightUnit::Lb { kg_to_lb(kg) } else { kg });
    if shown >= 10_000.0 {
        format!("{:.1}k {}", shown / 1000.0, unit_of(u))
    } else {
        // `Kg` here only means "no conversion": `shown` is already in the person's unit
        format!("{} {}", format_volume_number(shown, WeightUnit::Kg), unit_of(u))
    }
}

pub fn session(src: &dyn ViewSource, session_id: &str, sm: &PostSaveSummary) -> Card {
    let u = weight_unit_enum(&units(src));
    let lines = sm
        .prs
        .iter()
        .map(|p| {
            let label = if p.hit.kind == "e1rm" { "Best estimated max" } else { p.hit.label.as_str() };
            let value = p.hit.value_kg.map(|kg| format!(" {}", weight(kg, u))).or_else(|| p.hit.reps.map(|r| format!(" {}", num_to_string(r)))).unwrap_or_default();
            format!("{}: {label}{value}", p.exercise_name)
        })
        .collect();
    Card {
        kind: "session",
        title: src.session(session_id).and_then(|x| x.title.clone()).unwrap_or_else(|| "Workout".into()),
        lines,
        stats: vec![stat("Sets", sm.set_count.to_string()), stat("Volume", volume(sm.volume_kg, u)), stat("Minutes", (sm.duration_ms / 60_000).to_string())],
    }
}

/// The five lifts with the newest records, each with its best: heaviest weight, else reps, else time.
pub fn records(src: &dyn ViewSource, r: &RecordsView) -> Card {
    let u = weight_unit_enum(&units(src));
    let mut seen: Vec<&str> = vec![];
    let mut lines = vec![];
    for e in &r.recent {
        if lines.len() == 5 {
            break;
        }
        if seen.contains(&e.exercise_id.as_str()) {
            continue;
        }
        seen.push(&e.exercise_id);
        let best = |kind: &str| r.records.iter().find(|x| x.exercise_id == e.exercise_id && x.kind == kind);
        let value = best("weight")
            .and_then(|x| x.value_kg)
            .map(|kg| weight(kg, u))
            .or_else(|| best("reps").and_then(|x| x.reps).map(|n| format!("{} reps", num_to_string(n))))
            .or_else(|| best("time").and_then(|x| x.value_kg).map(frog_domain::share_data::format::format_set_mmss));
        lines.push(match value {
            Some(v) => format!("{} · {v}", e.exercise_name),
            None => e.exercise_name.clone(),
        });
    }
    Card { kind: "records", title: "Records".into(), lines, stats: vec![stat("Records", r.total.to_string())] }
}

type Field = fn(&Measurement) -> Option<f64>;
enum Kind {
    Weight,
    Percent,
    Length,
}
const FIELDS: [(&str, Kind, Field); 16] = [
    ("Body weight", Kind::Weight, |m| m.bodyweight_kg),
    ("Body fat", Kind::Percent, |m| m.bodyfat_pct),
    ("Neck", Kind::Length, |m| m.neck_cm),
    ("Shoulders", Kind::Length, |m| m.shoulders_cm),
    ("Chest", Kind::Length, |m| m.chest_cm),
    ("Waist", Kind::Length, |m| m.waist_cm),
    ("Abdomen", Kind::Length, |m| m.abdomen_cm),
    ("Hips", Kind::Length, |m| m.hips_cm),
    ("Bicep (L)", Kind::Length, |m| m.bicep_l_cm),
    ("Bicep (R)", Kind::Length, |m| m.bicep_r_cm),
    ("Forearm (L)", Kind::Length, |m| m.forearm_l_cm),
    ("Forearm (R)", Kind::Length, |m| m.forearm_r_cm),
    ("Thigh (L)", Kind::Length, |m| m.thigh_l_cm),
    ("Thigh (R)", Kind::Length, |m| m.thigh_r_cm),
    ("Calf (L)", Kind::Length, |m| m.calf_l_cm),
    ("Calf (R)", Kind::Length, |m| m.calf_r_cm),
];

fn day(measured_on: &str) -> String {
    const MONTHS: [&str; 12] = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    let mut it = measured_on.split('-').skip(1);
    match (it.next().and_then(|m| m.parse::<usize>().ok()), it.next().and_then(|d| d.parse::<u32>().ok())) {
        (Some(m @ 1..=12), Some(d)) => format!("{} {d}", MONTHS[m - 1]),
        _ => measured_on.into(),
    }
}

/// The newest value of every filled field, each with its own date, rounded like the Measures screen.
pub fn measures(src: &dyn ViewSource) -> Card {
    let un = units(src);
    let u = weight_unit_enum(&un);
    let r1 = |x: f64| frog_domain::jsmath::round(x * 10.0) / 10.0;
    let mut rows: Vec<&Measurement> = src.measurements().iter().collect();
    rows.sort_by(|a, b| b.measured_on.cmp(&a.measured_on).then(a.id.cmp(&b.id)));
    let (mut lines, mut stats) = (vec![], vec![]);
    for (label, kind, field) in FIELDS {
        let Some((raw, on)) = rows.iter().find_map(|m| field(m).map(|v| (v, &m.measured_on))) else { continue };
        let value = match kind {
            Kind::Weight => {
                let shown = if u == WeightUnit::Lb { kg_to_lb(raw) } else { raw };
                format!("{} {}", num_to_string(r1(shown)), unit_of(u))
            }
            Kind::Percent => format!("{}%", num_to_string(r1(raw))),
            Kind::Length => {
                let shown = if un.measurement == "in" { raw / frog_domain::domain::units::CM_PER_IN } else { raw };
                format!("{} {}", num_to_string(r1(shown)), if un.measurement == "in" { "in" } else { "cm" })
            }
        };
        lines.push(format!("{label} {value} · {}", day(on)));
        stats.push(stat(label, value));
    }
    Card { kind: "measures", title: "Measures".into(), lines, stats }
}
