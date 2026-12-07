import { test } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire, Module } from 'node:module'

const require = createRequire(import.meta.url)

test('an empty Story Bible still renders manuscript rule review without saving blank canon', async () => {
  const { build } = require('esbuild')
  const React = require('react')
  const { renderToStaticMarkup } = require('react-dom/server')
  const entry = fileURLToPath(
    new URL('../src/renderer/src/components/ui/AIStoryBibleTab.jsx', import.meta.url)
  )
  const compiled = await build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    platform: 'node',
    format: 'cjs',
    jsx: 'automatic',
    packages: 'external',
    logLevel: 'silent',
    define: { 'import.meta.env': '{}' },
    plugins: [
      {
        name: 'story-bible-fixture',
        setup(build) {
          build.onResolve({ filter: /\/store\/(store|projectStore|aiStore)$/ }, (args) => ({
            path: args.path.split('/').at(-1),
            namespace: 'fixture'
          }))
          build.onLoad({ filter: /.*/, namespace: 'fixture' }, (args) => {
            if (args.path === 'projectStore')
              return {
                contents:
                  'export const useProjectStore = select => select({ currentProject: { path: "/novel", name: "New Novel", manifest: { id: "novel-1" } } })'
              }
            if (args.path === 'aiStore')
              return {
                contents:
                  'export const useAIStore = () => ({ storyBible: null, bibleProjectId: "novel-1", storyBibleChangeLog: [], isBibleLoading: false, fetchStoryBible() {}, updateStoryBible() { throw new Error("Rendering rules must not save canon") } })'
              }
            return { contents: 'export const useStore = () => ({})' }
          })
        }
      }
    ]
  })
  const filename = path.join(path.dirname(fileURLToPath(import.meta.url)), 'bible-preview.cjs')
  const output = new Module(filename)
  output.paths = Module._nodeModulePaths(path.dirname(filename))
  output._compile(compiled.outputFiles[0].text, filename)
  const html = renderToStaticMarkup(React.createElement(output.exports.default))
  assert.match(html, /No approved Story Bible entries yet/)
  assert.match(html, /Initialize Story Bible/)
  assert.match(html, /Loading story rules/)
  assert.match(html, /Manuscript rules and their review are available below/)
})
