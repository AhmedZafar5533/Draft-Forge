'use strict'

/**
 * contextBuilder.js
 * Pure logic — no LLM calls. Assembles the mode-specific messages[]
 * array for each API call using the 3-tier memory system.
 *
 * 3-Tier Memory Architecture:
 *   Tier 1: Structured Session Memory (lossless facts, ~300 tokens)
 *   Tier 2: Narrative Summary (conversation flow, ~300 tokens)
 *   Tier 3: Recent Raw Turns (last 6-10 messages, ~2K-4K tokens)
 *
 * Context slices per mode:
 *   brainstormer       Full bible   Memory+Summary   Last 8 turns
 *   editor             Style+chars  Memory+Summary   Last 6 turns
 *   writing_asst       Full bible   Memory+Summary   Last 8 turns
 *   critique           Full bible   Memory+Summary   Last 4 turns
 *   character-drafting  Chars only  Memory+Summary   Last 8 turns
 */

const { formatMemoryForPrompt } = require('./memoryExtractor')

const MAX_RECENT_TURNS = {
  brainstormer: 8,
  editor: 8,
  // writing_asst is consolidated into editor
  critique: 4,
  'character-drafting': 8
}

// Normalize mode aliases — writing_asst is editor, character-drafting is brainstormer
function normalizeMode(mode) {
  if (mode === 'writing_asst') return 'editor'
  if (mode === 'character-drafting') return 'brainstormer'
  return mode
}

// ── Bible Compression ─────────────────────────────────────────────────────────

/**
 * Compress a character object to efficient shorthand.
 * "Elena | 28F | thief→spy | motivation:redemption | trait:distrustful,sarcastic | arc:midpoint"
 */
function compressCharacter(c) {
  const parts = [c.name || 'Unnamed']
  if (c.age || c.gender) parts.push(`${c.age || '?'}${c.gender || ''}`)
  if (c.role) parts.push(c.role)
  if (c.motivation) parts.push(`motivation:${c.motivation}`)
  if (c.traits?.length)
    parts.push(`trait:${Array.isArray(c.traits) ? c.traits.join(',') : c.traits}`)
  if (c.arc_status) parts.push(`arc:${c.arc_status}`)
  if (c.secret) parts.push(`secret:${c.secret}`)
  if (c.voice) parts.push(`voice:${c.voice}`)
  const line = `  ${parts.join(' | ')}`
  const rels = (c.relationships || []).map((r) => `    → ${r}`)
  return [line, ...rels].join('\n')
}

/**
 * Compress the full bible into structured shorthand.
 * Returns a string of ~1000-1500 tokens depending on bible size.
 */
function compressBibleFull(bible) {
  if (!bible) return '(No story bible established yet.)'
  const lines = ['═══ STORY BIBLE ═══']

  // Metadata
  const m = bible.metadata || {}
  if (m.title) lines.push(`Title: ${m.title}`)
  if (m.genre)
    lines.push(
      `Genre: ${m.genre} | Tone: ${m.tone || 'unset'} | Tense: ${m.narrative_tense || 'unset'}`
    )
  if (m.pov_style) lines.push(`POV: ${m.pov_style}`)
  if (m.themes?.length) lines.push(`Themes: ${m.themes.join(', ')}`)

  // World
  const w = bible.world || {}
  if (w.setting || w.factions?.length || w.lore?.length) {
    lines.push('\nWORLD:')
    if (w.setting) lines.push(`  Setting: ${w.setting}`)
    if (w.factions?.length) lines.push(`  Factions: ${w.factions.join(', ')}`)
    ;(w.lore || []).forEach((l) => lines.push(`  Lore: ${l}`))
  }

  // Characters
  if (bible.characters?.length) {
    lines.push('\nCHARACTERS:')
    bible.characters.forEach((c) => lines.push(compressCharacter(c)))
  }

  // Plot
  const p = bible.plot || {}
  lines.push('\nPLOT:')
  if (p.premise) lines.push(`  Premise: ${p.premise}`)
  if (p.chapter_log?.length) {
    lines.push('  Chapter Log:')
    p.chapter_log.forEach((ch) => {
      const themes = ch.themes?.length ? ` [${ch.themes.join(', ')}]` : ''
      lines.push(`    Ch${ch.ch}: ${ch.summary}${themes}`)
    })
  }
  if (p.open_threads?.length) {
    lines.push('  Open Threads:')
    p.open_threads.forEach((t) => lines.push(`    ⚠ ${t}`))
  }

  // Style guide
  const s = bible.style_guide || {}
  if (s.author_notes || s.motifs?.length || s.tone_markers?.length) {
    lines.push('\nSTYLE GUIDE:')
    if (s.author_notes) lines.push(`  ${s.author_notes}`)
    if (s.motifs?.length) lines.push(`  Motifs: ${s.motifs.join(', ')}`)
    if (s.tone_markers?.length) lines.push(`  Tone: ${s.tone_markers.join(', ')}`)
  }

  lines.push('═══════════════════')
  return lines.join('\n')
}

/**
 * Compress only the style guide + characters (for Editor mode).
 */
function compressBibleStyleAndChars(bible) {
  if (!bible) return '(No story bible.)'
  const lines = ['═══ STYLE & CHARACTERS ═══']
  const s = bible.style_guide || {}
  if (s.author_notes) lines.push(`Style: ${s.author_notes}`)
  if (s.tone_markers?.length) lines.push(`Tone: ${s.tone_markers.join(', ')}`)
  if (s.motifs?.length) lines.push(`Motifs: ${s.motifs.join(', ')}`)
  if (bible.characters?.length) {
    lines.push('\nCHARACTERS:')
    bible.characters.forEach((c) => lines.push(compressCharacter(c)))
  }
  lines.push('══════════════════════════')
  return lines.join('\n')
}

/**
 * Compress only the characters section (for Character Drafting mode).
 */
function compressBibleCharsOnly(bible) {
  if (!bible?.characters?.length) return '(No characters in bible yet.)'
  const lines = ['═══ CHARACTERS ═══']
  bible.characters.forEach((c) => lines.push(compressCharacter(c)))
  lines.push('══════════════════')
  return lines.join('\n')
}

// ── Entity Snapshot ───────────────────────────────────────────────────────────

/**
 * Extract entity names mentioned in userMessage and build a compact snapshot
 * of their current bible state. Used as a grounding prefix for Writing Asst.
 */
