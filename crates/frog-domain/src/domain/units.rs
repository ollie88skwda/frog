//! Port of domain/units.ts (kg/lb, km/mi, cm/in conversion + display).
//! `formatVolume*` uses `Intl.NumberFormat()`; ported with en-US comma grouping, max 3 fraction digits.
use crate::jsmath;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum WeightUnit {
    Kg,
    Lb,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DistanceUnit {
    Km,
    Mi,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LengthUnit {
    Cm,
    In,
}

pub const KG_PER_LB: f64 = 0.45359237;
pub const M_PER_MI: f64 = 1609.344;
pub const CM_PER_IN: f64 = 2.54;

/// JS `Math.round` including its -0 result for inputs in [-0.5, 0).
fn js_round(x: f64) -> f64 {
    let r = jsmath::round(x);
    if r == 0.0 && x.is_sign_negative() {
        -0.0
    } else {
        r
    }
}

pub fn lb_to_kg(lb: f64) -> f64 {
    lb * KG_PER_LB
}
pub fn kg_to_lb(kg: f64) -> f64 {
    kg / KG_PER_LB
}

fn round05(n: f64) -> f64 {
    js_round(n * 2.0) / 2.0
}

pub fn to_display_weight(kg: f64, unit: WeightUnit) -> f64 {
    round05(match unit {
        WeightUnit::Kg => kg,
        WeightUnit::Lb => kg_to_lb(kg),
    })
}

/// Pounds are plural ("lbs"); stored/typed value stays "lb".
pub fn unit_label(unit: WeightUnit) -> &'static str {
    match unit {
        WeightUnit::Lb => "lbs",
        WeightUnit::Kg => "kg",
    }
}

pub fn format_weight(kg: f64, unit: WeightUnit) -> String {
    format!("{} {}", jsmath::num_to_string(to_display_weight(kg, unit)), unit_label(unit))
}

/// `Intl.NumberFormat("en-US").format(v)` (max 3 fraction digits, comma grouping, "-0" kept).
fn intl_en_us(v: f64) -> String {
    if v.is_nan() {
        return "NaN".into();
    }
    let neg = v.is_sign_negative();
    let sign = if neg { "-" } else { "" };
    if v.is_infinite() {
        return format!("{sign}∞");
    }
    let s = format!("{:.3}", v.abs());
    let (int, frac) = s.split_once('.').unwrap_or((s.as_str(), ""));
    let frac = frac.trim_end_matches('0');
    let mut grouped = String::new();
    let n = int.len();
    for (i, ch) in int.chars().enumerate() {
        if i > 0 && (n - i) % 3 == 0 {
            grouped.push(',');
        }
        grouped.push(ch);
    }
    if frac.is_empty() {
        format!("{sign}{grouped}")
    } else {
        format!("{sign}{grouped}.{frac}")
    }
}

pub fn format_volume_number(kg: f64, unit: WeightUnit) -> String {
    intl_en_us(to_display_weight(kg, unit))
}

pub fn format_volume(kg: f64, unit: WeightUnit) -> String {
    format!("{} {}", format_volume_number(kg, unit), unit_label(unit))
}

pub fn mi_to_m(mi: f64) -> f64 {
    mi * M_PER_MI
}
pub fn km_to_m(km: f64) -> f64 {
    km * 1000.0
}

pub fn to_display_distance(m: f64, unit: DistanceUnit) -> f64 {
    let v = match unit {
        DistanceUnit::Km => m / 1000.0,
        DistanceUnit::Mi => m / M_PER_MI,
    };
    js_round(v * 100.0) / 100.0
}
pub fn format_distance(m: f64, unit: DistanceUnit) -> String {
    let u = match unit {
        DistanceUnit::Km => "km",
        DistanceUnit::Mi => "mi",
    };
    format!("{} {}", jsmath::num_to_string(to_display_distance(m, unit)), u)
}

pub fn in_to_cm(inch: f64) -> f64 {
    inch * CM_PER_IN
}

pub fn to_display_length(cm: f64, unit: LengthUnit) -> f64 {
    let v = match unit {
        LengthUnit::Cm => cm,
        LengthUnit::In => cm / CM_PER_IN,
    };
    js_round(v * 10.0) / 10.0
}
pub fn format_length(cm: f64, unit: LengthUnit) -> String {
    let u = match unit {
        LengthUnit::Cm => "cm",
        LengthUnit::In => "in",
    };
    format!("{} {}", jsmath::num_to_string(to_display_length(cm, unit)), u)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn ported_ts_cases() {
        assert!((lb_to_kg(100.0) - 45.359237).abs() < 1e-5);
        assert!((kg_to_lb(lb_to_kg(225.0)) - 225.0).abs() < 1e-6);
        assert_eq!(to_display_weight(45.359237, WeightUnit::Lb), 100.0);
        assert_eq!(format_weight(82.55, WeightUnit::Kg), "82.5 kg");
    }
    #[test]
    fn volume_grouping() {
        assert_eq!(format_volume(12345.6, WeightUnit::Kg), "12,345.5 kg");
        assert_eq!(format_volume_number(1_234_567.0, WeightUnit::Kg), "1,234,567");
        assert_eq!(format_volume_number(-0.1, WeightUnit::Kg), "-0");
        assert_eq!(format_volume_number(999.0, WeightUnit::Kg), "999");
    }
}
