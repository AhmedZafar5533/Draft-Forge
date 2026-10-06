'use strict'

/** Merge and format stored conversation memory. New decisions are derived
 * from validated snapshots; explored ideas never become approved bible canon. */
function mergeMemory(existing, patch) {
  if (!patch || Object.keys(patch).length === 0) return existing

  const merged = JSON.parse(JSON.stringify(existing || {}))

  // ── Characters ──────────────────────────────────────────────────────────────
  if (patch.characters?.length) {
    if (!merged.characters) merged.characters = []
    for (const newChar of patch.characters) {
      const idx = merged.characters.findIndex(
        (c) => c.name?.toLowerCase() === newChar.name?.toLowerCase()
      )
      if (idx >= 0) {
        // Update existing character — merge traits, update fields
        const existing = merged.characters[idx]
        merged.characters[idx] = {
          ...existing,
          ...newChar,
          traits: [...new Set([...(existing.traits || []), ...(newChar.traits || [])])],
          notes: newChar.notes || existing.notes
        }
      } else {
        merged.characters.push(newChar)
      }
    }
  }

  // ── World facts ─────────────────────────────────────────────────────────────
  if (patch.world?.length) {
    if (!merged.world) merged.world = []
    for (const newFact of patch.world) {
      const exists = merged.world.some((w) => w.fact?.toLowerCase() === newFact.fact?.toLowerCase())
      if (!exists) merged.world.push(newFact)
    }
  }

  // ── Plot facts ──────────────────────────────────────────────────────────────
  if (patch.plot?.length) {
    if (!merged.plot) merged.plot = []
    for (const newFact of patch.plot) {
      const exists = merged.plot.some((p) => p.fact?.toLowerCase() === newFact.fact?.toLowerCase())
      if (!exists) merged.plot.push(newFact)
    }
  }

  // ── Decisions ───────────────────────────────────────────────────────────────
  if (patch.decisions?.length) {
    if (!merged.decisions) merged.decisions = []
    for (const newDec of patch.decisions) {
      const exists = merged.decisions.some(
        (d) => d.what?.toLowerCase() === newDec.what?.toLowerCase()
      )
      if (!exists) merged.decisions.push(newDec)
    }
  }

  // ── Scalar fields ───────────────────────────────────────────────────────────
  if (patch.tone) merged.tone = patch.tone
  if (patch.title) merged.title = patch.title

  // ── Open questions ──────────────────────────────────────────────────────────
  if (patch.open_questions?.length) {
    if (!merged.open_questions) merged.open_questions = []
    for (const q of patch.open_questions) {
      if (!merged.open_questions.includes(q)) merged.open_questions.push(q)
    }
  }

  return merged
}

/**
 * Compress the memory ledger into a dense text block for injection
 * into the system prompt. Designed for maximum scannability.
 *
 * @param {object} memory - Session memory ledger
 * @returns {string}      - Formatted text block (~200-400 tokens)
 */
function formatMemoryForPrompt(memory) {
  if (!memory || Object.keys(memory).length === 0) {
    return '(No session memory yet — this is a fresh conversation.)'
  }

  const lines = ['═══ SESSION MEMORY (structured facts from this conversation) ═══']

  // Title & Tone
  if (memory.title) lines.push(`Working Title: ${memory.title}`)
  if (memory.tone) lines.push(`Tone/Genre: ${memory.tone}`)

  // Characters
  if (memory.characters?.length) {
    lines.push('\nCHARACTERS DISCUSSED:')
    for (const c of memory.characters) {
      const status =
        c.status === 'locked'
          ? '[LOCKED]'
          : c.status === 'set_aside'
            ? '[SET ASIDE]'
            : '[EXPLORING]'
      const traits = c.traits?.length ? ` [${c.traits.join(', ')}]` : ''
      const role = c.role ? ` — ${c.role}` : ''
      const notes = c.notes ? ` — ${c.notes}` : ''
      lines.push(`  ${status} ${c.name}${role}${traits}${notes}`)
    }
  }

  // World
  if (memory.world?.length) {
    lines.push('\nWORLD RULES/SETTING:')
    for (const w of memory.world) {
      const status =
        w.status === 'locked'
          ? '[LOCKED]'
          : w.status === 'set_aside'
            ? '[SET ASIDE]'
            : '[EXPLORING]'
      lines.push(`  ${status} ${w.fact}`)
    }
  }

  // Plot
  if (memory.plot?.length) {
    lines.push('\nPLOT POINTS:')
    for (const p of memory.plot) {
      const status =
        p.status === 'locked'
          ? '[LOCKED]'
          : p.status === 'set_aside'
            ? '[SET ASIDE]'
            : '[EXPLORING]'
      lines.push(`  ${status} ${p.fact}`)
    }
  }

  // Decisions
  if (memory.decisions?.length) {
    lines.push('\nDECISIONS:')
    for (const d of memory.decisions.slice(-20)) {
      const status =
        d.status === 'approved'
          ? '[APPROVED PLAN — not manuscript canon]'
          : d.status === 'locked'
            ? '[LEGACY DECISION — verify approval from source]'
            : d.status === 'set_aside'
              ? '[SET ASIDE]'
              : '[EXPLORING]'
      lines.push(`  ${status} ${d.what}`)
    }
  }

  // Open questions
  if (memory.open_questions?.length) {
    lines.push('\nOPEN QUESTIONS:')
    for (const q of memory.open_questions) {
      lines.push(`  [?] ${q}`)
    }
  }

  lines.push('═══════════════════════════════════════════════════════════════════')
  return lines.join('\n')
}

module.exports = { mergeMemory, formatMemoryForPrompt }
