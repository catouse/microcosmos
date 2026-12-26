import { readFileSync, writeFileSync } from 'node:fs'

// Keep the normal site cacheable, and offer the same build as a double-clickable file.
const read = path => readFileSync('dist' + path, 'utf8')
const image = (path, type) => `data:image/${type};base64,${readFileSync('dist' + path).toString('base64')}`
const license = readFileSync('node_modules/lucide/LICENSE', 'utf8')
writeFileSync('dist/lucide-license.txt', license)
const page = read('/index.html')
  .replace(/<script [^>]*src="(\/assets\/[^"]+\.js)"><\/script>/, (_, path) => `<script type="module">\n${read(path)}\n</script>`)
  .replace(/<link rel="stylesheet" [^>]*href="(\/assets\/[^"]+\.css)">/, (_, path) => `<style>${read(path)}</style>`)
  .replaceAll('/lotus.webp', image('/lotus.webp', 'webp'))
  .replaceAll('/mark.svg', image('/mark.svg', 'svg+xml'))
if (page.includes('/assets/')) throw new Error('Offline build still refers to external assets.')
writeFileSync('dist/microcosmos.html', page + `\n<!--\n${license}\n-->\n`)