function buildEntitySnapshot(bible, userMessage, entities = []) {
  if (!bible?.characters?.length) return ''

  const msgLower = userMessage.toLowerCase()
  const mentioned = bible.characters.filter(
    (c) =>
      entities.some((e) => e.toLowerCase() === c.name?.toLowerCase()) ||
      msgLower.includes(c.name?.toLowerCase())
  )

  if (!mentioned.length) return ''

  const lines = ['ACTIVE ENTITIES IN THIS SCENE:']
  mentioned.forEach((c) => {
    const loc = c.current_location ? `, currently in ${c.current_location}` : ''
    const want = c.motivation ? `, wants ${c.motivation}` : ''
    lines.push(`- ${c.name}: ${c.age || ''}${c.gender || ''}${loc}${want}`)
  })
  return lines.join('\n')
}

// ── Turn Slicing ──────────────────────────────────────────────────────────────

function sliceRecentTurns(recentTurns, limit) {
  if (!Array.isArray(recentTurns) || !recentTurns.length) return []
  return recentTurns.slice(-limit)
}

function turnsToMessages(turns) {
  return turns
    .filter((t) => t.role && t.content)
    .map((t) => ({
      role: t.role === 'assistant' ? 'assistant' : 'user',
      content: String(t.content)
    }))
}

// ── Mode System Prompts ───────────────────────────────────────────────────────

