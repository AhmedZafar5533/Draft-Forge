const fs = require('node:fs')
const { EMPTY_BIBLE, createBibleStore } = require('../src/services/bibleStore')
const { assertIdentifier, assertSafeJson } = require('../src/services/validation')

function migrateBible({ source, owner, project, store = createBibleStore() }) {
  assertIdentifier(owner, 'owner')
  assertIdentifier(project, 'project')
  const legacy = JSON.parse(fs.readFileSync(source, 'utf8'))
  assertSafeJson(legacy)
  const incoming = legacy.bible || legacy
  const bible = structuredClone(EMPTY_BIBLE)
  for (const [key, value] of Object.entries(incoming)) {
    if (key === '_revision') continue
    bible[key] = ['metadata', 'world', 'plot', 'style_guide'].includes(key)
      ? { ...bible[key], ...value }
      : value
  }
  return store.saveStoryBible(project, bible, owner, 0)
}

if (require.main === module) {
  try {
    const options = {}
    const args = process.argv.slice(2)
    for (let i = 0; i < args.length; i += 2) {
      const flag = args[i]
      if (
        !['--source', '--owner', '--project'].includes(flag) ||
        !args[i + 1] ||
        args[i + 1].startsWith('--')
      )
        throw new Error(
          'Usage: node scripts/migrate-bible.cjs --source FILE --owner SUPABASE_USER_ID --project MANIFEST_PROJECT_UUID'
        )
      if (Object.hasOwn(options, flag.slice(2))) throw new Error('Repeated option: ' + flag)
      options[flag.slice(2)] = args[i + 1]
    }
    if (!options.source) throw new Error('A legacy source file is required')
    const saved = migrateBible(options)
    console.log(
      'Migrated story bible at revision ' + saved._revision + '. The source file was preserved.'
    )
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}

module.exports = { migrateBible }
