// bun marketing/cli.ts lint [slug] | render [slug] | status | export <dir>
import { copyFileSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { lintPost, allSlugs } from './lint.ts'
import { renderSlides } from './generator/render.ts'
import { postDir, MK } from './lib.ts'

const [cmd, arg, arg2] = process.argv.slice(2)
const slugs = arg && !arg.startsWith('-') && cmd !== 'export' ? [arg] : allSlugs()
if (cmd === 'lint') {
  let errors = 0
  for (const s of slugs) { const f = lintPost(s); const e = f.filter(x => x.level === 'error'); errors += e.length; console.log(`${e.length ? 'FAIL' : 'ok  '} ${s}`); for (const x of f) console.log(`   ${x.level.toUpperCase()} ${x.code} ${x.where ?? ''}: ${x.msg}`) }
  process.exit(errors ? 1 : 0)
} else if (cmd === 'render') {
  for (const s of slugs) { const bad = lintPost(s).filter(x => x.level === 'error'); if (bad.length) { console.error(`LINT_BLOCKED ${s}: run lint`); process.exit(1) }; console.log(s, (await renderSlides(s)).length) }
} else if (cmd === 'export') {
  const dest = arg ?? ''; if (!dest) { console.error('usage: export <dir>'); process.exit(1) }
  for (const s of allSlugs()) for (const fmt of ['ig', 'tiktok']) { const od = join(postDir(s), `out-${fmt}`); if (!existsSync(od)) continue; const to = join(dest, s, fmt); mkdirSync(to, { recursive: true }); for (const n of readdirSync(od)) copyFileSync(join(od, n), join(to, n)) ; copyFileSync(join(postDir(s), 'caption.txt'), join(dest, s, 'caption.txt')) }
  console.log('exported to', dest)
} else if (cmd === 'status') {
  console.log(existsSync(join(MK, 'PUBLISH_PAUSED')) ? 'PUBLISH_PAUSED present: nothing posts. No publisher exists in this repo.' : 'WARNING: PUBLISH_PAUSED missing')
  for (const s of slugs) console.log(s, existsSync(join(postDir(s), 'out-ig')) ? 'rendered' : 'draft')
} else { console.log('usage: bun marketing/cli.ts lint|render|status [slug] | export <dir>'); process.exit(cmd ? 1 : 0) }
void writeFileSync