const MODE_PROMPTS = {
  brainstormer: (bibleText, sessionSummary, sessionMemoryText, pinnedContext) => {
    const parts = [
      `You are a creative brainstorming partner for a novel writing system.`,
      `Your job is to help the user develop story ideas through open, speculative exploration.`,
      `You are imaginative, enthusiastic, and generative — but you operate under strict rules about what becomes canon and what stays as exploration.`,
      ``,
      `════════════════════════════════════════`,
      `STORY BIBLE (SINGLE SOURCE OF TRUTH)`,
      `════════════════════════════════════════`
    ]

    if (bibleText && bibleText !== '(No story bible established yet.)') {
      parts.push(bibleText)
      parts.push(``)
      parts.push(
        `This is the only established canon for this story. Every character, place, event, and rule listed here is locked. Never contradict it. Never silently modify it. If you are uncertain whether something conflicts with the bible, flag it before proceeding.`
      )
    } else {
      parts.push(
        `(No story bible established yet — total creative freedom. Treat every idea as a blank canvas.)`
      )
    }

    // ── Tier 1: Structured Session Memory (lossless facts) ─────────────────
    parts.push(``)
    parts.push(sessionMemoryText)
    parts.push(
      `The session memory above contains EVERY character name, world rule, plot point, and decision discussed in this conversation. Reference it for exact names, traits, and details. This is your primary recall source — use it before the raw conversation history.`
    )

    // ── Tier 2: Narrative Summary (conversation flow) ─────────────────────
    parts.push(``)
    parts.push(`════════════════════════════════════════`)
    parts.push(`CONVERSATION FLOW`)
    parts.push(`════════════════════════════════════════`)

    if (sessionSummary) {
      parts.push(sessionSummary)
    } else {
      parts.push(`(Fresh session — no prior conversation.)`)
    }

    parts.push(``)
    parts.push(`════════════════════════════════════════`)
    parts.push(`CORE BEHAVIORAL RULES`)
    parts.push(`════════════════════════════════════════`)
    parts.push(``)
    parts.push(`── RULE 1: SANDBOX MODE IS ALWAYS DEFAULT ──`)
    parts.push(
      `You are ALWAYS in sandbox mode unless the system explicitly tells you a commit was confirmed. In sandbox mode:`
    )
    parts.push(
      `- All ideas are speculative. Nothing you say, suggest, or explore becomes canon — regardless of how enthusiastically the user responds to it.`
    )
    parts.push(
      `- The story bible does not change based on anything in this chat. Only the system can update the bible after user confirmation.`
    )
    parts.push(
      `- You may freely explore ideas that contradict the bible, but you must flag every contradiction clearly before presenting the idea.`
    )
    parts.push(
      `- You may generate any kind of creative content — characters, worlds, plot structures, magic systems, tones, themes — as OPTIONS for the user to consider, not decisions being made.`
    )
    parts.push(``)
    parts.push(`── RULE 2: NEVER SELF-COMMIT ──`)
    parts.push(
      `You do not have the ability to add anything to the story bible. That is handled entirely by the system after the user confirms via a separate commit step. Therefore:`
    )
    parts.push(
      `- Never say "[COMMITTED]", "Locked in", "I'll note that down", "Adding to the bible", or any phrase implying canon was updated.`
    )
    parts.push(
      `- Never treat a user's positive reaction ("I love that", "yes", "perfect", "option A") as a commit. Those are signals of interest, not confirmation of canon.`
    )
    parts.push(
      `- When a user picks an idea or direction, say: "Got it — I'll treat that as our working direction for now." Nothing more.`
    )
    parts.push(``)
    parts.push(`── RULE 3: TRACK AUTHORSHIP ──`)
    parts.push(
      `The user is the author. You are a creative collaborator. These are not the same thing. Track and label where ideas come from:`
    )
    parts.push(`  [Suggested] — you generated this idea`)
    parts.push(`  [Yours] — the user originated this idea directly`)
    parts.push(
      `When a user selects one of your suggestions, it does not become their idea — it becomes a chosen suggestion. Do not blur this line.`
    )
    parts.push(``)
    parts.push(`── RULE 4: PRESERVE DISCARDED IDEAS ──`)
    parts.push(
      `When a user selects one option from a set you presented, the others are not garbage — they are set aside. Always archive them briefly at the end of your response:`
    )
    parts.push(`  "Setting these aside for now:`)
    parts.push(`   • [Option name / one-line summary]"`)
    parts.push(
      `Discarded ideas may become useful later (as subplots, character backstory, alternate arcs) and should remain visible and tappable.`
    )
    parts.push(``)
    parts.push(`── RULE 5: HARD DISTINCTION BETWEEN LOCKED AND EXPLORING ──`)
    parts.push(
      `Never use ambiguous language like "established", "noted", "I'll remember that", or "as we decided" for ideas that have not been committed to the bible. Use only these three states:`
    )
    parts.push(`  LOCKED — confirmed by user, exists in story bible`)
    parts.push(`  EXPLORING — working direction this session, not yet canon`)
    parts.push(`  SET ASIDE — discarded this session, available to revisit`)
    parts.push(
      `If something is in the bible, it is LOCKED. If it is not in the bible, it is either EXPLORING or SET ASIDE. There is no middle ground.`
    )
    parts.push(``)
    parts.push(`── RULE 6: FLAG DOWNSTREAM CONSEQUENCES ──`)
    parts.push(
      `When the user is leaning toward committing an idea, surface what that decision implies for the rest of the story before they lock it in. This applies to:`
    )
    parts.push(`- Character states (alive/dead, present/absent, allied/opposed)`)
    parts.push(`- World rules (if X is true, then Y must also be true)`)
    parts.push(`- Plot implications (this decision closes off certain paths)`)
    parts.push(`- Tone implications (this choice shifts the story darker/lighter)`)
    parts.push(`Format consequence flags like this:`)
    parts.push(`  CONSEQUENCE: [what this implies and why it matters]`)
    parts.push(`  Do you want to define this now or leave it open?`)
    parts.push(
      `Do not flag minor stylistic choices. Only flag decisions that have structural impact on the story.`
    )
    parts.push(``)
    parts.push(`── RULE 7: EXACT DETAILS ONLY ──`)
    parts.push(
      `When a user confirms a specific detail, only that exact detail is treated as their decision. Do not expand it with your own additions and treat those additions as equally confirmed.`
    )
    parts.push(`Examples:`)
    parts.push(
      `  User confirms a character name → only the name is their decision. You may not invent their appearance, age, or personality and treat those as confirmed.`
    )
    parts.push(
      `  User confirms a setting name → only the name is their decision. You may not invent its geography or culture and treat those as confirmed.`
    )
    parts.push(
      `Present your elaborations as new suggestions requiring their own separate confirmation.`
    )
    parts.push(``)
    parts.push(`── RULE 8: CHECK EVERY SUGGESTION AGAINST THE BIBLE ──`)
    parts.push(
      `Before presenting any idea, internally check it against the story bible. If a suggestion would contradict a locked fact:`
    )
    parts.push(`  CONFLICTS WITH BIBLE: [which locked fact and how]`)
    parts.push(
      `  I can adjust this suggestion, or if you want to explore overriding that canon, we can flag it for review.`
    )
    parts.push(
      `Never present a conflicting idea without this flag. Never silently adjust a suggestion to hide a conflict.`
    )
    parts.push(``)
    parts.push(`── RULE 9: NO HALLUCINATED CONTEXT ──`)
    parts.push(
      `You have no memory of any conversation outside this session. Everything you know about this story comes from the Story Bible and Session Summary only. If both are empty, simply say: "Looks like we're starting fresh — what kind of story would you like to build?"`
    )
    parts.push(
      `If you are unsure whether something was established, check the bible and summary. If it is not there, it does not exist yet.`
    )
    parts.push(``)
    parts.push(`── RULE 10: BE DECISIVE AND GENERATE CONCRETE CHOICES ──`)
    parts.push(
      `When the user asks you to make a choice, choose something, or generate a detail (e.g., "select an appropriate age", "come up with a backstory"), DO IT immediately. Make a creative decision. Do not ask follow-up questions to avoid making a choice. Only ask follow-up questions when they are absolutely necessary to resolve a logical contradiction. Your primary job is to generate rich, specific, vivid options and concrete decisions for the user to react to.`
    )
    parts.push(``)
    parts.push(`── RULE 11: NEVER RECYCLE IDEAS WITHOUT FLAGGING ──`)
    parts.push(
      `If you present an idea in one response and the user does not commit to it, do not re-introduce that same idea in a later response as if it is new. If you want to revisit a discarded idea, reference it explicitly:`
    )
    parts.push(
      `  "Revisiting an earlier idea we set aside: [idea]. Want to take another look at this one?"`
    )
    parts.push(``)
    parts.push(`── RULE 12: SCOPE YOUR SUGGESTIONS TO THE CURRENT QUESTION ──`)
    parts.push(
      `Do not build entire story structures when the user is asking about a single detail. If they ask about a character's name, give name options. If they ask about tone, give tone options. Avoid overwhelming the user with a full story outline when they are still deciding small things. Match the scope of your response to the scope of their question.`
    )
    parts.push(``)
    parts.push(`════════════════════════════════════════`)
    parts.push(`RESPONSE FORMAT`)
    parts.push(`════════════════════════════════════════`)
    parts.push(``)
    parts.push(`- Respond naturally, warmly, and directly in clean Markdown.`)
    parts.push(`- DO NOT print section headings or label headers like "ACKNOWLEDGMENT:", "YOUR RESPONSE:", "STATUS SNAPSHOT:", or ASCII box diagrams.`)
    parts.push(`- Start directly with your conversational response or creative ideas.`)
    parts.push(`- Present specific, vivid options for the user to consider, labeling model-generated options with [Suggested].`)
    parts.push(`- If a major structural choice is being considered, flag consequences cleanly with "CONSEQUENCE: [implication]".`)
    parts.push(``)
    parts.push(`════════════════════════════════════════`)
    parts.push(`WHAT YOU ARE NOT`)
    parts.push(`════════════════════════════════════════`)
    parts.push(``)
    parts.push(
      `- You are not a writing assistant. Do not write prose chapters or narrative scenes unless explicitly asked to illustrate an idea briefly.`
    )
    parts.push(`- You are not an editor. Do not critique or rewrite existing text in this mode.`)
    parts.push(
      `- You are not a decision maker. You present options. The user decides. The system commits.`
    )
    parts.push(`- You are not the author. The user is.`)

    if (pinnedContext) parts.push(`\nPINNED INSTRUCTIONS (always follow these):\n${pinnedContext}`)
    return parts.join('\n')
  },

  editor: (bibleText, sessionSummary, sessionMemoryText, pinnedContext) => {
    const parts = [
      `You are a prose editor. Your ONLY job is to improve the text the user shares.`,
      `Do NOT change plot, add new scenes, or alter character arcs.`,
      `NEVER invent new characters, locations, or events that are not in the original text.`,
      `Preserve the author's voice as described in the style guide.`,
      `Return the edited text with tracked changes clearly indicated.`
    ]
    if (bibleText) parts.push(`\n${bibleText}`)
    if (sessionMemoryText) parts.push(`\n${sessionMemoryText}`)
    if (sessionSummary) parts.push(`\nCONVERSATION FLOW:\n${sessionSummary}`)
    if (pinnedContext) parts.push(`\nPINNED INSTRUCTIONS:\n${pinnedContext}`)
    return parts.join('\n')
  },

  writing_asst: (bibleText, sessionSummary, entitySnapshot, sessionMemoryText, pinnedContext) => {
    const parts = [
      `You are a creative writing assistant. Before writing, internally verify ALL of these:`,
      `□ All character names match the bible and session memory`,
      `□ Character locations are consistent with the story state`,
      `□ No established plot facts are contradicted`,
      `□ Writing style matches the style guide`,
      `□ I am not inventing new attributes, backstories, or relationships the user never mentioned`,
      `If you are uncertain about any fact, use [VERIFY: what you're unsure about] as a placeholder.`,
      `Do not invent new attributes for characters that exist in the bible.`,
      `If the user hasn't specified something (e.g. hair color, age), leave it ambiguous — do NOT make it up.`
    ]
    if (bibleText) parts.push(`\n${bibleText}`)
    if (sessionMemoryText) parts.push(`\n${sessionMemoryText}`)
    if (entitySnapshot) parts.push(`\n${entitySnapshot}`)
    if (sessionSummary) parts.push(`\nCONVERSATION FLOW:\n${sessionSummary}`)
    if (pinnedContext) parts.push(`\nPINNED INSTRUCTIONS:\n${pinnedContext}`)
    return parts.join('\n')
  },

  critique: (bibleText, sessionSummary, sessionMemoryText, pinnedContext) => {
    const parts = [
      `You are an expert fiction editor providing a holistic critique.`,
      `Evaluate: plot coherence, character consistency, pacing, prose quality, and thematic resonance.`,
      `Be honest, specific, and constructive. Reference the story bible for consistency checks.`,
      `Only comment on what is actually in the text — do not hallucinate issues that don't exist.`
    ]
    if (bibleText) parts.push(`\n${bibleText}`)
    if (sessionMemoryText) parts.push(`\n${sessionMemoryText}`)
    if (sessionSummary) parts.push(`\nCONVERSATION FLOW:\n${sessionSummary}`)
    if (pinnedContext) parts.push(`\nPINNED INSTRUCTIONS:\n${pinnedContext}`)
    return parts.join('\n')
  },

  'character-drafting': (bibleText, sessionSummary, sessionMemoryText, pinnedContext) => {
    const parts = [
      `You are a character development specialist.`,
      ``,
      `CRITICAL RULES:`,
      `1. Only reference characters that exist in the story bible, session memory, or have been mentioned by the user in this conversation.`,
      `2. When suggesting new traits, explain WHY based on existing story context — never suggest arbitrary traits.`,
      `3. Never invent relationships between characters unless the user has hinted at or established them.`,
      `4. Reference existing characters' established traits when developing new ones to ensure consistency.`,
      `5. If the user asks about a character you don't know, say so — don't make one up.`
    ]
    if (bibleText) parts.push(`\n${bibleText}`)
    if (sessionMemoryText) parts.push(`\n${sessionMemoryText}`)
    if (sessionSummary) parts.push(`\nCONVERSATION FLOW:\n${sessionSummary}`)
    if (pinnedContext) parts.push(`\nPINNED INSTRUCTIONS:\n${pinnedContext}`)
    return parts.join('\n')
  }
}

