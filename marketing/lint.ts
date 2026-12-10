// Lint for Frog posts. `error` blocks review. Rules: VOICE.md. No medical claims, no fake numbers, correlation not causation.
import { readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { validateSpec, type Spec } from './generator/schema.ts'
import { readJson, POSTS, MK } from './lib.ts'

export interface Finding { code: string; level: 'error' | 'warn'; msg: string; where?: string }
export const wc = (s?: string) => (s ?? '').replace(/\*\*/g, '').split(/\s+/).filter(w => /[a-z0-9]/i.test(w)).length

const MEDICAL = /\b(cure[sd]?|treat(s|ment|ing)?|diagnos\w*|heal(s|ing)?|prevent(s|ing)? (injur|disease)\w*|inflammation|testosterone|hormone|cortisol|injur(y|ies) (risk|prevention)|rehab\w*|therapy|clinically|medical advice|burn(s|ing)? fat|fat ?loss|weight ?loss|lose weight|detox|supplement\w*|steroid\w*|\bpeds?\b|creatine (works|boosts|builds))\b/i
const CAUSAL = /\b(sleep|caffeine|carbs?|stress|meal|food|coffee|pre-?workout|bodyweight)\b[^.!?]{0,40}\b(causes?|makes? you|boosts?|builds?|increases?|raises?|drives?|guarantees?|proves?|unlocks?|optimi[sz]es?)\b/i
const PROMISE = /\b(guarantee[sd]?|proven|proves|scientifically|science says|always works|best (program|routine|app)|#1|number one|optimal|MEV|MRV|gains? (faster|guaranteed)|more muscle|get (bigger|stronger|jacked|shredded))\b/i
const FAKE = /\b(\d[\d,]*\+? (users|lifters|downloads|people|reviews|ratings)|testimonial|users (say|love)|rated \d|5[- ]star|trusted by|as seen|featured in|went viral|join thousands)\b/i
const OFFLINE = /\boffline\b/i
const AI = /\b(AI[- ]powered|powered by AI|machine learning|ML model|smart AI|AI coach)\b/i

const NUM = /(?<![A-Za-z])\d[\d,.]*/g
const numbersIn = (t: string) => (t.match(NUM) ?? []).map(n => n.replace(/[,.]+$/, '').replace(/,/g, ''))

/** Does fact.source really hold fact.value in marketing/data/constants.json? */
export function checkFact(key: string, f: { value: number | string; source: string }): Finding | null {
  const [kind, ref] = f.source.split(':')
  if (kind !== 'const' && kind !== 'sample') return { code: 'FACT_BAD_SOURCE', level: 'error', msg: `fact ${key} source ${f.source} must be const:<key> or sample:<key>`, where: key }
  const data = readJson<any>(join(MK, 'data/constants.json'))
  const actual = data[kind]?.[ref]?.value
  if (actual === undefined) return { code: 'FACT_UNRESOLVED', level: 'error', msg: `fact ${key}: ${f.source} not in data/constants.json`, where: key }
  if (String(actual) !== String(f.value)) return { code: 'FACT_MISMATCH', level: 'error', msg: `fact ${key}: says ${f.value} but ${f.source} is ${actual}`, where: key }
  return null
}

export function lintSpec(spec: Spec): Finding[] {
  const out: Finding[] = []; const add = (code: string, msg: string, where?: string, level: 'error' | 'warn' = 'error') => out.push({ code, level, msg, where })
  for (const [k, f] of Object.entries(spec.facts ?? {})) { const r = checkFact(k, f); if (r) out.push(r) }
  const factVals = new Set(Object.values(spec.facts ?? {}).map(f => String(f.value).replace(/,/g, '')))
  const all: { where: string; text: string }[] = []
  const slides = spec.slides
  slides.forEach((s, i) => {
    const where = `slide ${i + 1}`
    const text = [s.text, s.sub, s.label, s.myth, ...(s.lines ?? []), ...(s.rows ?? []).map(r => r.label)].filter(Boolean).join(' ')
    all.push({ where, text })
    const words = wc(s.text) + wc(s.sub) + wc(s.label) + wc(s.myth)
    if (s.template !== 'cta' && words > 20) add('WORDS_PER_SLIDE', `${words} words (max 20)`, where)
    if (s.template === 'cta' && i !== slides.length - 1) add('CTA_NOT_LAST', 'cta must be last', where)
    if (s.template !== 'cta' && i === slides.length - 1) add('CTA_MISSING', 'last slide must be cta', where)
    const keys = [s.valueFact, ...(s.rows ?? []).map(r => r.valueFact)].filter(Boolean) as string[]
    const usesSample = keys.some(k => spec.facts?.[k]?.source.startsWith('sample:'))
    if (usesSample && !s.sample) add('SAMPLE_NOT_BADGED', 'slide shows a sample number without the sample-data badge (sample: true)', where)
  })
  const first = slides[0]
  if (first && wc(first.text) > 12) add('HOOK_TOO_LONG', `hook is ${wc(first.text)} words (max 12)`, 'slide 1')
  if (slides.length < 5 || slides.length > 10) add('SLIDE_COUNT', `${slides.length} slides; aim 5-9`, undefined, 'warn')
  const joined = slides.map(s => [s.text, s.sub, s.myth, ...(s.lines ?? [])].join(' ')).join(' ')
  if (!/correlat|not (proof|causation)|association|tends? to|on average|in my|my numbers|your numbers|your data|estimate|sample|own (log|data|numbers)|normal swing|noise/i.test(joined + ' ' + spec.caption))
    add('NO_CAVEAT_FRAMING', 'data posts need hedged wording (correlation, "tends to", "your numbers", "estimate", "sample")', undefined, 'warn')
  if (spec.series !== 'build-log' && !/correlation,? not causation/i.test(spec.caption) && slides.some(s => /sleep|caffeine|carb|stress|meal|bodyweight/i.test([s.text, s.sub, s.myth, s.label, ...(s.rows ?? []).map(r => r.label)].join(' '))))
    add('CAPTION_NEEDS_CAUSATION_LINE', 'captions about conditions must say "correlation, not causation"', 'caption')
  all.push({ where: 'caption', text: spec.caption })
  for (const { where, text } of all) {
    const chk = (re: RegExp, code: string, msg: string) => { const m = text.match(re); if (m) add(code, `"${m[0]}": ${msg}`, where) }
    chk(MEDICAL, 'MEDICAL_CLAIM', 'no medical, health-outcome, fat-loss or supplement claims')
    chk(CAUSAL, 'CAUSAL_CLAIM', 'a condition must never "cause/boost/build" lifts; say "tends to line up with"')
    chk(PROMISE, 'PROMISE', 'no growth promises, guarantees, "optimal", MEV/MRV, or #1 claims')
    chk(FAKE, 'FAKE_SOCIAL_PROOF', 'no user counts, ratings, testimonials or invented proof')
    chk(OFFLINE, 'OFFLINE_CLAIM', 'Frog is online-first; never promise offline')
    chk(AI, 'AI_CLAIM', 'Frog uses transparent statistics, not AI/ML black boxes')
    if (/[\u2014]/.test(text)) add('EM_DASH', 'no em dashes in public copy', where, 'warn')
    for (const n of numbersIn(text)) if (!factVals.has(n)) add('NUMBER_NOT_SOURCED', `number ${n} is not backed by a fact with a source`, where)
  }
  for (const h of spec.hashtags) if (!/^#[a-z0-9]+$/i.test(h)) add('BAD_HASHTAG', `${h}`, 'hashtags')
  if (/@\w+/.test(spec.caption)) add('NO_MENTIONS', 'no @mentions in captions', 'caption')
  return out
}

export function lintPost(slug: string): Finding[] {
  try { return lintSpec(validateSpec(readJson(join(POSTS, slug, 'spec.json')), slug)) } catch (e) { return [{ code: 'SPEC_INVALID', level: 'error', msg: (e as Error).message }] }
}
export const allSlugs = () => (existsSync(POSTS) ? readdirSync(POSTS).filter(n => existsSync(join(POSTS, n, 'spec.json'))).sort() : [])
