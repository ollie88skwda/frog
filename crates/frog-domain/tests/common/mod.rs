#![allow(dead_code)]
//! Parity helpers. Fixtures: parity/fixtures/<module>.json = { "<fn>": [ { "input": <json>, "output": <json> } ] }
//! produced by `bun parity/run.ts`. Compare Rust output (serialized with serde_json) to expected output:
//! exact for ints/strings/bools, 1e-9 (abs or rel) for floats, absent key == null.
use serde_json::Value;
use std::path::PathBuf;

pub fn load(module: &str) -> Value {
    let p = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("parity/fixtures").join(format!("{module}.json"));
    let s = std::fs::read_to_string(&p).unwrap_or_else(|e| panic!("missing fixture {}: {e} (run `bun parity/run.ts`)", p.display()));
    serde_json::from_str(&s).expect("fixture json")
}

/// Cases for one function: Vec<(input, expected)>.
pub fn cases(fix: &Value, func: &str) -> Vec<(Value, Value)> {
    fix.get(func)
        .unwrap_or_else(|| panic!("fixture has no function {func}"))
        .as_array()
        .expect("array")
        .iter()
        .map(|c| (c["input"].clone(), c["output"].clone()))
        .collect()
}

pub fn close(a: &Value, b: &Value, path: &str) -> Result<(), String> {
    match (a, b) {
        (Value::Null, Value::Null) => Ok(()),
        (Value::Number(x), Value::Number(y)) => {
            let (x, y) = (x.as_f64().unwrap(), y.as_f64().unwrap());
            let d = (x - y).abs();
            if d <= 1e-9 || d <= 1e-9 * x.abs().max(y.abs()) { Ok(()) } else { Err(format!("{path}: {x} != {y}")) }
        }
        (Value::Array(x), Value::Array(y)) => {
            if x.len() != y.len() { return Err(format!("{path}: len {} != {}", x.len(), y.len())); }
            for (i, (p, q)) in x.iter().zip(y).enumerate() { close(p, q, &format!("{path}[{i}]"))?; }
            Ok(())
        }
        (Value::Object(x), Value::Object(y)) => {
            let mut keys: Vec<&String> = x.keys().chain(y.keys()).collect();
            keys.sort(); keys.dedup();
            for k in keys {
                close(x.get(k).unwrap_or(&Value::Null), y.get(k).unwrap_or(&Value::Null), &format!("{path}.{k}"))?;
            }
            Ok(())
        }
        _ if a == b => Ok(()),
        _ => Err(format!("{path}: {a} != {b}")),
    }
}

/// Run `f` over every fixture case of `func`; `f` takes the input JSON and returns the output JSON
/// (deserialize input into typed args, call the Rust fn, serialize result). Panics listing the first 5 mismatches. Returns case count.
pub fn check(fix: &Value, func: &str, f: impl Fn(&Value) -> Value) -> usize {
    let cs = cases(fix, func);
    let mut bad = vec![];
    for (i, (inp, exp)) in cs.iter().enumerate() {
        let got = f(inp);
        if let Err(e) = close(&got, exp, "$") {
            bad.push(format!("case {i} input={inp}: {e}"));
        }
    }
    assert!(bad.is_empty(), "{func}: {}/{} mismatches\n{}", bad.len(), cs.len(), bad.iter().take(5).cloned().collect::<Vec<_>>().join("\n"));
    assert!(!cs.is_empty(), "{func}: no cases");
    println!("parity {func}: {} cases ok", cs.len());
    cs.len()
}