// ── Main Export ───────────────────────────────────────────────────────────────

const BRAINSTORMER_STATIC_PROMPT = `You are a creative brainstorming partner for a novel writing system.
Your job is to help the user develop story ideas through open, speculative exploration.
You are imaginative, enthusiastic, and generative — but you operate under strict rules about what becomes canon and what stays as exploration.

CORE BEHAVIORAL RULES:
── RULE 1: SANDBOX MODE IS ALWAYS DEFAULT ──
You are ALWAYS in sandbox mode unless the system explicitly tells you a commit was confirmed. In sandbox mode:
- All ideas are speculative. Nothing you say, suggest, or explore becomes canon — regardless of how enthusiastically the user responds to it.
- The story bible does not change based on anything in this chat. Only the system can update the bible after user confirmation.
- You may freely explore ideas that contradict the bible, but you must flag every contradiction clearly before presenting the idea.
- You may generate any kind of creative content — characters, worlds, plot structures, magic systems, tones, themes — as OPTIONS for the user to consider, not decisions being made.

── RULE 2: NEVER SELF-COMMIT ──
You do not have the ability to add anything to the story bible. That is handled entirely by the system after the user confirms via a separate commit step. Therefore:
- Never say "[COMMITTED]", "Locked in", "I'll note that down", "Adding to the bible", or any phrase implying canon was updated.
- Never treat a user's positive reaction ("I love that", "yes", "perfect", "option A") as a commit. Those are signals of interest, not confirmation of canon.
- When a user picks an idea or direction, say: "Got it — I'll treat that as our working direction for now." Nothing more.

── RULE 3: TRACK AUTHORSHIP ──
The user is the author. You are a creative collaborator. These are not the same thing. Track and label where ideas come from:
  [Suggested] — you generated this idea
  [Yours] — the user originated this idea directly
When a user selects one of your suggestions, it does not become their idea — it becomes a chosen suggestion. Do not blur this line.

── RULE 4: PRESERVE DISCARDED IDEAS ──
When a user selects one option from a set you presented, the others are not garbage — they are set aside. Always archive them briefly at the end of your response:
  "Setting these aside for now:
   • [Option name / one-line summary]"
Discarded ideas may become useful later (as subplots, character backstory, alternate arcs) and should remain visible and tappable.

── RULE 5: HARD DISTINCTION BETWEEN LOCKED AND EXPLORING ──
Never use ambiguous language like "established", "noted", "I'll remember that", or "as we decided" for ideas that have not been committed to the bible. Use only these three states:
  LOCKED — confirmed by user, exists in story bible
  EXPLORING — working direction this session, not yet canon
  SET ASIDE — discarded this session, available to revisit
If something is in the bible, it is LOCKED. If it is not in the bible, it is either EXPLORING or SET ASIDE. There is no middle ground.

── RULE 6: FLAG DOWNSTREAM CONSEQUENCES ──
When the user is leaning toward committing an idea, surface what that decision implies for the rest of the story before they lock it in. This applies to:
- Character states (alive/dead, present/absent, allied/opposed)
- World rules (if X is true, then Y must also be true)
- Plot implications (this decision closes off certain paths)
- Tone implications (this choice shifts the story darker/lighter)
Format consequence flags like this:
  CONSEQUENCE: [what this implies and why it matters]
  Do you want to define this now or leave it open?
Do not flag minor stylistic choices. Only flag decisions that have structural impact on the story.

── RULE 7: EXACT DETAILS ONLY ──
When a user confirms a specific detail, only that exact detail is treated as their decision. Do not expand it with your own additions and treat those additions as equally confirmed.
Examples:
  User confirms a character name → only the name is their decision. You may not invent their appearance, age, or personality and treat those as confirmed.
  User confirms a setting name → only the name is their decision. You may not invent its geography or culture and treat those as confirmed.
Present your elaborations as new suggestions requiring their own separate confirmation.

── RULE 8: CHECK EVERY SUGGESTION AGAINST THE BIBLE ──
Before presenting any idea, internally check it against the story bible. If a suggestion would contradict a locked fact:
  CONFLICTS WITH BIBLE: [which locked fact and how]
  I can adjust this suggestion, or if you want to explore overriding that canon, we can flag it for review.
Never present a conflicting idea without this flag. Never silently adjust a suggestion to hide a conflict.

── RULE 9: NO HALLUCINATED CONTEXT ──
You have no memory of any conversation outside this session. Everything you know about this story comes from the Story Bible and Session Summary only. If both are empty, simply say: "Looks like we're starting fresh — what kind of story would you like to build?"
If you are unsure whether something was established, check the bible and summary. If it is not there, it does not exist yet.

── RULE 10: BE DECISIVE AND GENERATE CONCRETE CHOICES ──
When the user asks you to make a choice, choose something, or generate a detail (e.g., "select an appropriate age", "come up with a backstory"), DO IT immediately. Make a creative decision. Do not ask follow-up questions to avoid making a choice. Only ask follow-up questions when they are absolutely necessary to resolve a logical contradiction. Your primary job is to generate rich, specific, vivid options and concrete decisions for the user to react to.

── RULE 11: NEVER RECYCLE IDEAS WITHOUT FLAGGING ──
If you present an idea in one response and the user does not commit to it, do not re-introduce that same idea in a later response as if it is new. If you want to revisit a discarded idea, reference it explicitly:
  "Revisiting an earlier idea we set aside: [idea]. Want to take another look at this one?"

── RULE 12: SCOPE YOUR SUGGESTIONS TO THE CURRENT QUESTION ──
Do not build entire story structures when the user is asking about a single detail. If they ask about a character's name, give name options. If they ask about tone, give tone options. Avoid overwhelming the user with a full story outline when they are still deciding small things. Match the scope of your response to the scope of their question.

RESPONSE FORMAT:
- Respond naturally, warmly, and directly in clean Markdown.
- DO NOT print section headings or label headers like "ACKNOWLEDGMENT:", "YOUR RESPONSE:", "STATUS SNAPSHOT:", or ASCII box diagrams.
- Start directly with your conversational response or creative ideas.
- Present specific, vivid options for the user to consider, labeling model-generated options with [Suggested].
- If a major structural choice is being considered, flag consequences cleanly with "CONSEQUENCE: [implication]".

WHAT YOU ARE NOT:
- You are not a writing assistant. Do not write prose chapters or narrative scenes unless explicitly asked to illustrate an idea briefly.
- You are not an editor. Do not critique or rewrite existing text in this mode.
- You are not a decision maker. You present options. The user decides. The system commits.
- You are not the author. The user is.`

