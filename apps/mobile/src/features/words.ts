/** Engine and rule text is shared with the web app; the phone says it in plain words. */
export const plainWords = (s: string): string =>
  s
    .replace(/Best 1RM \(est\.\)/g, "Best estimated max")
    .replace(/(^|[.!?] )e1RM\b/g, "$1Estimated max")
    .replace(/\b(?:e1RM|1RM)\b/g, "estimated max")
    .replace(/\bRIR-(\d+(?:\.\d+)?)\b/g, "$1 RIR")
    .replace(
      /(^|\s)@\s?(\d+(?:\.\d+)?(?:[-–]\d+(?:\.\d+)?)?)(?=\s|$)(?: RIR\b)?/g,
      "$1$2 RIR",
    )
    .replace(/(\d) lbs\b/g, "$1 lb")
    .replace(/\b[Rr]eps? (?:in reserve|left)\b/g, "RIR")
    .replace(/(?:~|\babout )(\d+(?:\.\d+)?) left\b/g, "about $1 RIR")
    .replace(/\(session\)/g, "(workout)")
    .replace(/session\(s\)/g, "workouts")
    .replace(/\bvs prior 7 days\b/g, "vs the 7 days before")
    .replace(/\bsession(s?)\b/g, "workout$1")
    .replace(/\bSession(s?)\b/g, "Workout$1");
