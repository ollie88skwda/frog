// Post spec: JSON, validated. Lint rules live in ../lint.ts.
export const TEMPLATES = ['hook', 'statement', 'stat', 'compare', 'formula', 'myth', 'cta'] as const
export type Template = (typeof TEMPLATES)[number]
export const SERIES = ['what-my-data-says', 'pr-breakdown', 'myth-vs-my-numbers', 'build-log'] as const
export type Series = (typeof SERIES)[number]

/** A number a post cites. source: const:<key> (true product fact) | sample:<key> (illustrative; needs the sample badge). */
export interface Fact { value: number | string; source: string }
export interface Slide {
  template: Template
  text?: string           // main line; **word** = fern emphasis
  sub?: string
  label?: string          // small eyebrow
  mode?: 'day' | 'night'  // default: spec.mode
  sample?: boolean        // shows the "sample data" badge
  valueFact?: string      // stat: big number fact key
  unit?: string
  rows?: { label: string; valueFact: string; unit?: string }[]   // compare
  lines?: string[]        // formula: monospace-ish lines (numbers must be facts)
  myth?: string           // myth: the claim
}
export interface Spec {
  slug: string
  series: Series
  title: string
  mode?: 'day' | 'night'
  facts?: Record<string, Fact>
  slides: Slide[]
  caption: string
  hashtags: string[]
}
export class SpecError extends Error { constructor(public code: string, msg: string, public next: string) { super(`${code}: ${msg} Next: ${next}`) } }

export function validateSpec(raw: any, where = 'spec'): Spec {
  const bad = (code: string, msg: string, next: string): never => { throw new SpecError(code, `${where}: ${msg}`, next) }
  if (!raw || typeof raw !== 'object') bad('SPEC_NOT_OBJECT', 'not an object', 'write a JSON object')
  if (!/^[a-z0-9][a-z0-9-]{0,80}$/.test(raw.slug ?? '')) bad('SPEC_BAD_SLUG', `slug ${JSON.stringify(raw.slug)}`, 'use kebab-case')
  if (!(SERIES as readonly string[]).includes(raw.series)) bad('SPEC_BAD_SERIES', `series ${raw.series}`, `use one of ${SERIES.join(', ')}`)
  if (typeof raw.caption !== 'string' || !raw.caption.trim()) bad('SPEC_NO_CAPTION', 'caption missing', 'add a caption')
  if (!Array.isArray(raw.hashtags)) bad('SPEC_NO_HASHTAGS', 'hashtags must be an array', 'add hashtags: []')
  if (!Array.isArray(raw.slides) || raw.slides.length < 2 || raw.slides.length > 10) bad('SPEC_SLIDE_COUNT', 'need 2-10 slides (Instagram carousel limit is 10)', 'add or cut slides')
  const need = (k: string | undefined, at: string) => { if (k && !raw.facts?.[k]) bad('SPEC_UNKNOWN_FACT', `${at} references fact ${k}`, 'add it to facts with a source') }
  raw.slides.forEach((s: Slide, i: number) => {
    const at = `slide ${i + 1}`
    if (!(TEMPLATES as readonly string[]).includes(s.template)) bad('SPEC_BAD_TEMPLATE', `${at} template ${s.template}`, `use one of ${TEMPLATES.join(', ')}`)
    if (s.template === 'stat' && !s.valueFact) bad('SPEC_NEEDS_VALUE', `${at} needs valueFact`, 'add valueFact')
    if (s.template === 'compare' && !s.rows?.length) bad('SPEC_NEEDS_ROWS', `${at} needs rows`, 'add rows')
    if (s.template === 'formula' && !s.lines?.length) bad('SPEC_NEEDS_LINES', `${at} needs lines`, 'add lines')
    if (s.template === 'myth' && !s.myth) bad('SPEC_NEEDS_MYTH', `${at} needs myth`, 'add myth')
    need(s.valueFact, at); for (const r of s.rows ?? []) need(r.valueFact, at)
  })
  return raw as Spec
}