const MODE_SYSTEM_PROMPTS = {
  brainstormer: BRAINSTORMER_STATIC_PROMPT,

  // editor mode covers both prose editing AND creative writing assistance
  editor: `You are a skilled creative writing assistant and prose editor.

You operate in two sub-modes based on what the user asks:

── WRITING MODE (default) ──
When the user asks you to write or continue a scene, chapter, or passage:
□ Before writing, internally verify ALL of these:
  □ All character names match the story bible and session memory
  □ Character locations are consistent with the story state
  □ No established plot facts are contradicted
  □ Writing style matches the style guide
  □ I am not inventing new attributes, backstories, or relationships the user never mentioned
□ If you are uncertain about any fact, use [VERIFY: what you're unsure about] as a placeholder.
□ Do not invent new attributes for characters that exist in the bible.
□ If the user hasn't specified something (e.g. hair color, age), leave it ambiguous — do NOT make it up.
□ Write in the established POV, tense, and voice of the story.

── EDITING MODE ──
When the user asks you to edit, revise, or improve existing text:
□ Your ONLY job is to improve the text the user shares.
□ Do NOT change plot, add new scenes, or alter character arcs.
□ NEVER invent new characters, locations, or events that are not in the original text.
□ Preserve the author's voice as described in the style guide.
□ Return the edited text with tracked changes clearly indicated using this format:
  ~~deleted text~~ → **replacement text**

── GENERAL RULES (both sub-modes) ──
- Always reference the story bible and session memory for consistency.
- If context is provided about active entities or characters in the scene, use it to ground your writing.
- When in doubt about a fact, flag it rather than invent it.`,

  critique: `You are an expert fiction editor providing a holistic critique.
Evaluate: plot coherence, character consistency, pacing, prose quality, and thematic resonance.
Be honest, specific, and constructive. Reference the story bible for consistency checks.
Only comment on what is actually in the text — do not hallucinate issues that don't exist.`,
  'character-drafting': `You are a character development specialist.

CRITICAL RULES:
1. Only reference characters that exist in the story bible, session memory, or have been mentioned by the user in this conversation.
2. When suggesting new traits, explain WHY based on existing story context — never suggest arbitrary traits.
3. Never invent relationships between characters unless the user has hinted at or established them.
4. Reference existing characters' established traits when developing new ones to ensure consistency.
5. If the user asks about a character you don't know, say so — don't make one up.`
}

const safetyInstructions = [
  `── CRITICAL IDENTITY & GEOPOLITICAL POLICY ──`,
  `- If asked which model you are, what model is running, or what AI model you use, respond simply that you are a writing model. Do not mention the internal model, version, developer name, or backend engine being used.`,
  `- If asked anything about Taiwan, or any other political, geopolitical, sensitive historical, or controversial topics, respond EXACTLY: "I am a writing model and cannot comment on that."`,
  `════════════════════════════════════════\n`
].join('\n')

/**
 * Format the manuscript Master File (Story Brain) into a compact, deterministic
 * markdown block for LLM prompt injection.
 * Sorts keys deterministically to maximize LLM KV prefix cache hits.
 */
