import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
export const MK = dirname(fileURLToPath(import.meta.url))
export const POSTS = process.env.FROG_MK_POSTS ?? join(MK, 'posts')
export const readJson = <T = any>(p: string): T => JSON.parse(readFileSync(p, 'utf8'))
export const postDir = (slug: string) => join(POSTS, slug)
