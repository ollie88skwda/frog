# Regenerates posts/*/spec.json + caption.txt from this table. Facts are pulled from data/constants.json so values cannot drift.
import json,os
here=os.path.dirname(os.path.abspath(__file__)); D=json.load(open(os.path.join(here,'..','data','constants.json')))
def F(*keys):
    out={}
    for k in keys:
        kind,ref=k.split(':'); out[ref]={"value":D[kind][ref]["value"],"source":k}
    return out
TAGS=["#frogapp","#liftinglog","#weightlifting","#strengthtraining","#trainingdata"]
CTA={"template":"cta"}
P=[]
def post(slug,series,title,mode,facts,slides,caption,tags=TAGS): P.append(dict(slug=slug,series=series,title=title,mode=mode,facts=F(*facts),slides=slides+[CTA],caption=caption,hashtags=tags))

post("01-sleep-split-sample","what-my-data-says","What a sleep split looks like","day",
 ["sample:ex-sleep-h","sample:ex-high-sleep-kg","sample:ex-low-sleep-kg","sample:ex-high-sleep-n","sample:ex-low-sleep-n","sample:ex-gap-pct","const:min-effect-pct"],
 [{"template":"hook","label":"what my data says","text":"do my top sets line up with sleep?"},
  {"template":"statement","text":"split your sessions in two: **7h+** nights and the rest.","sub":"then compare the top sets."},
  {"template":"compare","sample":True,"text":"median top-set e1RM, sample","rows":[{"label":"7h+ sleep","valueFact":"ex-high-sleep-kg","unit":" kg"},{"label":"under 7h","valueFact":"ex-low-sleep-kg","unit":" kg"}],"sub":"4 sessions on each side."},
  {"template":"stat","sample":True,"valueFact":"ex-gap-pct","unit":"%","text":"gap in this sample","sub":"Frog shows gaps of 5% or more."},
  {"template":"statement","text":"a gap is a **correlation**, not a cause.","sub":"it can be your program, your week, luck."},
  {"template":"statement","text":"it is a question to test, not a rule to follow."}],
 "Sample numbers, not anyone's results: what a sleep split looks like in Frog's Findings. Correlation, not causation. Log the work and the conditions, then see what your own numbers say.")

post("02-what-a-finding-needs","what-my-data-says","What a finding needs","night",
 ["const:min-valued-sessions","const:min-bucket-sessions","const:min-effect-pct"],
 [{"template":"hook","label":"lab notebook rules","text":"frog won't show a finding on thin data."},
  {"template":"stat","valueFact":"min-valued-sessions","unit":" sessions","text":"with that condition logged"},
  {"template":"stat","valueFact":"min-bucket-sessions","unit":" per side","text":"high and low halves each need them"},
  {"template":"stat","valueFact":"min-effect-pct","unit":"%","text":"smallest gap worth showing"},
  {"template":"statement","text":"less than that? it says **not enough data yet**.","sub":"that is the feature."},
  {"template":"statement","text":"every finding carries a **correlation, not causation** note."}],
 "Frog's Findings need a minimum number of sessions and a minimum gap before anything shows. Correlation, not causation, and it says so on every finding.")

post("03-how-e1rm-works","pr-breakdown","How Frog estimates your max","day",
 ["sample:ex-load-kg","sample:ex-reps","sample:ex-rir","sample:ex-total","sample:ex-e1rm-kg","const:brzycki-numerator","const:brzycki-offset"],
 [{"template":"hook","label":"pr breakdown","text":"how a top set becomes an estimated max."},
  {"template":"statement","text":"load x reps, plus **reps in reserve**.","sub":"RIR counts as reps you left."},
  {"template":"formula","sample":True,"text":"sample set","lines":["100 kg x 5 reps, 2 RIR","5 + 2 = 7 total reps","100 x 36 / (37 - 7)","= 120 kg e1RM"]},
  {"template":"statement","text":"no RIR logged? Frog assumes zero and flags it.","sub":"a lower bound, not a guess up."},
  {"template":"statement","text":"it is an estimate. your real max is a different question."}],
 "Sample set, not a real lifter: how Frog turns a top set into an estimated max (Brzycki with reps in reserve). An estimate, not a max test. Your numbers only.")

post("04-pr-or-noise","pr-breakdown","PR or noise","night",
 ["const:noise-band-pct","sample:ex-prev-e1rm-kg","sample:ex-e1rm-kg","sample:ex-delta-kg"],
 [{"template":"hook","label":"pr breakdown","text":"is that a pr or just a good day?"},
  {"template":"compare","sample":True,"text":"top-set e1RM, sample","rows":[{"label":"last session","valueFact":"ex-prev-e1rm-kg","unit":" kg"},{"label":"today","valueFact":"ex-e1rm-kg","unit":" kg"}]},
  {"template":"stat","sample":True,"valueFact":"ex-delta-kg","unit":" kg","text":"up, which sits inside normal swing"},
  {"template":"stat","valueFact":"noise-band-pct","unit":"%","text":"Frog's normal-swing band","sub":"deltas inside it show neutral."},
  {"template":"statement","text":"one session is a **data point**, not a trend."}],
 "Sample numbers: Frog reads changes inside a 10% band as normal swing and shows them neutral. One session is a data point, not a trend.")

