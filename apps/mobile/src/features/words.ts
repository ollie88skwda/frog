/** Engine and rule text is shared with the web app; the phone says it in plain words. */
export const plainWords = (s: string): string =>
  s
    .replace(/Best 1RM \(est\.\)/g, "Best estimated max")
    .replace(/\b(?:e1RM|1RM)\b/g, "estimated max")
    .replace(/\bRIR logged\b/g, "Reps to spare filled in")
    .replace(/\bRIR-(\d)\b/g, "$1 reps to spare")
    .replace(/(^|\s)@\s?(\d(?:[-–]\d)?)(?=\s|$)/g, "$1stop with $2 to spare")
    .replace(/\bRIR\b/g, "reps to spare")
    .replace(/(\d) lbs\b/g, "$1 lb")
    .replace(/\b([Rr]eps?) in reserve\b/g, "$1 to spare")
    .replace(/\breps left\b/g, "reps to spare")
    .replace(/~(\d+) left\b/g, "about $1 to spare")
    .replace(/\babout (\d+) left\b/g, "about $1 to spare")
    .replace(/\(session\)/g, "(workout)")
    .replace(/session\(s\)/g, "workouts")
    .replace(/\bvs prior 7 days\b/g, "vs the 7 days before")
    .replace(/\bsession(s?)\b/g, "workout$1")
    .replace(/\bSession(s?)\b/g, "Workout$1");
