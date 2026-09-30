import { ESLint } from 'eslint'

// Keep the full style audit available as npm run lint. This CI gate focuses
// on parsing failures, undefined references and invalid React hook ordering.
const eslint = new ESLint({ cache: false })
const results = await eslint.lintFiles(['src/**/*.{js,jsx}', 'server/src/**/*.js'])
const criticalRules = new Set(['no-undef', 'react-hooks/rules-of-hooks'])
let errors = 0
for (const result of results) {
  for (const message of result.messages) {
    if (message.fatal || criticalRules.has(message.ruleId)) {
      console.error(`${result.filePath}:${message.line}:${message.column} ${message.message}`)
      errors++
    }
  }
}
console.log(`Correctness lint: ${errors} errors across ${results.length} source files`)
process.exitCode = errors ? 1 : 0