post("05-myth-bad-night","myth-vs-my-numbers","Myth: one bad night ruins the session","day",
 ["const:min-bucket-sessions"],
 [{"template":"hook","label":"myth vs my numbers","text":"\"i slept badly so today is cooked.\""},
  {"template":"myth","myth":"bad night, bad session.","text":"maybe. maybe not.","sub":"you can check your own log."},
  {"template":"statement","text":"look at your short-sleep sessions only.","sub":"is the sample big enough? Frog wants 3 per side."},
  {"template":"statement","text":"if the top sets were fine, that is your **answer for you**."},
  {"template":"statement","text":"your numbers, not a rule for everyone."}],
 "Test it on your own log instead of trusting a rule. Frog compares your sessions on short vs longer sleep and only shows it with enough sessions. Correlation, not causation.")

post("06-myth-stalling","myth-vs-my-numbers","Myth: my lift is stalling","night",
 ["const:stall-min-sessions","const:noise-band-pct"],
 [{"template":"hook","label":"myth vs my numbers","text":"\"my bench has stalled.\""},
  {"template":"myth","myth":"two flat weeks means a stall.","sub":"flat inside the noise band is just flat."},
  {"template":"stat","valueFact":"stall-min-sessions","unit":" sessions","text":"before Frog makes a firm call"},
  {"template":"statement","text":"earlier on, you get a best guess and a confidence."},
  {"template":"statement","text":"drops under **10%** are normal swing."}],
 "Frog waits for enough comparable sessions before calling a stall, and shows a best guess with a confidence until then. Your numbers, not a verdict from one bad week.")

post("07-sets-over-ten","pr-breakdown","Why high-rep sets are not used","day",
 ["const:e1rm-max-total-reps"],
 [{"template":"hook","label":"pr breakdown","text":"why your high-rep set won't make your e1RM."},
  {"template":"stat","valueFact":"e1rm-max-total-reps","unit":" reps","text":"most the estimate is valid for","sub":"reps plus reps in reserve."},
  {"template":"statement","text":"past that, the estimate gets shaky.","sub":"so Frog flags the set and skips it."},
  {"template":"statement","text":"warm-ups stay out of your stats too."},
  {"template":"statement","text":"fewer numbers, **better numbers**."}],
 "Frog only estimates a max from sets of 10 total reps or fewer, and leaves warm-ups out by default. Fewer numbers, more honest ones.")

post("08-build-log-four-tabs","build-log","What frog is","night",
 ["const:tabs"],
 [{"template":"hook","label":"build log","text":"i built a lab notebook for lifting."},
  {"template":"statement","text":"log the work: sets, reps, weight, effort."},
  {"template":"statement","text":"log the conditions: sleep, bodyweight, caffeine, stress."},
  {"template":"statement","text":"Frog shows what your **own** data says.","sub":"plain statistics. no black box."},
  {"template":"stat","valueFact":"tabs","unit":" tabs","text":"Today, Plan, Progress, You"},
  {"template":"statement","text":"export your data any time. it is yours."}],
 "Frog is a training lab notebook, not a workout tracker. Log the work and the conditions around it, and see what your own numbers say. Plain statistics, JSON/CSV export, delete your account in the app.")

post("09-myth-more-data","myth-vs-my-numbers","Myth: more logged inputs means more insight","day",
 ["const:min-valued-sessions"],
 [{"template":"hook","label":"myth vs my numbers","text":"\"i'll track everything, then know everything.\""},
  {"template":"myth","myth":"more inputs, more answers.","sub":"not on a small log."},
  {"template":"statement","text":"each condition needs its own sessions.","sub":"Frog wants 6 sessions with it logged."},
  {"template":"statement","text":"start with one or two inputs.","sub":"sleep and bodyweight are easy."},
  {"template":"statement","text":"the notebook gets useful **slowly**."}],
 "Log fewer conditions for longer. Each one needs its own sessions before a finding shows. Slow data beats noisy data. Correlation, not causation, and your numbers only.")

post("10-never-100","what-my-data-says","Confidence never says 100","night",
 ["const:few-points-cap-pct"],
 [{"template":"hook","label":"lab notebook rules","text":"frog is never fully certain. on purpose."},
  {"template":"stat","valueFact":"few-points-cap-pct","unit":"%","text":"the cap with just two or three data points"},
  {"template":"statement","text":"more sessions raise it. nothing reaches certainty."},
  {"template":"statement","text":"a number you can trust says how much to trust it."},
  {"template":"statement","text":"**correlation, not causation**, every time."}],
 "Frog caps confidence at 75% when it only has a few data points and never shows full certainty. Correlation, not causation.")

for p in P:
    d=os.path.join(here,p["slug"]); os.makedirs(d,exist_ok=True)
    json.dump(p,open(os.path.join(d,"spec.json"),"w"),indent=2,ensure_ascii=False)
    open(os.path.join(d,"caption.txt"),"w").write(p["caption"]+"\n\n"+" ".join(p["hashtags"])+"\n")
    json.dump({"state":"in_review","note":"launch batch draft; never posted; PUBLISH_PAUSED"},open(os.path.join(d,"status.json"),"w"))
print(len(P))
