mod common;
use frog_domain::findings::stats::*;
use serde_json::Value;
fn ser<T: serde::Serialize>(t: T) -> Value { serde_json::to_value(t).unwrap() }
fn v(x: &Value) -> Vec<f64> { serde_json::from_value(x.clone()).unwrap() }

#[test]
fn parity() {
    let fx = common::load("stats");
    common::check(&fx, "mean", |i| ser(mean(&v(i))));
    common::check(&fx, "cohensD", |i| ser(cohens_d(&v(&i[0]), &v(&i[1]))));
    common::check(&fx, "permutationP", |i| {
        let iters = i[2].as_u64().map(|x| x as usize).unwrap_or(DEFAULT_PERMUTATION_ITERS);
        let seed = i[3].as_u64().map(|x| x as u32).unwrap_or(DEFAULT_PERMUTATION_SEED);
        ser(permutation_p(&v(&i[0]), &v(&i[1]), iters, seed))
    });
    common::check(&fx, "detrend", |i| {
        let p: Vec<DetrendInput> = serde_json::from_value(i.clone()).unwrap();
        ser(detrend(&p))
    });
    common::check(&fx, "bhAdjust", |i| ser(bh_adjust(&v(i))));
}
