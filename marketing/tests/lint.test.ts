import { test, expect } from 'bun:test'
import { lintSpec } from '../lint.ts'
import { allSlugs, lintPost } from '../lint.ts'
const base: any = { slug: 't', series: 'what-my-data-says', title: 't', facts: {}, caption: 'your numbers, correlation, not causation', hashtags: ['#frogapp'],
  slides: [{ template: 'hook', text: 'hello there' }, { template: 'statement', text: 'x' }, { template: 'statement', text: 'y' }, { template: 'statement', text: 'z' }, { template: 'statement', text: 'w' }, { template: 'cta' }] }
const withText = (t: string) => ({ ...base, slides: [{ template: 'hook', text: t }, ...base.slides.slice(1)] })
const codes = (s: any) => lintSpec(s).map(f => f.code)
test('all shipped posts lint clean', () => { for (const s of allSlugs()) expect(lintPost(s).filter(f => f.level === 'error')).toEqual([]) })
test('medical claim', () => { expect(codes(withText('this cures sore knees'))).toContain('MEDICAL_CLAIM') })
test('causal claim', () => { expect(codes(withText('sleep boosts your bench'))).toContain('CAUSAL_CLAIM') })
test('fake number', () => { expect(codes(withText('lifters gain 12 kg'))).toContain('NUMBER_NOT_SOURCED') })
test('fake social proof', () => { expect(codes(withText('trusted by thousands'))).toContain('FAKE_SOCIAL_PROOF') })
test('sample without badge', () => { const s = { ...base, facts: { a: { value: 120, source: 'sample:ex-e1rm-kg' } }, slides: [{ template: 'stat', valueFact: 'a', text: 'x' }, ...base.slides.slice(1)] }; expect(codes(s)).toContain('SAMPLE_NOT_BADGED') })
test('fact mismatch', () => { const s = { ...base, facts: { a: { value: 99, source: 'const:noise-band-pct' } } }; expect(codes(s)).toContain('FACT_MISMATCH') })
