//! Port of domain/anatomy.ts. Data tables are generated from the TS source
//! (/tmp/core-scripts/emit-anatomy.ts) and verified via a dump fixture (parity/gen/anatomy.ts).
use serde::{Deserialize, Serialize};
use std::cmp::Ordering;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct Muscle {
    pub key: &'static str,
    pub label: &'static str,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MuscleRegion {
    Chest,
    Back,
    Legs,
    Shoulders,
    Arms,
    Core,
}

pub fn muscle_region_label(r: MuscleRegion) -> &'static str {
    match r {
        MuscleRegion::Chest => "Chest",
        MuscleRegion::Back => "Back",
        MuscleRegion::Legs => "Legs",
        MuscleRegion::Shoulders => "Shoulders",
        MuscleRegion::Arms => "Arms",
        MuscleRegion::Core => "Core",
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JointAction {
    pub key: &'static str,
    pub label: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub note: Option<&'static str>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum Tier {
    S,
    A,
    B,
    C,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActionRating {
    pub muscle: &'static str,
    pub joint_action: &'static str,
    pub tier: Tier,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub note: Option<&'static str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub citations: Option<&'static [&'static str]>,
}

pub const MUSCLES: &[Muscle] = &[
    Muscle { key: "quads", label: "Quads" },
    Muscle { key: "hamstrings", label: "Hamstrings" },
    Muscle { key: "glutes", label: "Glutes" },
    Muscle { key: "adductors", label: "Adductors" },
    Muscle { key: "glute-med", label: "Glute med" },
    Muscle { key: "calves", label: "Calves" },
    Muscle { key: "hip-flexors", label: "Hip flexors" },
    Muscle { key: "pecs", label: "Pecs" },
    Muscle { key: "upper-pecs", label: "Upper pecs" },
    Muscle { key: "front-delts", label: "Front delts" },
    Muscle { key: "side-delts", label: "Side delts" },
    Muscle { key: "rear-delts", label: "Rear delts" },
    Muscle { key: "lats", label: "Lats" },
    Muscle { key: "teres-major", label: "Teres major" },
    Muscle { key: "mid-traps-rhomboids", label: "Mid traps / rhomboids" },
    Muscle { key: "upper-traps", label: "Upper traps" },
    Muscle { key: "rotator-cuff", label: "Rotator cuff" },
    Muscle { key: "biceps", label: "Biceps" },
    Muscle { key: "brachialis-brachioradialis", label: "Brachialis / brachioradialis" },
    Muscle { key: "triceps", label: "Triceps" },
    Muscle { key: "forearms", label: "Forearms" },
    Muscle { key: "erectors", label: "Erectors" },
    Muscle { key: "abs", label: "Abs" },
];

pub const MUSCLE_REGIONS: [MuscleRegion; 6] = [MuscleRegion::Chest, MuscleRegion::Back, MuscleRegion::Legs, MuscleRegion::Shoulders, MuscleRegion::Arms, MuscleRegion::Core];

/// TS `MUSCLE_REGION` (insertion order preserved).
pub const MUSCLE_REGION: &[(&str, MuscleRegion)] = &[
    ("quads", MuscleRegion::Legs),
    ("hamstrings", MuscleRegion::Legs),
    ("glutes", MuscleRegion::Legs),
    ("adductors", MuscleRegion::Legs),
    ("glute-med", MuscleRegion::Legs),
    ("calves", MuscleRegion::Legs),
    ("hip-flexors", MuscleRegion::Legs),
    ("pecs", MuscleRegion::Chest),
    ("upper-pecs", MuscleRegion::Chest),
    ("front-delts", MuscleRegion::Shoulders),
    ("side-delts", MuscleRegion::Shoulders),
    ("rear-delts", MuscleRegion::Shoulders),
    ("rotator-cuff", MuscleRegion::Shoulders),
    ("lats", MuscleRegion::Back),
    ("teres-major", MuscleRegion::Back),
    ("mid-traps-rhomboids", MuscleRegion::Back),
    ("upper-traps", MuscleRegion::Back),
    ("erectors", MuscleRegion::Back),
    ("biceps", MuscleRegion::Arms),
    ("brachialis-brachioradialis", MuscleRegion::Arms),
    ("triceps", MuscleRegion::Arms),
    ("forearms", MuscleRegion::Arms),
    ("abs", MuscleRegion::Core),
];

pub const JOINT_ACTIONS: &[JointAction] = &[
    JointAction { key: "knee-extension", label: "Knee extension", note: None },
    JointAction { key: "knee-flexion", label: "Knee flexion", note: Some("Seated (hip flexed) trains hamstrings at longer length than lying.") },
    JointAction { key: "hip-extension", label: "Hip extension", note: None },
    JointAction { key: "hip-flexion", label: "Hip flexion", note: None },
    JointAction { key: "hip-adduction", label: "Hip adduction", note: None },
    JointAction { key: "hip-abduction", label: "Hip abduction", note: None },
    JointAction { key: "ankle-plantarflexion", label: "Ankle plantar flexion", note: Some("Straight knee biases gastrocnemius; bent knee biases soleus.") },
    JointAction { key: "shoulder-horizontal-adduction", label: "Horizontal adduction", note: None },
    JointAction { key: "shoulder-horizontal-abduction", label: "Horizontal abduction", note: None },
    JointAction { key: "shoulder-flexion", label: "Shoulder flexion", note: None },
    JointAction { key: "shoulder-extension", label: "Shoulder extension", note: None },
    JointAction { key: "shoulder-abduction", label: "Shoulder abduction", note: None },
    JointAction { key: "shoulder-adduction", label: "Shoulder adduction", note: None },
    JointAction { key: "elbow-flexion", label: "Elbow flexion", note: Some("Supinated grip biases biceps; pronated/neutral biases brachialis + brachioradialis. Biceps works hardest ~20–90°; past 90° brachialis takes over.") },
    JointAction { key: "elbow-extension", label: "Elbow extension", note: Some("Overhead (shoulder flexed) lengthens and biases the long head.") },
    JointAction { key: "external-rotation", label: "External rotation", note: None },
    JointAction { key: "scapular-retraction", label: "Scapular retraction", note: None },
    JointAction { key: "scapular-elevation", label: "Scapular elevation", note: None },
    JointAction { key: "spinal-extension", label: "Spinal extension", note: None },
    JointAction { key: "spinal-flexion", label: "Spinal flexion", note: None },
    JointAction { key: "wrist-flexion-extension", label: "Wrist flexion/extension", note: None },
];

pub const ACTION_RATINGS: &[ActionRating] = &[
    ActionRating { muscle: "quads", joint_action: "knee-extension", tier: Tier::S, note: Some("Sole primary action of all four heads. Long muscle length (deep knee flexion / lengthened-partial leg extension, ~100–65°) drives more growth, especially distal vasti, vs shortened range."), citations: Some(&["doi:10.1080/17461391.2021.1927199", "PMID:31230110"]) },
    ActionRating { muscle: "quads", joint_action: "hip-flexion", tier: Tier::C, note: Some("Only the biarticular rectus femoris contributes; the three vasti do not cross the hip. RF is trained best when the hip is extended (lengthened), e.g. RF works harder in leg extension than in squats. Judgment call — indirect evidence."), citations: None },
    ActionRating { muscle: "hamstrings", joint_action: "knee-flexion", tier: Tier::S, note: Some("Primary action. Seated leg curl (hip flexed = hamstrings lengthened) produces markedly greater growth of semitendinosus, semimembranosus and biceps femoris long head than lying leg curl; short head grows similarly either way."), citations: Some(&["PMID:33009197"]) },
    ActionRating { muscle: "hamstrings", joint_action: "hip-extension", tier: Tier::S, note: Some("The three biarticular heads (BFlh, ST, SM) are powerful hip extensors; trained via RDL / stiff-leg deadlift / good-morning at long length. Biases the proximal hamstrings, complementing knee-flexion work. Well-established functional anatomy."), citations: None },
    ActionRating { muscle: "glutes", joint_action: "hip-extension", tier: Tier::S, note: Some("Gluteus maximus is the prime hip extensor. Deep squat depth (to ~140° knee flexion) yields significantly greater glute max volume than half squats; peak activity biased toward the flexed-hip (bottom) position."), citations: Some(&["PMID:31230110"]) },
    ActionRating { muscle: "glutes", joint_action: "hip-abduction", tier: Tier::B, note: Some("Upper/superior gluteus maximus fibers contribute to hip abduction, but it is a secondary role behind extension. Judgment call — limited direct evidence for glute max specifically vs glute med."), citations: None },
    ActionRating { muscle: "glutes", joint_action: "external-rotation", tier: Tier::C, note: Some("Gluteus maximus externally rotates the femur, but loading it in isolation for hypertrophy is impractical and unproven. Judgment call — limited direct evidence."), citations: None },
    ActionRating { muscle: "adductors", joint_action: "hip-adduction", tier: Tier::S, note: Some("Primary action of the adductor group (longus, brevis, gracilis, pectineus, and adductor portion of magnus). Trained via machine adduction, Copenhagen, sumo/wide stance work."), citations: None },
    ActionRating { muscle: "adductors", joint_action: "hip-extension", tier: Tier::A, note: Some("Adductor magnus (posterior/'hamstring' portion) is a major hip extensor — the biggest hip extensor torque contributor in the deep squat. Deep squats grow adductors significantly more than half squats; RDLs/hip thrusts also load it."), citations: Some(&["PMID:31230110"]) },
    ActionRating { muscle: "adductors", joint_action: "hip-flexion", tier: Tier::C, note: Some("Anterior adductors (longus, pectineus) assist hip flexion from an extended position but the moment reverses with hip angle. Minor stimulus. Judgment call — limited direct evidence."), citations: None },
    ActionRating { muscle: "adductors", joint_action: "knee-flexion", tier: Tier::C, note: Some("Only gracilis crosses the knee and weakly assists flexion; not a meaningful hypertrophy driver for the group. Judgment call — limited direct evidence."), citations: None },
    ActionRating { muscle: "glute-med", joint_action: "hip-abduction", tier: Tier::S, note: Some("Prime mover of hip abduction. Side-lying hip abduction elicits the highest gluteus medius EMG (~81% MVIC), above single-leg squat and single-leg deadlift."), citations: Some(&["PMID:19574661"]) },
    ActionRating { muscle: "glute-med", joint_action: "hip-extension", tier: Tier::C, note: Some("Posterior fibers assist hip extension, but this is minor relative to abduction. Judgment call — limited direct evidence."), citations: None },
    ActionRating { muscle: "glute-med", joint_action: "external-rotation", tier: Tier::C, note: Some("Posterior fibers externally rotate and anterior fibers internally rotate the hip; rotation is a stabilizing role, not a primary hypertrophy driver. Judgment call — limited direct evidence."), citations: None },
    ActionRating { muscle: "calves", joint_action: "ankle-plantarflexion", tier: Tier::S, note: Some("Primary action of gastrocnemius + soleus. Knee angle partitions the two: standing/knee-extended (gastroc lengthened) grows gastrocnemius far more (LG +12.4%, MG +9.2% vs ~1% seated); seated/knee-flexed shifts work to soleus."), citations: Some(&["PMID:38156065"]) },
    ActionRating { muscle: "calves", joint_action: "knee-flexion", tier: Tier::C, note: Some("Gastrocnemius weakly assists knee flexion but is not meaningfully trained by it; its knee crossing matters instead because knee EXTENSION lengthens it for plantarflexion work. Judgment call."), citations: Some(&["PMID:38156065"]) },
    ActionRating { muscle: "hip-flexors", joint_action: "hip-flexion", tier: Tier::S, note: Some("Iliopsoas is the prime hip flexor and dominates above ~90° of flexion (e.g. hanging leg raise top range, seated leg raises); rectus femoris and TFL/sartorius assist. Primary action."), citations: None },
    ActionRating { muscle: "hip-flexors", joint_action: "knee-extension", tier: Tier::C, note: Some("Rectus femoris (a hip flexor) also extends the knee, so leg extensions give it some stimulus, but iliopsoas — the largest hip flexor — is unaffected. Judgment call."), citations: None },
    ActionRating { muscle: "hip-flexors", joint_action: "spinal-flexion", tier: Tier::C, note: Some("Psoas major attaches to the lumbar spine and contributes to lumbar posture/stability; it is not a true trunk flexor and can drive anterior pelvic tilt. Judgment call — limited direct evidence."), citations: None },
    ActionRating { muscle: "pecs", joint_action: "shoulder-horizontal-adduction", tier: Tier::S, note: Some("Primary action of the sternocostal (main) pec — flat press and flye. Flat/low bench angle biases the sternal head over clavicular."), citations: Some(&["PMID:33049982"]) },
    ActionRating { muscle: "pecs", joint_action: "shoulder-flexion", tier: Tier::A, note: Some("Pressing/raising the arm forward strongly recruits pec major; the pressing pattern combines flexion with horizontal adduction. Anterior deltoid shares this action."), citations: Some(&["PMID:33049982"]) },
    ActionRating { muscle: "pecs", joint_action: "shoulder-adduction", tier: Tier::B, note: Some("Lower/sternal fibers drive shoulder adduction and extension (dips, decline, high-to-low cable crossover), biasing the lower pec. Judgment call — moderate evidence."), citations: None },
    ActionRating { muscle: "upper-pecs", joint_action: "shoulder-flexion", tier: Tier::S, note: Some("Clavicular head's best driver: incline pressing at ~30–45° maximizes clavicular EMG (peaks near 43°); low-to-high cable/flye also biases it. Higher inclines shift work to anterior deltoid."), citations: Some(&["PMID:33049982"]) },
    ActionRating { muscle: "upper-pecs", joint_action: "shoulder-horizontal-adduction", tier: Tier::A, note: Some("Clavicular head assists horizontal adduction; incline flye at a moderate angle biases it more than flat flye."), citations: Some(&["PMID:33049982"]) },
    ActionRating { muscle: "upper-pecs", joint_action: "shoulder-abduction", tier: Tier::C, note: Some("Clavicular fibers assist early shoulder abduction/elevation but this is a minor role. Judgment call — limited direct evidence."), citations: None },
    ActionRating { muscle: "front-delts", joint_action: "shoulder-flexion", tier: Tier::S, note: Some("Anterior deltoid is a prime shoulder flexor — front raise and all overhead/incline pressing. Anterior delt EMG rises with bench incline angle."), citations: Some(&["PMID:33049982"]) },
    ActionRating { muscle: "front-delts", joint_action: "shoulder-horizontal-adduction", tier: Tier::A, note: Some("Anterior delt strongly assists bringing the arm across the body (flat/incline press and flye)."), citations: Some(&["PMID:33049982"]) },
    ActionRating { muscle: "front-delts", joint_action: "shoulder-abduction", tier: Tier::B, note: Some("Anterior fibers contribute to abduction, especially in the scapular plane and with some internal rotation. Secondary to lateral delt. Judgment call — moderate evidence."), citations: None },
    ActionRating { muscle: "side-delts", joint_action: "shoulder-abduction", tier: Tier::S, note: Some("Middle deltoid is the prime mover of shoulder abduction (lateral raise); a slightly internally-rotated/high-elbow path maximizes its EMG. Cable/lengthened-bottom variants add stretch tension."), citations: None },
    ActionRating { muscle: "side-delts", joint_action: "shoulder-flexion", tier: Tier::C, note: Some("Middle delt is recruited somewhat during pressing/front raises but abduction is its defining action. Judgment call."), citations: None },
    ActionRating { muscle: "rear-delts", joint_action: "shoulder-horizontal-abduction", tier: Tier::S, note: Some("Posterior deltoid's primary action — reverse flye / rear-delt row with the elbow high. A neutral (thumbs-up) grip biases the rear delt over a pronated grip. Judgment-supported by EMG hand-position work."), citations: None },
    ActionRating { muscle: "rear-delts", joint_action: "shoulder-extension", tier: Tier::A, note: Some("Posterior delt strongly assists pulling the arm backward (rows, straight-arm extensions), overlapping with lat/teres work."), citations: None },
    ActionRating { muscle: "rear-delts", joint_action: "shoulder-abduction", tier: Tier::C, note: Some("Contributes to abduction when the arm is behind the scapular plane, but a minor role. Judgment call — limited direct evidence."), citations: None },
    ActionRating { muscle: "rear-delts", joint_action: "external-rotation", tier: Tier::C, note: Some("Posterior fibers assist external rotation, but the rotator cuff drives that action; minor stimulus. Judgment call — limited direct evidence."), citations: None },
    ActionRating { muscle: "lats", joint_action: "shoulder-adduction", tier: Tier::S, note: Some("Pulldown pattern (adducting the raised arm). Wide pronated grip pulled in front of the head gives the highest lat EMG; overhead start puts the lat at long length. Prime action."), citations: Some(&["doi:10.3390/jfmk10030345"]) },
    ActionRating { muscle: "lats", joint_action: "shoulder-extension", tier: Tier::S, note: Some("Latissimus is a powerful shoulder extensor — rows and straight-arm pulldowns/pullovers. Pullover loads it at a long, overhead-stretched length. Peak lat EMG occurs in maximal isometric shoulder extension."), citations: None },
    ActionRating { muscle: "lats", joint_action: "shoulder-horizontal-abduction", tier: Tier::B, note: Some("Contributes during rowing when the elbow travels out and back, but adduction/extension are its main hypertrophy drivers. Judgment call — moderate evidence."), citations: None },
    ActionRating { muscle: "teres-major", joint_action: "shoulder-adduction", tier: Tier::A, note: Some("'Lat's little helper' — mirrors latissimus in adduction, extension and internal rotation; heavily recruited in pulldowns and rows. Judgment call — well-established anatomy, limited isolation data."), citations: None },
    ActionRating { muscle: "teres-major", joint_action: "shoulder-extension", tier: Tier::A, note: Some("Powerful shoulder extensor alongside the lat (rows, straight-arm pulldowns). Judgment call — well-established anatomy."), citations: None },
    ActionRating { muscle: "teres-major", joint_action: "shoulder-horizontal-abduction", tier: Tier::C, note: Some("Assists during wide rowing, minor. Judgment call — limited direct evidence."), citations: None },
    ActionRating { muscle: "mid-traps-rhomboids", joint_action: "scapular-retraction", tier: Tier::S, note: Some("Middle trapezius and rhomboids are the prime scapular retractors — rows and reverse flyes performed with a deliberate squeeze; rhomboids also downwardly rotate the scapula. Primary action."), citations: None },
    ActionRating { muscle: "mid-traps-rhomboids", joint_action: "shoulder-horizontal-abduction", tier: Tier::A, note: Some("Rear-delt-style horizontal abduction is coupled with scapular retraction, so these muscles are strongly co-recruited when the movement finishes with a retraction."), citations: None },
    ActionRating { muscle: "mid-traps-rhomboids", joint_action: "scapular-elevation", tier: Tier::C, note: Some("Rhomboids assist scapular elevation, but upper traps dominate that action. Judgment call — limited direct evidence."), citations: None },
    ActionRating { muscle: "upper-traps", joint_action: "scapular-elevation", tier: Tier::S, note: Some("Upper trapezius is the prime scapular elevator (shrugs) and, with lower traps, drives upward rotation. Primary action."), citations: None },
    ActionRating { muscle: "upper-traps", joint_action: "scapular-retraction", tier: Tier::C, note: Some("Assists retraction but the middle traps/rhomboids lead it. Judgment call — limited direct evidence."), citations: None },
    ActionRating { muscle: "upper-traps", joint_action: "shoulder-abduction", tier: Tier::C, note: Some("Contributes to scapular upward rotation that permits arm abduction overhead (force-couple), rather than moving the humerus directly. Judgment call."), citations: None },
    ActionRating { muscle: "rotator-cuff", joint_action: "external-rotation", tier: Tier::S, note: Some("Infraspinatus and teres minor are the prime external rotators; side-lying ER at 0° abduction gives the highest infraspinatus (~62% MVIC) and teres minor (~67%) activation, with a towel-roll under the arm adding ~20–25%."), citations: Some(&["doi:10.2519/jospt.2004.34.7.385"]) },
    ActionRating { muscle: "rotator-cuff", joint_action: "shoulder-abduction", tier: Tier::B, note: Some("Supraspinatus initiates the first ~30° of abduction and stabilizes the humeral head throughout; subscapularis/infraspinatus provide compression. Secondary to isolated ER work. Judgment call."), citations: None },
    ActionRating { muscle: "rotator-cuff", joint_action: "shoulder-flexion", tier: Tier::C, note: Some("Supraspinatus assists elevation and the cuff stabilizes during flexion, but this is a stabilizing role, not a growth driver. Judgment call — limited direct evidence."), citations: None },
    ActionRating { muscle: "biceps", joint_action: "elbow-flexion", tier: Tier::S, note: Some("Primary action. Biceps bias is greatest with a SUPINATED grip and in the 20–90° range; beyond ~90° and with pronated/neutral grips the load shifts to brachialis/brachioradialis. Supinated grip shows lower brachioradialis co-excitation than pronated/neutral."), citations: Some(&["doi:10.3390/sports11030064"]) },
    ActionRating { muscle: "biceps", joint_action: "shoulder-flexion", tier: Tier::B, note: Some("The long head crosses the shoulder, so training with the shoulder EXTENDED (incline/Bayesian cable curl) lengthens it and biases proximal biceps growth vs a flexed-shoulder preacher curl (which biases distal/brachialis)."), citations: Some(&["doi:10.1002/ejsc.12279"]) },
    ActionRating { muscle: "brachialis-brachioradialis", joint_action: "elbow-flexion", tier: Tier::S, note: Some("Primary action. Brachialis (the strongest pure elbow flexor, works in every grip) and brachioradialis are biased by a PRONATED or NEUTRAL grip and by flexion beyond ~90°; both show greater excitation than the biceps under pronated/neutral grips (hammer/reverse curls)."), citations: Some(&["doi:10.3390/sports11030064"]) },
    ActionRating { muscle: "triceps", joint_action: "elbow-extension", tier: Tier::S, note: Some("Primary action of all three heads. Overhead (shoulder-flexed) positioning lengthens the long head and produced ~20% triceps growth vs ~13.5% in a neutral position over 12 weeks."), citations: Some(&["PMID:35819335", "doi:10.1080/17461391.2022.2100279"]) },
    ActionRating { muscle: "triceps", joint_action: "shoulder-extension", tier: Tier::B, note: Some("The long head crosses the shoulder and extends/adducts it; overhead extensions place it at long length, whereas pushdowns (shoulder neutral) understimulate the long head. Complementary to elbow-extension work."), citations: Some(&["PMID:35819335"]) },
    ActionRating { muscle: "triceps", joint_action: "shoulder-adduction", tier: Tier::C, note: Some("Long head assists shoulder adduction/extension; a minor secondary contribution. Judgment call — limited direct evidence."), citations: None },
    ActionRating { muscle: "erectors", joint_action: "spinal-extension", tier: Tier::S, note: Some("Erector spinae are the prime spinal extensors — back extensions / hyperextensions and the dynamic component of good-mornings. Primary action."), citations: None },
    ActionRating { muscle: "erectors", joint_action: "hip-extension", tier: Tier::B, note: Some("During hip-hinge loading (deadlift, RDL) the erectors contract isometrically to resist spinal flexion, receiving heavy static stimulus even though the movement occurs at the hip. Judgment call — well-established."), citations: None },
    ActionRating { muscle: "abs", joint_action: "spinal-flexion", tier: Tier::S, note: Some("Rectus abdominis is the prime trunk flexor (crunches, cable crunch, hanging shoulder-driven curls); posterior pelvic tilt at the bottom increases the stretch. Primary action."), citations: None },
    ActionRating { muscle: "abs", joint_action: "hip-flexion", tier: Tier::C, note: Some("In leg/knee raises the rectus abdominis works largely as a stabilizer / posterior pelvic tilter while the iliopsoas flexes the hip; abs are trained best when the spine flexes, not the hip. Judgment call."), citations: None },
    ActionRating { muscle: "forearms", joint_action: "wrist-flexion-extension", tier: Tier::S, note: Some("Judgment call — direct wrist work isolates forearm flexors/extensors; limited direct hypertrophy evidence."), citations: None },
    ActionRating { muscle: "forearms", joint_action: "elbow-flexion", tier: Tier::B, note: Some("Brachioradialis loading with pronated/neutral grips; grip work from heavy pulls."), citations: None },
];

pub const MUSCLE_ALIASES: &[(&str, &[&str])] = &[
    ("pecs", &["chest"]),
    ("upper-pecs", &["upper chest"]),
    ("front-delts", &["front shoulders", "anterior deltoids", "front deltoids"]),
    ("side-delts", &["side shoulders", "lateral deltoids", "lateral delts", "side deltoids"]),
    ("rear-delts", &["rear shoulders", "posterior deltoids", "rear deltoids"]),
];


pub fn region_of(muscle_key: &str) -> Option<MuscleRegion> {
    MUSCLE_REGION.iter().find(|(k, _)| *k == muscle_key).map(|(_, r)| *r)
}

/// MUSCLES entries in one region, in MUSCLES order.
pub fn muscles_in_region(region: MuscleRegion) -> Vec<Muscle> {
    MUSCLES.iter().filter(|m| region_of(m.key) == Some(region)).copied().collect()
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MuscleRole {
    Primary,
    Secondary,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MuscleTarget {
    pub muscle: String,
    #[serde(default)]
    pub tier: Option<Tier>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub role: Option<MuscleRole>,
}

/// Role of the i-th target (absent role: index 0 primary, rest secondary). `None` if `i` is out of range
/// (TS would throw).
pub fn role_at(targets: &[MuscleTarget], i: usize) -> Option<MuscleRole> {
    let t = targets.get(i)?;
    Some(t.role.unwrap_or(if i == 0 { MuscleRole::Primary } else { MuscleRole::Secondary }))
}

fn muscles_with_role(targets: Option<&[MuscleTarget]>, want: MuscleRole) -> Vec<String> {
    let list = targets.unwrap_or(&[]);
    list.iter()
        .enumerate()
        .filter(|(i, _)| role_at(list, *i) == Some(want))
        .map(|(_, t)| t.muscle.clone())
        .collect()
}

pub fn primary_muscles(targets: Option<&[MuscleTarget]>) -> Vec<String> {
    muscles_with_role(targets, MuscleRole::Primary)
}

pub fn secondary_muscles(targets: Option<&[MuscleTarget]>) -> Vec<String> {
    muscles_with_role(targets, MuscleRole::Secondary)
}

pub fn joint_action_by_key(key: &str) -> Option<&'static JointAction> {
    JOINT_ACTIONS.iter().find(|a| a.key == key)
}

fn muscle_by_key(key: &str) -> Option<&'static Muscle> {
    MUSCLES.iter().find(|m| m.key == key)
}

pub fn muscle_label(key: &str) -> String {
    muscle_by_key(key).map_or_else(|| key.to_string(), |m| m.label.to_string())
}

pub fn muscle_aliases(key: &str) -> &'static [&'static str] {
    MUSCLE_ALIASES.iter().find(|(k, _)| *k == key).map(|(_, v)| *v).unwrap_or(&[])
}

/// `q` must already be lowercased (as in TS). JS `toLowerCase`: Rust `to_lowercase` is equivalent for these ASCII labels.
pub fn muscle_label_matches(muscle_key: &str, q: &str) -> bool {
    if muscle_label(muscle_key).to_lowercase().contains(q) {
        return true;
    }
    if let Some(r) = region_of(muscle_key) {
        if muscle_region_label(r).to_lowercase().contains(q) {
            return true;
        }
    }
    muscle_aliases(muscle_key).iter().any(|a| a.contains(q))
}

pub fn joint_action_label(key: &str) -> String {
    joint_action_by_key(key).map_or_else(|| key.to_string(), |a| a.label.to_string())
}

fn tier_order(t: Tier) -> i32 {
    match t {
        Tier::S => 0,
        Tier::A => 1,
        Tier::B => 2,
        Tier::C => 3,
    }
}

pub fn tier_rank(tier: Option<Tier>) -> i32 {
    tier.map_or(4, tier_order)
}

/// Ranked ratings for a muscle (S first; stable).
pub fn ratings_for_muscle(muscle: &str) -> Vec<ActionRating> {
    let mut v: Vec<ActionRating> = ACTION_RATINGS.iter().filter(|r| r.muscle == muscle).copied().collect();
    v.sort_by_key(|r| tier_order(r.tier));
    v
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExerciseJointActionRating {
    pub joint_action: String,
    pub tier: Option<Tier>,
    pub muscle: Option<String>,
}

pub fn ratings_for_exercise(joint_actions: Option<&[String]>, muscle_targets: Option<&[MuscleTarget]>) -> Vec<ExerciseJointActionRating> {
    let muscles: Vec<&str> = muscle_targets.unwrap_or(&[]).iter().map(|t| t.muscle.as_str()).collect();
    joint_actions
        .unwrap_or(&[])
        .iter()
        .map(|ja| {
            let mut matches: Vec<&ActionRating> = ACTION_RATINGS.iter().filter(|r| r.joint_action == ja && muscles.contains(&r.muscle)).collect();
            matches.sort_by_key(|r| tier_order(r.tier));
            let best = matches.first();
            ExerciseJointActionRating { joint_action: ja.clone(), tier: best.map(|r| r.tier), muscle: best.map(|r| r.muscle.to_string()) }
        })
        .collect()
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct MuscleGroup<T> {
    pub key: String,
    pub label: String,
    pub items: Vec<T>,
}

/// Group items by primary muscle (first target). Groups follow MUSCLES order; unknown/none -> "other" last.
/// `targets` extracts an item's muscleTargets. Stable sort within a group by tier.
pub fn group_by_primary_muscle<T>(items: Vec<T>, targets: impl Fn(&T) -> Option<&[MuscleTarget]>) -> Vec<MuscleGroup<T>> {
    let mut buckets: Vec<(String, Vec<T>)> = Vec::new();
    for item in items {
        let key = match targets(&item).and_then(|t| t.first()).map(|t| t.muscle.as_str()) {
            Some(p) if !p.is_empty() && muscle_by_key(p).is_some() => p.to_string(),
            _ => "other".to_string(),
        };
        match buckets.iter_mut().find(|(k, _)| *k == key) {
            Some((_, b)) => b.push(item),
            None => buckets.push((key, vec![item])),
        }
    }
    let tier_for = |item: &T, muscle: &str| -> i32 {
        tier_rank(targets(item).and_then(|t| t.iter().find(|t| t.muscle == muscle)).and_then(|t| t.tier))
    };
    let mut groups = Vec::new();
    for m in MUSCLES {
        if let Some(pos) = buckets.iter().position(|(k, _)| k == m.key) {
            let (_, mut bucket) = buckets.remove(pos);
            bucket.sort_by(|a, b| tier_for(a, m.key).cmp(&tier_for(b, m.key)));
            groups.push(MuscleGroup { key: m.key.to_string(), label: m.label.to_string(), items: bucket });
        }
    }
    if let Some(pos) = buckets.iter().position(|(k, _)| k == "other") {
        let (_, other) = buckets.remove(pos);
        groups.push(MuscleGroup { key: "other".into(), label: "Other".into(), items: other });
    }
    let _ = Ordering::Equal;
    groups
}

#[cfg(test)]
mod tests {
    use super::*;
    fn mt(m: &str, t: Option<Tier>, role: Option<MuscleRole>) -> MuscleTarget { MuscleTarget { muscle: m.into(), tier: t, role } }
    fn kebab(k: &str) -> bool {
        !k.is_empty() && k.split('-').all(|p| !p.is_empty() && p.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit()))
    }
    #[test]
    fn vocab_valid() {
        let mut seen = std::collections::HashSet::new();
        for m in MUSCLES { assert!(kebab(m.key) && seen.insert(m.key)); }
        let mut seen = std::collections::HashSet::new();
        for a in JOINT_ACTIONS { assert!(kebab(a.key) && seen.insert(a.key)); }
        let mut pairs = std::collections::HashSet::new();
        for r in ACTION_RATINGS {
            assert!(muscle_by_key(r.muscle).is_some() && joint_action_by_key(r.joint_action).is_some());
            assert!(pairs.insert((r.muscle, r.joint_action)));
        }
        for m in MUSCLES {
            let r = ratings_for_muscle(m.key);
            assert!(!r.is_empty() && matches!(r[0].tier, Tier::S | Tier::A), "{}", m.key);
        }
    }
    #[test]
    fn exercise_ratings() {
        let ja = vec!["knee-extension".to_string(), "hip-extension".to_string()];
        let t = vec![mt("quads", Some(Tier::S), None), mt("glutes", Some(Tier::B), None)];
        let r = ratings_for_exercise(Some(&ja), Some(&t));
        assert_eq!(r[0], ExerciseJointActionRating { joint_action: "knee-extension".into(), tier: Some(Tier::S), muscle: Some("quads".into()) });
        assert_eq!(r[1].muscle.as_deref(), Some("glutes"));
        let r = ratings_for_exercise(Some(&["wrist-flexion-extension".to_string()]), Some(&[mt("quads", Some(Tier::S), None)]));
        assert_eq!(r[0].tier, None);
        assert!(ratings_for_exercise(None, None).is_empty());
    }
    #[test]
    fn grouping() {
        struct It(&'static str, Option<Vec<MuscleTarget>>);
        let items = vec![
            It("Hammer Curl", Some(vec![mt("brachialis-brachioradialis", Some(Tier::S), None), mt("biceps", Some(Tier::A), None)])),
            It("Mystery", None),
            It("Squat", Some(vec![mt("quads", Some(Tier::S), None), mt("glutes", Some(Tier::A), None)])),
            It("Sissy Squat", Some(vec![mt("quads", Some(Tier::A), None)])),
            It("Leg Extension", Some(vec![mt("quads", Some(Tier::S), None)])),
        ];
        let g = group_by_primary_muscle(items, |i| i.1.as_deref());
        assert_eq!(g.iter().map(|g| g.key.as_str()).collect::<Vec<_>>(), ["quads", "brachialis-brachioradialis", "other"]);
        assert_eq!(g[0].items.iter().map(|i| i.0).collect::<Vec<_>>(), ["Squat", "Leg Extension", "Sissy Squat"]);
        let g = group_by_primary_muscle(vec![It("X", Some(vec![mt("nope", Some(Tier::S), None)]))], |i| i.1.as_deref());
        assert_eq!(g.len(), 1);
        assert_eq!(g[0].key, "other");
    }
    #[test]
    fn roles() {
        let t = vec![mt("quads", Some(Tier::S), None), mt("glutes", Some(Tier::A), None), mt("hamstrings", Some(Tier::B), None)];
        assert_eq!(primary_muscles(Some(&t)), ["quads"]);
        assert_eq!(secondary_muscles(Some(&t)), ["glutes", "hamstrings"]);
        let t = vec![mt("quads", Some(Tier::S), Some(MuscleRole::Primary)), mt("glutes", Some(Tier::S), Some(MuscleRole::Primary)), mt("erectors", Some(Tier::B), Some(MuscleRole::Secondary))];
        assert_eq!(primary_muscles(Some(&t)), ["quads", "glutes"]);
        assert_eq!(secondary_muscles(Some(&t)), ["erectors"]);
        assert!(primary_muscles(None).is_empty() && secondary_muscles(None).is_empty());
    }
    #[test]
    fn regions() {
        let mut n = 0;
        for r in MUSCLE_REGIONS {
            let v = muscles_in_region(r);
            assert!(!v.is_empty());
            for m in &v { assert_eq!(region_of(m.key), Some(r)); }
            n += v.len();
        }
        assert_eq!(n, MUSCLES.len());
        assert!(muscle_label_matches("pecs", "chest") && muscle_label_matches("upper-pecs", "upper chest") && !muscle_label_matches("pecs", "upper chest"));
        assert!(muscle_label_matches("rotator-cuff", "shoulders"));
    }
}
