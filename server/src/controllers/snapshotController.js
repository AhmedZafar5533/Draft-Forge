'use strict'

const aiService = require('../services/aiService')
const { parseModelJson, assertSafeJson, fail } = require('../services/validation')
const { authorEvidence } = require('../shared/authorEvidence.mjs')

const SNAPSHOT_SYSTEM_PROMPT = `You are a meticulous story-session archivist. Given a block of conversation turns, produce ONLY a valid JSON object with this exact schema. No prose. No markdown. No fences.

{
  "turns_covered": [<start_turn_number>, <end_turn_number>],
  "characters": {
    "<name>": "<role, key traits, current arc, any established facts — be exhaustive>"
  },
  "world": "<setting, locations, rules, systems (magic, tech, social) established in these turns — be specific and complete>",
  "decisions_made": ["<confirmed choices the user explicitly made in these turns>"],
  "options_presented": {
    "<topic>": ["<exact verbatim text of each option as presented>"]
  },
  "open_questions": ["<unresolved threads introduced in these turns>"],
  "dialogue_and_key_details": [
    "<verbatim or near-verbatim key statements, facts, disclosures, or agreements from the dialogue. Include anything that might be referenced later: specific names, numbers, relationships, backstory reveals, rule definitions, world details, plot points, and character decisions. When in doubt, include it.>"
  ],
  "summary": "<what happened in these turns — 2-4 sentences, capturing the arc of the conversation and any significant creative direction shifts>"
}

RULES:
- dialogue_and_key_details is the most important field. Capture EVERY important fact disclosed
  in the conversation: names, ages, places, relationships, motivations, plot reveals, world rules,
  magic systems, timelines, conflicts. If a user mentioned something in passing that could be
  referenced in a future turn, it MUST be in this list. Missing details here = broken recall later.
- options_presented: use EXACT verbatim wording from the assistant response. Do not paraphrase.
- decisions_made: only include choices the user explicitly confirmed. Exclude explored-but-unchosen options.
- Preserve the current task, author constraints, rejected or superseded choices and unresolved work. Clearly label plans and unaccepted chapter drafts as proposals, never events established in the manuscript. References to outlines and drafts should retain their title; originals remain searchable.
- characters: be exhaustive. Include every named character mentioned, even briefly.
- world: include every location, rule, or world-building detail established, even if mentioned briefly.
- This JSON covers ONLY these turns. It is one chunk in a series.
- Output ONLY the JSON object. Nothing else.`

class SnapshotController {
  async handleSnapshot(req, res) {
    try {
      const { turns = [], startTurn = 0, endTurn = 0 } = req.body

      assertSafeJson(req.body)
      if (
        !Array.isArray(turns) ||
        turns.length > 10 ||
        !Number.isInteger(startTurn) ||
        !Number.isInteger(endTurn) ||
        startTurn < 1 ||
        endTurn - startTurn + 1 !== turns.length
      )
        fail('Invalid snapshot turn range')
      if (!turns.length) {
        return res.status(400).json({ error: 'No turns provided for snapshot' })
      }

      if (
        !turns.every(
          (turn) => turn && typeof turn.user === 'string' && typeof turn.assistant === 'string'
        )
      )
        fail('Invalid snapshot messages')
      // format last 5 turns formatted as "User: ...\nAssistant: ..."
      const formattedTurns = turns
        .map((t) => {
          return JSON.stringify({
            authorInstructions: authorEvidence(t.user),
            assistantProposal: t.assistant
          })
        })
        .join('\n\n')

      const userContent = [
        '<turns>',
        formattedTurns,
        '</turns>',
        '',
        'Produce the structured JSON snapshot now.'
      ].join('\n')

      const messages = [
        {
          role: 'system',
          content: SNAPSHOT_SYSTEM_PROMPT
        },
        {
          role: 'user',
          content: userContent
        }
      ]

      console.log(`[Snapshot] Requesting snapshot for turns ${startTurn}-${endTurn}...`)
      const completion = await aiService.getChatCompletion(messages, 'snapshot')

      const snapshotObj = parseModelJson(completion.content)
      for (const key of ['decisions_made', 'open_questions', 'dialogue_and_key_details'])
        if (!Array.isArray(snapshotObj[key])) fail(`Invalid snapshot ${key}`, 502)
      if (typeof snapshotObj.summary !== 'string') fail('Invalid snapshot summary', 502)

      // Override turns_covered with exact values if necessary
      snapshotObj.turns_covered = [startTurn, endTurn]

      return res.json({ snapshot: snapshotObj })
    } catch (err) {
      console.error('[SnapshotController] Error:', err.message)
      return res.status(err.status || 500).json({ error: 'Failed to generate snapshot' })
    }
  }
}

module.exports = new SnapshotController()