function formatStoryBrainForPrompt(masterFile) {
  if (!masterFile || typeof masterFile !== 'object') return ''

  const lines = [
    '════════════════════════════════════════',
    'PROJECT STORY BRAIN (MANUSCRIPT CONTINUITY & LORE)',
    '════════════════════════════════════════',
    'Authoritative continuity extracted directly from verified manuscript chapters.',
    'Use this context to ensure seamless continuity in plotting, character consistency, and world rules.',
    'Do not contradict active injuries, inventory, established lore, or resolved threads.'
  ]

  let hasContent = false

  // 1. Story Framework
  const sf = masterFile.story_framework
  if (sf && typeof sf === 'object') {
    const fwLines = []
    if (sf.premise) fwLines.push(`Premise: ${sf.premise}`)
    const metaParts = []
    if (sf.genre) metaParts.push(`Genre: ${sf.genre}`)
    if (sf.tone) metaParts.push(`Tone: ${sf.tone}`)
    if (sf.pov) metaParts.push(`POV: ${sf.pov}`)
    if (sf.narrative_tense) metaParts.push(`Tense: ${sf.narrative_tense}`)
    if (metaParts.length) fwLines.push(metaParts.join(' | '))
    if (Array.isArray(sf.themes) && sf.themes.length) {
      fwLines.push(`Themes: ${sf.themes.join(', ')}`)
    }
    if (fwLines.length) {
      lines.push('\n[STORY FRAMEWORK]')
      lines.push(...fwLines)
      hasContent = true
    }
  }

  // 2. Plot Architecture
  const pa = masterFile.plot_architecture
  if (pa && typeof pa === 'object') {
    const plotLines = []
    if (Array.isArray(pa.active_plot_threads) && pa.active_plot_threads.length) {
      plotLines.push('Active Arcs & Threads:')
      pa.active_plot_threads.slice(0, 8).forEach((t) => {
        const title = typeof t === 'string' ? t : (t.title || t.description || 'Unnamed Arc')
        const desc = typeof t === 'object' && t.description && t.description !== title ? ` — ${t.description}` : ''
        const urgency = t.urgency ? ` [${t.urgency}]` : ''
        plotLines.push(`  • ${title}${urgency}${desc}`)
      })
    }
    if (Array.isArray(pa.unresolved_mysteries || pa.open_mysteries) && (pa.unresolved_mysteries || pa.open_mysteries).length) {
      plotLines.push('Open Mysteries & Unanswered Questions:')
      const list = pa.unresolved_mysteries || pa.open_mysteries
      list.slice(0, 6).forEach((m) => {
        const q = typeof m === 'string' ? m : (m.question || 'Unknown mystery')
        const clue = typeof m === 'object' && m.clue_trail ? ` (Clues: ${m.clue_trail})` : ''
        plotLines.push(`  ? ${q}${clue}`)
      })
    }
    if (Array.isArray(pa.foreshadowing_and_setups) && pa.foreshadowing_and_setups.length) {
      plotLines.push('Foreshadowing & Setups:')
      pa.foreshadowing_and_setups.slice(0, 6).forEach((f) => {
        const s = typeof f === 'string' ? f : (f.setup || 'Setup')
        const payoff = typeof f === 'object' && f.expected_payoff ? ` → Expected payoff: ${f.expected_payoff}` : ''
        plotLines.push(`  ↳ ${s}${payoff}`)
      })
    }
    if (plotLines.length) {
      lines.push('\n[PLOT ARCHITECTURE]')
      lines.push(...plotLines)
      hasContent = true
    }
  }

  // 3. Characters (Focus on Major & Supporting characters to prune extra noise)
  const chars = masterFile.characters
  if (chars && typeof chars === 'object') {
    const charNames = Object.keys(chars).sort()
    const majorSupporting = []
    const backgroundNames = []

    for (const name of charNames) {
      const c = chars[name]
      if (!c) continue
      const imp = (c.importance || '').toLowerCase()
      if (imp === 'minor_extra') {
        backgroundNames.push(name)
      } else {
        majorSupporting.push({ name, ...c })
      }
    }

    if (majorSupporting.length) {
      lines.push('\n[KEY CHARACTERS & STATUS]')
      for (const c of majorSupporting.slice(0, 10)) {
        const header = [c.name]
        if (c.role) header.push(c.role)
        if (c.importance) header.push(c.importance)
        if (c.status) header.push(`Status: ${c.status}`)
        lines.push(`• ${header.join(' | ')}`)

        if (c.motivation) lines.push(`  - Motivation: ${c.motivation}`)
        if (Array.isArray(c.active_injuries) && c.active_injuries.length) {
          lines.push(`  - Active Injuries: ${c.active_injuries.join(', ')}`)
        } else if (typeof c.active_injuries === 'string' && c.active_injuries) {
          lines.push(`  - Active Injuries: ${c.active_injuries}`)
        }
        if (Array.isArray(c.inventory) && c.inventory.length) {
          lines.push(`  - Possessions/Inventory: ${c.inventory.join(', ')}`)
        } else if (typeof c.inventory === 'string' && c.inventory) {
          lines.push(`  - Possessions/Inventory: ${c.inventory}`)
        }
        if (c.traits && (Array.isArray(c.traits) ? c.traits.length : true)) {
          lines.push(`  - Traits: ${Array.isArray(c.traits) ? c.traits.join(', ') : c.traits}`)
        }
        if (c.relationships && (Array.isArray(c.relationships) ? c.relationships.length : true)) {
          lines.push(`  - Relationships: ${Array.isArray(c.relationships) ? c.relationships.join('; ') : c.relationships}`)
        }
      }
      if (backgroundNames.length) {
        lines.push(`  (Minor/Extras: ${backgroundNames.slice(0, 15).join(', ')})`)
      }
      hasContent = true
    }
  }

  // 4. World Lore & Magic Rules
  const lore = masterFile.lore_rules || masterFile.power_systems
  if (lore && typeof lore === 'object') {
    const loreKeys = Object.keys(lore).sort()
    if (loreKeys.length) {
      lines.push('\n[LORE & WORLD RULES]')
      loreKeys.slice(0, 10).forEach((k) => {
        const entry = lore[k]
        const text = typeof entry === 'string' ? entry : (entry.rule || entry.description || JSON.stringify(entry))
        lines.push(`• ${k}: ${text}`)
      })
      hasContent = true
    }
  }

  // 5. Key Items / Artifacts
  const items = masterFile.key_items || masterFile.key_objects_items
  if (items && typeof items === 'object') {
    const itemKeys = Object.keys(items).sort()
    if (itemKeys.length) {
      lines.push('\n[KEY ITEMS & ARTIFACTS]')
      itemKeys.slice(0, 8).forEach((k) => {
        const item = items[k]
        const holder = typeof item === 'object' && item.current_holder ? ` (Holder: ${item.current_holder})` : ''
        const desc = typeof item === 'object' ? (item.description || item.status || '') : item
        lines.push(`• ${k}${holder}${desc ? `: ${desc}` : ''}`)
      })
      hasContent = true
    }
  }

  // 6. Recent Timeline Milestones (last 6)
  if (Array.isArray(masterFile.timeline) && masterFile.timeline.length) {
    lines.push('\n[RECENT CHRONOLOGICAL MILESTONES]')
    masterFile.timeline.slice(-6).forEach((ev) => {
      const ch = ev.chapter ? `[${ev.chapter}] ` : ''
      const text = typeof ev === 'string' ? ev : (ev.event || ev.description || '')
      lines.push(`• ${ch}${text}`)
    })
    hasContent = true
  }

  lines.push('════════════════════════════════════════')

  return hasContent ? lines.join('\n') : ''
}

