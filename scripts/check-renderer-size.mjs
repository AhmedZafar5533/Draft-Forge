import fs from 'node:fs'
import path from 'node:path'

const assets = new URL('../out/renderer/assets/', import.meta.url)
const chunks = fs
  .readdirSync(assets)
  .filter((name) => name.endsWith('.js'))
  .map((name) => ({
    name,
    bytes: fs.statSync(new URL(name, assets)).size
  }))
  .sort((a, b) => b.bytes - a.bytes)
const maximum = 500_000
if (!chunks.length) throw new Error('No renderer JavaScript was built')
for (const chunk of chunks.slice(0, 5))
  console.log(`${path.basename(chunk.name)}: ${(chunk.bytes / 1000).toFixed(1)} kB`)
if (chunks.some((chunk) => chunk.bytes > maximum))
  throw new Error('Renderer chunk exceeds the 500 kB budget')
console.log('Renderer chunk budget passed')
