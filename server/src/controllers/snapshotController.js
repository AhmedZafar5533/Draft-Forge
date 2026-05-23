'use strict'

const aiService = require('../services/aiService')

const SNAPSHOT_SYSTEM_PROMPT = `You are a story session extractor. Given a block of conversation turns, produce ONLY a valid JSON object with this exact schema. No prose. No markdown. No fences.

{
  "turns_covered": [<start_turn_number>, <end_turn_number>],
  "characters": {
    "<name>": "<role, key traits, current arc — one sentence>"
  },
  "world": "<setting and rules established in these turns — 1-2 sentences>",
  "decisions_made": ["<confirmed choices the user made in these turns>"],
  "options_presented": {
    "<topic>": ["<exact verbatim text of each option as presented>"]
  },
  "open_questions": ["<unresolved threads introduced in these turns>"],
  "summary": "<what happened in these 5 turns — 2-3 sentences max>"
}

RULES:
- options_presented must use EXACT verbatim wording from the assistant response.
  Do not paraphrase. Copy the text exactly as it appeared.
- decisions_made: only include choices the user explicitly confirmed.
  Do not include explored-but-unchosen options.
- This JSON covers only these 5 turns. It is one chunk in a series.
- Output ONLY the JSON object. Nothing else.`

class SnapshotController {
  async handleSnapshot(req, res) {
    try {
      const { turns = [], startTurn = 0, endTurn = 0 } = req.body

      if (!turns.length) {
        return res.status(400).json({ error: 'No turns provided for snapshot' })
      }

      // format last 5 turns formatted as "User: ...\nAssistant: ..."
      const formattedTurns = turns.map(t => {
        return `User: ${t.user}\nAssistant: ${t.assistant}`
      }).join('\n\n')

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
      
      // Clean fences if model returned them despite system prompt rules
      let cleaned = completion.content.trim()
      cleaned = cleaned.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/\s*```$/, '').trim()
      
      let snapshotObj
      try {
        snapshotObj = JSON.parse(cleaned)
      } catch (err) {
        console.error('[Snapshot] Failed to parse snapshot JSON response:', cleaned)
        throw new Error('Invalid JSON format returned by snapshot model')
      }

      // Override turns_covered with exact values if necessary
      snapshotObj.turns_covered = [startTurn, endTurn]

      return res.json({ snapshot: snapshotObj })
    } catch (err) {
      console.error('[SnapshotController] Error:', err.message)
      return res.status(500).json({ error: 'Failed to generate snapshot' })
    }
  }
}

module.exports = new SnapshotController()