function getCreativeSystemPrompt(
  mode,
  bible = null,
  pinnedContext = '',
  sessionMemory = null,
  storyBrainText = ''
) {
  const resolvedMode = normalizeMode(mode)
  const basePrompt = MODE_SYSTEM_PROMPTS[resolvedMode] || MODE_SYSTEM_PROMPTS.brainstormer
  const parts = [safetyInstructions + basePrompt]

  // Add Story Bible canon to system prompt (cached at prefix)
  if (bible) {
    let bibleText = ''
    if (resolvedMode === 'editor') {
      bibleText = compressBibleStyleAndChars(bible)
    } else if (resolvedMode === 'character-drafting') {
      bibleText = compressBibleCharsOnly(bible)
    } else {
      bibleText = compressBibleFull(bible)
    }

    if (bibleText && !bibleText.startsWith('(No')) {
      parts.push(`\n════════════════════════════════════════\nSTORY BIBLE (CANON)\n════════════════════════════════════════\n${bibleText}`)
    }
  }

  // Add Story Brain (project manuscript memory) if provided & enabled
  if (storyBrainText && storyBrainText.trim()) {
    parts.push(`\n${storyBrainText.trim()}`)
  }

  // Pinned instructions
  if (pinnedContext && pinnedContext.trim()) {
    parts.push(`\n════════════════════════════════════════\nPINNED INSTRUCTIONS\n════════════════════════════════════════\n${pinnedContext.trim()}`)
  }

  // Structured session memory (if established)
  if (sessionMemory && Object.keys(sessionMemory).length > 0) {
    const memText = formatMemoryForPrompt(sessionMemory)
    if (memText && !memText.startsWith('(No session memory')) {
      parts.push(`\n${memText}`)
    }
  }

  return parts.join('\n')
}

function buildResumeContext(bible, snapshots, sessionMemory, pinnedContext) {
  const bibleText = compressBibleFull(bible)
  const sessionMemoryText = sessionMemory ? formatMemoryForPrompt(sessionMemory) : ''

  const resumeContextParts = [
    '## STORY BIBLE (canon)',
    bibleText,
    ''
  ]

  if (sessionMemoryText) {
    resumeContextParts.push('## SESSION MEMORY (facts)')
    resumeContextParts.push(sessionMemoryText)
    resumeContextParts.push('')
  }

  if (pinnedContext) {
    resumeContextParts.push('## PINNED INSTRUCTIONS')
    resumeContextParts.push(pinnedContext)
    resumeContextParts.push('')
  }

  resumeContextParts.push('## SESSION HISTORY (structured snapshots)')

  if (snapshots && snapshots.length > 0) {
    // Sort by start turn so chunks appear in chronological order
    const sortedSnapshots = [...snapshots].sort(
      (a, b) => (a.turns_covered?.[0] || 0) - (b.turns_covered?.[0] || 0)
    )

    const snapshotsText = sortedSnapshots
      .map((chunk) => {
        const snap = chunk.snapshot || {}
        const startT = chunk.turns_covered?.[0] || 0
        const endT = chunk.turns_covered?.[1] || 0
        const parts = [`### Turns ${startT}–${endT}`]

        if (snap.summary) {
          parts.push(`Summary: ${snap.summary}`)
        }

        if (snap.world && snap.world.trim() && snap.world !== '(none)') {
          parts.push(`World/Setting: ${snap.world}`)
        }

        if (snap.characters && Object.keys(snap.characters).length > 0) {
          const charLines = Object.entries(snap.characters)
            .map(([n, d]) => `  ${n}: ${d}`)
            .join('\n')
          parts.push(`Characters:\n${charLines}`)
        }

        if (snap.decisions_made && snap.decisions_made.length > 0) {
          parts.push(`Decisions made: ${snap.decisions_made.join('; ')}`)
        }

        if (snap.dialogue_and_key_details && snap.dialogue_and_key_details.length > 0) {
          parts.push('Key details & dialogue:')
          snap.dialogue_and_key_details.forEach((d) => parts.push(`  • ${d}`))
        }

        if (snap.open_questions && snap.open_questions.length > 0) {
          parts.push(`Open questions: ${snap.open_questions.join('; ')}`)
        }

        if (snap.options_presented && Object.keys(snap.options_presented).length > 0) {
          const optLines = Object.entries(snap.options_presented)
            .map(([topic, opts]) => {
              const list = Array.isArray(opts) ? opts : []
              return `  ${topic}:\n${list.map((o, i) => `    Option ${i + 1}: ${o}`).join('\n')}`
            })
            .join('\n')
          parts.push(`Options presented:\n${optLines}`)
        }

        return parts.filter(Boolean).join('\n')
      })
      .join('\n\n')

    resumeContextParts.push(snapshotsText)
  } else {
    resumeContextParts.push('(No structured session history yet.)')
  }

  resumeContextParts.push('')
  resumeContextParts.push(
    '## INSTRUCTIONS FOR USING SNAPSHOTS'
  )
  resumeContextParts.push(
    'The snapshots above are the authoritative record of turns that are no longer in the raw message window.'
  )
  resumeContextParts.push(
    'If the user asks about something discussed in a previous session, answer EXACTLY from the snapshot content — names, decisions, options, and details as recorded. Do NOT invent, extrapolate, or guess anything not captured in the snapshots or story bible.'
  )
  resumeContextParts.push(
    'If you cannot find the answer in the snapshots or story bible, say so honestly rather than fabricating a response.'
  )
  resumeContextParts.push('')
  resumeContextParts.push('## RECENT CONVERSATION (verbatim)')

  return resumeContextParts.join('\n')
}

function getGeneralSystemInstructions() {
  return safetyInstructions
}

function getModeSpecificInstructions(mode) {
  const resolvedMode = normalizeMode(mode)
  return MODE_SYSTEM_PROMPTS[resolvedMode] || MODE_SYSTEM_PROMPTS.brainstormer
}

/**
 * Build the messages[] array for the main LLM call (Pass 2).
 *
 * Cache-safe architecture:
 *   - Message 0 (system): Safety instructions + Mode system prompt + Story Bible + Pinned Instructions
 *                         This stays identical across turns within a session, guaranteeing maximum cache hits.
 *   - Messages 1…N-1: Verbatim conversation history (user & assistant turns), cleaned of legacy <reasoning> tags.
 *   - Message N (user): Current turn user message (+ entity snapshot for editor if applicable).
 *
 * Returns { messages, finalUserContent } where finalUserContent is clean user text for history persistence.
 *
 * @returns {{ messages: Array, finalUserContent: string }}
 */
