// HTML for each slide, from Frog's brand tokens (theme.css green day/night, Geologica, 4/8/12/16/24 corners, no lines).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { MK, readJson } from '../lib.ts'
import type { Slide, Spec } from './schema.ts'

export interface Tokens { modes: Record<'day' | 'night', Record<string, string>>; formats: Record<string, { w: number; h: number; safe: { top: number; bottom: number; left: number; right: number } }>; cta: { line: string; url: string } }
export const tokens = (): Tokens => readJson(join(MK, 'brand/tokens.json'))
export type FormatName = 'ig' | 'tiktok'
const b64 = (p: string) => readFileSync(p).toString('base64')
const FROG = () => readFileSync(join(MK, 'brand/frog-mark.svg'), 'utf8').replace(/<\?xml[^>]*>/, '').replace('currentFill', 'currentColor')
export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
/** **word** = fern emphasis */
export const rich = (s: string) => esc(s).replace(/\*\*(.+?)\*\*/g, '<em>$1</em>')
const fit = (s: string, max: number, min: number) => Math.max(min, Math.min(max, Math.round(max - Math.max(0, s.length - 18) * (max - min) / 60)))

const CSS = (t: Tokens, f: Tokens['formats'][string], m: Tokens['modes']['day']) => `
@font-face{font-family:'Geologica';font-weight:100 900;src:url(data:font/woff2;base64,${b64(join(MK, 'brand/fonts/geologica.woff2'))}) format('woff2')}
*{box-sizing:border-box;margin:0}
html,body{width:${f.w}px;height:${f.h}px;overflow:hidden;background:${m.bg};color:${m.text};font-family:'Geologica',system-ui,sans-serif;font-variation-settings:"SHRP" 100;-webkit-font-smoothing:antialiased}
.slide{width:${f.w}px;height:${f.h}px;padding:${f.safe.top}px ${f.safe.right}px ${f.safe.bottom}px ${f.safe.left}px;display:flex;flex-direction:column}
.top{height:64px;flex:none;display:flex;align-items:center;gap:16px}
.chip{display:inline-block;background:${m.accentSubtle};color:${m.accentText};font-weight:600;font-size:32px;padding:10px 24px;border-radius:12px;letter-spacing:.01em}
.chip.attn{background:${m.attnBg};color:${m.attnText}}
.main{flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:40px}
.main.mid{align-items:center;text-align:center}
h1,h2{font-weight:700;letter-spacing:-.035em;line-height:1.06;text-wrap:balance}
em{font-style:normal;color:${m.accentText}}
.sub{font-size:44px;line-height:1.3;color:${m.text2};font-weight:400;text-wrap:balance;letter-spacing:-.01em}
.num{font-weight:700;font-variant-numeric:tabular-nums;letter-spacing:-.05em;line-height:.9;color:${m.accentText}}
.card{background:${m.surface};border-radius:24px;padding:48px 52px;display:flex;flex-direction:column;gap:28px;box-shadow:0 2px 6px rgb(59 41 33/.06),0 8px 24px rgb(59 41 33/.08)}
.row{display:flex;flex-direction:column;gap:12px}
.row .l{display:flex;justify-content:space-between;font-size:40px;font-weight:500}
.row .l b{font-weight:700;font-variant-numeric:tabular-nums}
.bar{height:36px;border-radius:8px;background:${m.subtle}}
.bar i{display:block;height:100%;border-radius:8px;background:${m.accentSolid}}
.mono{font-size:46px;line-height:1.5;font-weight:500;font-variant-numeric:tabular-nums;letter-spacing:-.01em}
.mono div:last-child{color:${m.accentText};font-weight:700}
.btn{display:inline-block;background:${m.inkBtn};color:${m.inkBtnText};font-weight:600;font-size:44px;padding:22px 48px;border-radius:16px}
.frog{width:200px;color:${m.accentText}}
.frog svg{width:100%;height:auto;display:block}
`

export function slideBody(spec: Spec, s: Slide, t: Tokens, fmt: FormatName): string {
  const fv = (k?: string) => (k ? String(spec.facts?.[k]?.value ?? '') : '')
  const tall = fmt === 'tiktok'
  const sub = s.sub ? `<p class="sub">${rich(s.sub)}</p>` : ''
  switch (s.template) {
    case 'hook': return `<div class="main">${s.label ? `<div><span class="chip">${esc(s.label)}</span></div>` : ''}<h1 style="font-size:${fit(s.text ?? '', tall ? 132 : 124, 84)}px">${rich(s.text ?? '')}</h1>${sub}</div>`
    case 'statement': return `<div class="main"><h2 style="font-size:${fit(s.text ?? '', 112, 76)}px">${rich(s.text ?? '')}</h2>${sub}</div>`
    case 'stat': { const v = fv(s.valueFact); return `<div class="main mid"><div class="num" style="font-size:${v.length > 4 ? 250 : 340}px">${esc(v)}<span style="font-size:.26em;margin-left:.08em;letter-spacing:-.02em;color:${'inherit'}">${esc(s.unit ?? '')}</span></div><h2 style="font-size:${fit(s.text ?? '', 80, 58)}px">${rich(s.text ?? '')}</h2>${sub}</div>` }
    case 'compare': {
      const vals = s.rows!.map(r => Number(fv(r.valueFact))); const max = Math.max(...vals) || 1
      return `<div class="main">${s.text ? `<h2 style="font-size:${fit(s.text, 80, 58)}px">${rich(s.text)}</h2>` : ''}<div class="card">${s.rows!.map((r, i) => `<div class="row"><div class="l"><span>${esc(r.label)}</span><b>${esc(fv(r.valueFact))}${esc(r.unit ?? '')}</b></div><div class="bar"><i style="width:${Math.round(vals[i] / max * 100)}%"></i></div></div>`).join('')}</div>${sub}</div>`
    }
    case 'formula': return `<div class="main">${s.text ? `<h2 style="font-size:${fit(s.text, 80, 58)}px">${rich(s.text)}</h2>` : ''}<div class="card mono">${s.lines!.map(l => `<div>${esc(l)}</div>`).join('')}</div>${sub}</div>`
    case 'myth': return `<div class="main"><div><span class="chip attn">myth</span></div><h2 style="font-size:${fit(s.myth ?? '', 100, 70)}px">${rich(s.myth ?? '')}</h2>${s.text ? `<p class="sub">${rich(s.text)}</p>` : ''}${sub}</div>`
    case 'cta': return `<div class="main mid" style="gap:44px"><div class="frog">${FROG()}</div><h2 style="font-size:${tall ? 84 : 88}px">${rich(t.cta.line)}</h2><span class="btn">${esc(t.cta.url)}</span><p class="sub" style="font-size:36px">frog: training lab notebook. ios + web.</p></div>`
  }
}

export function slideHtml(spec: Spec, i: number, fmt: FormatName): string {
  const t = tokens(); const f = t.formats[fmt]; const s = spec.slides[i]
  const mode = s.mode ?? spec.mode ?? 'day'
  const top = s.sample ? `<div class="top"><span class="chip attn">sample data</span></div>` : `<div class="top"></div>`
  return `<!doctype html><meta charset="utf-8"><style>${CSS(t, f, t.modes[mode])}</style><div class="slide">${top}${slideBody(spec, s, t, fmt)}</div>`
}
