'use strict'

const forbidden = new Set(['__proto__', 'prototype', 'constructor'])

function fail(message, status = 400) {
  const error = new Error(message)
  error.status = status
  throw error
}

function assertSafeJson(value, depth = 0) {
  if (depth > 30) fail('Data is nested too deeply')
  if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) {
      if (forbidden.has(key)) fail('Unsafe object key')
      assertSafeJson(value[key], depth + 1)
    }
  }
}

function assertIdentifier(value, label = 'project_id') {
  if (typeof value !== 'string' || !value.trim() || value.length > 1024) {
    fail(`${label} must be a non-empty string`)
  }
  return value
}

function parseModelJson(content) {
  try {
    const value = JSON.parse(
      String(content)
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/, '')
    )
    if (!value || typeof value !== 'object' || Array.isArray(value))
      fail('Model returned an invalid object', 502)
    assertSafeJson(value)
    return value
  } catch (error) {
    fail(`Invalid structured AI response: ${error.message}`, 502)
  }
}

module.exports = { fail, assertSafeJson, assertIdentifier, parseModelJson }