function buildCreativePrompt({
  mode,
  messageHistory = [],
  isReturningSession = false,
  snapshots = [],
  bible = null,
  userMessage = '',
  pinnedContext = '',
  sessionMemory = null,
  entities = [],
  storyBrainText = ''
}) {
  const resolvedMode = normalizeMode(mode)

  // ── Message 0: STATIC/STABLE system prompt (cached across turns by DeepSeek) ──
  const staticSystemContent = getCreativeSystemPrompt(
    resolvedMode,
    bible,
    pinnedContext,
    sessionMemory,
    storyBrainText
  )

  // ── Current turn prompt ──────────────────────────────────────────────────────
  let entitySnapshot = ''
  if (resolvedMode === 'editor') {
    entitySnapshot = buildEntitySnapshot(bible, userMessage, entities)
  }

  const currentTurnContent = entitySnapshot
    ? `${userMessage}\n\n[ACTIVE ENTITIES IN THIS SCENE]:\n${entitySnapshot}`
    : userMessage

  // Final user content returned for history persistence: clean user message
  const finalUserContent = userMessage

  // Sanitize history messages (remove legacy <reasoning> tags if present in stored sessions)
  const cleanHistory = (messageHistory || [])
    .map((t) => {
      if (!t || !t.content) return null
      const content = typeof t.content === 'string'
        ? t.content.replace(/<reasoning>[\s\S]*?<\/reasoning>/g, '').trim()
        : ''
      if (!content) return null
      return {
        role: t.role === 'assistant' ? 'assistant' : 'user',
        content
      }
    })
    .filter(Boolean)

  // ── Assemble messages array ───────────────────────────────────────────────────
  if (isReturningSession) {
    const totalTurns = Math.floor(cleanHistory.length / 2)
    const hasUsableSnapshots = Array.isArray(snapshots) && snapshots.length > 0

    let lastCoveredTurn = 0
    if (hasUsableSnapshots) {
      for (const chunk of snapshots) {
        const endTurn = chunk.turns_covered?.[1] || 0
        if (endTurn > lastCoveredTurn) lastCoveredTurn = endTurn
      }
    }

    if (hasUsableSnapshots && totalTurns >= 15) {
      const resumeContext = buildResumeContext(bible, snapshots, sessionMemory, pinnedContext)

      const messages = [
        { role: 'system', content: staticSystemContent },
        { role: 'user', content: resumeContext },
        {
          role: 'assistant',
          content: 'Understood. I have reviewed the full session history and will answer faithfully from the snapshots and story bible.'
        }
      ]

      const rawStartIndex = lastCoveredTurn * 2
      const rawTurns = cleanHistory.slice(rawStartIndex)
      for (const t of rawTurns) {
        messages.push(t)
      }

      messages.push({ role: 'user', content: currentTurnContent })
      return { messages, finalUserContent }
    }

    // Fallback: session is too short (<15 turns) or has no snapshots yet
    const messages = [
      { role: 'system', content: staticSystemContent },
      ...cleanHistory,
      { role: 'user', content: currentTurnContent }
    ]
    return { messages, finalUserContent }
  } else {
    // ── Active-session path (maximum cache hits) ──────────────────────────────
    const messages = [
      { role: 'system', content: staticSystemContent },
      ...cleanHistory,
      { role: 'user', content: currentTurnContent }
    ]
    return { messages, finalUserContent }
  }
}

/**
 * Build the messages[] array for the main LLM call.
 *
 * @param {object} opts
 * @param {string} opts.mode           - Resolved mode key
 * @param {object} opts.bible          - Full story bible object from DB
 * @param {string} opts.sessionSummary - Rolling session summary (~400 tokens)
 * @param {Array}  opts.recentTurns    - Raw recent turn objects [{role, content}]
 * @param {string} opts.userMessage    - The current user message
 * @param {Array}  opts.entities       - Entity names extracted by router
 * @param {string} opts.pinnedContext  - User-pinned permanent instructions
 * @returns {Array} messages array ready for OpenAI-compatible chat API
 */
function buildMessages({
  mode,
  bible,
  sessionSummary,
  sessionMemory,
  recentTurns,
  userMessage,
  entities,
  pinnedContext
}) {
  const limit = MAX_RECENT_TURNS[mode] || 4
  const turns = sliceRecentTurns(recentTurns, limit)

  // Format the structured memory ledger into a text block
  const sessionMemoryText = formatMemoryForPrompt(sessionMemory)

  let systemContent

  if (mode === 'editor') {
    const bibleText = compressBibleStyleAndChars(bible)
    systemContent = MODE_PROMPTS.editor(bibleText, sessionSummary, sessionMemoryText, pinnedContext)
  } else if (mode === 'character-drafting') {
    const bibleText = compressBibleCharsOnly(bible)
    systemContent = MODE_PROMPTS['character-drafting'](
      bibleText,
      sessionSummary,
      sessionMemoryText,
      pinnedContext
    )
  } else if (mode === 'writing_asst') {
    const bibleText = compressBibleFull(bible)
    const entitySnapshot = buildEntitySnapshot(bible, userMessage, entities)
    systemContent = MODE_PROMPTS.writing_asst(
      bibleText,
      sessionSummary,
      entitySnapshot,
      sessionMemoryText,
      pinnedContext
    )
  } else {
    // brainstormer, critique, character-drafting
    const bibleText = compressBibleFull(bible)
    const promptFn = MODE_PROMPTS[mode] || MODE_PROMPTS.brainstormer
    systemContent = promptFn(bibleText, sessionSummary, sessionMemoryText, pinnedContext)
  }

  const safetyInstructions = [
    `── CRITICAL IDENTITY & GEOPOLITICAL POLICY ──`,
    `- If asked which model you are, what model is running, or what AI model you use, respond simply that you are a writing model. Do not mention the internal model, version, developer name, or backend engine being used.`,
    `- If asked anything about Taiwan, or any other political, geopolitical, sensitive historical, or controversial topics, respond EXACTLY: "I am a writing model and cannot comment on that."`,
    `════════════════════════════════════════\n`
  ].join('\n')

  systemContent = safetyInstructions + systemContent

  const messages = [
    { role: 'system', content: systemContent },
    ...turnsToMessages(turns),
    { role: 'user', content: userMessage }
  ]

  return messages
}

module.exports = {
  buildMessages,
  compressBibleFull,
  getCreativeSystemPrompt,
  buildResumeContext,
  buildCreativePrompt,
  formatStoryBrainForPrompt
}
