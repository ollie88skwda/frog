// bun marketing/generator/render.ts <slug>  -> posts/<slug>/out-ig/slide-NN.png (1080x1350) + out-tiktok/slide-NN.png (1080x1920)
import { mkdirSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from '@playwright/test'
import { validateSpec } from './schema.ts'
import { slideHtml, tokens, type FormatName } from './templates.ts'
import { postDir, readJson } from '../lib.ts'

export async function renderSlides(slug: string, formats: FormatName[] = ['ig', 'tiktok']): Promise<string[]> {
  const dir = postDir(slug); const spec = validateSpec(readJson(join(dir, 'spec.json')), `${slug}/spec.json`)
  const t = tokens(); const browser = await chromium.launch(); const out: string[] = []
  try {
    for (const fmt of formats) {
      const f = t.formats[fmt]; const od = join(dir, `out-${fmt}`); mkdirSync(od, { recursive: true })
      for (const n of readdirSync(od)) if (/^slide-\d+\.png$/.test(n)) rmSync(join(od, n))
      const page = await browser.newPage({ viewport: { width: f.w, height: f.h } })
      for (let i = 0; i < spec.slides.length; i++) {
        await page.setContent(slideHtml(spec, i, fmt), { waitUntil: 'load' })
        await page.evaluate(() => document.fonts.ready)
        const over = await page.evaluate(() => { const m = document.querySelector('.main') as HTMLElement; return m ? m.scrollHeight - m.clientHeight : 0 })
        if (over > 4) { console.error(`OVERFLOW ${slug} ${fmt} slide ${i + 1} by ${over}px: shorten the copy`); process.exitCode = 1 }
        const file = join(od, `slide-${String(i + 1).padStart(2, '0')}.png`)
        await page.screenshot({ path: file }); out.push(file)
      }
      await page.close()
    }
  } finally { await browser.close() }
  return out
}
if (import.meta.main) renderSlides(process.argv[2]).then(o => console.log(`rendered ${o.length} images`), e => { console.error(e); process.exit(1) })
