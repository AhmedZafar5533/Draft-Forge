import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  textToProseMirrorDoc,
  parseInlineMarkdown,
  extractDraftDetails,
  parseMessageArtifacts,
  isOutlineContent,
  isConversationalContent
} from '../src/renderer/src/utils/textUtils.js'

test('textToProseMirrorDoc converts markdown headings and paragraphs into ProseMirror document format', () => {
  const markdown =
    '# Chapter 3: The Frozen Gate\n\nThe wind battered the granite fortress.\n\nEadric stood at the edge.'
  const doc = textToProseMirrorDoc(markdown, 'Chapter 3')

  assert.equal(doc.type, 'doc')
  assert.equal(doc.title, 'Chapter 3')
  assert.equal(doc.content.length, 3)

  // First block is heading level 1
  assert.equal(doc.content[0].type, 'heading')
  assert.equal(doc.content[0].attrs.level, 1)
  assert.equal(doc.content[0].content[0].text, 'Chapter 3: The Frozen Gate')

  // Second block is paragraph
  assert.equal(doc.content[1].type, 'paragraph')
  assert.equal(doc.content[1].content[0].text, 'The wind battered the granite fortress.')

  // Third block is paragraph
  assert.equal(doc.content[2].type, 'paragraph')
  assert.equal(doc.content[2].content[0].text, 'Eadric stood at the edge.')
})

test('textToProseMirrorDoc safely handles empty and malformed input', () => {
  const emptyDoc = textToProseMirrorDoc('', 'Empty')
  assert.equal(emptyDoc.type, 'doc')
  assert.equal(emptyDoc.content.length, 1)
  assert.equal(emptyDoc.content[0].type, 'paragraph')

  const nullDoc = textToProseMirrorDoc(null)
  assert.equal(nullDoc.type, 'doc')
  assert.equal(nullDoc.content[0].type, 'paragraph')
})

test('extractDraftDetails detects chapter draft and extracts title and word count', () => {
  const content =
    `# Chapter 3: The Frozen Gate\n\n` +
    'Ada stepped across the frosty stones, her breath misting into the twilight cold. The high gates loomed ahead like iron teeth. '.repeat(
      10
    )
  const draft = extractDraftDetails(content, 'Can you draft Chapter 3 for me?')

  assert.equal(draft.isDraft, true)
  assert.equal(draft.suggestedTitle, 'Chapter 3: The Frozen Gate')
  assert.ok(draft.wordCount > 100)
})

test('extractDraftDetails falls back to user prompt when no markdown header is present', () => {
  const content =
    'Ada stepped across the frosty stones, shivering under her thick woolen cloak as the wind howled down the pass. '.repeat(
      10
    )
  const draft = extractDraftDetails(content, 'Draft Chapter 4: The Whispering Woods')

  assert.equal(draft.isDraft, true)
  assert.equal(draft.suggestedTitle, 'Chapter 4: The Whispering Woods')
  assert.ok(draft.wordCount > 100)
})

test('extractDraftDetails does not flag short conversational replies as drafts', () => {
  const content = 'Sure! I think setting Chapter 3 at the harbor would create higher tension.'
  const draft = extractDraftDetails(content, 'Where should chapter 3 take place?')

  assert.equal(draft.isDraft, false)
})

test('extractDraftDetails does not flag long greetings or conversational recaps (>300 words) as drafts', () => {
  const greetingContent = `Hello — good to be back in this world with you. There's a lot of cold, sharp-edged life in what you've built: Ashenfort's walls, that clocktower with the airplane suspended in the dark, the tunnel under the East Watch. Eadric standing over a body with a smile he can't explain. Kal bleeding but still walking.

Let me take stock of where the threads are humming, then we can pick at whichever one is calling to you.

### What's alive right now
- Eadric's coming-of-age ceremony is looming — the oath, the transition from boy to warrior. That's a natural spine for the next stretch of story.
- The disturbing smile after his first kill is the quietest and most dangerous thread in the book. He believes he might be broken; Kal has dismissed it as war. That gap between them is loaded.
- Kal's prescience — the "someone walking around in your skull with dirty boots" gift/curse — and his banished wife. Eadric doesn't understand it yet, and neither do we.
- The Chronocrafter airplane still hasn't flown its maiden raid.

Where would you like to dive in today? We can flesh out the oath ceremony, follow up on Kal's injury, or explore the weapon informant.`

  const draft = extractDraftDetails(greetingContent, 'hello')

  assert.equal(draft.isDraft, false)
  assert.equal(isConversationalContent(greetingContent), true)
})

test('extractDraftDetails excludes chapter outlines and beat sheets from chapter drafts', () => {
  const outlineContent = `# Chapter 3: The Oath

**Premise:** Eadric prepares for the warrior ceremony while wrestling with his actions in the clocktower.

### Scene 1: The Forges
- Eadric polishes his newly forged dagger at dawn.
- Kal arrives, observing his son with quiet intensity.
- Dialogue reveals Kal's expectation for the oath ceremony.

### Scene 2: The East Watch
- The tribe gathers as snow falls over the basin fortress.
- Eadric is confronted by the tribe's elders.
- Conflict over the weapon from Ashenfort.

### Scene 3: The Trial
- The blood oath begins.
- Eadric hesitates as he remembers the dead soldier's face.
- Kal intervenes through the psychic connection.

Review this outline and let me know if you would like any adjustments to pacing or beats before I write the full chapter prose.`

  const draft = extractDraftDetails(outlineContent, 'draft an outline for chapter 3')

  assert.equal(draft.isDraft, false)
  assert.equal(draft.isOutline, true)
  assert.equal(isOutlineContent(outlineContent, 'draft an outline for chapter 3'), true)
})

test('extractDraftDetails detects genuine narrative prose with dialogue and scene action', () => {
  const chapterProse = `# Chapter 3: The Oath

The forge fires in the mountain basin burned a sullen orange against the dawn frost. Eadric knelt by the stone trough, dipping the curved iron blade into the brine. Steam hissed upward in a sulfurous plume, stinging his eyes and sticking to the woolen cowl pulled tight against the whistling wind. Across the courtyard, the monolithic walls of Ashenfort were days behind them, yet every time he closed his eyes, he saw the soldier's neck collapsing beneath his hands.

"You're working the steel too cold," Kal said.

Eadric did not startle. His father's voice never surprised him anymore; half the time, the thought arrived in his head a heartbeat before Kal spoke. He turned to see his father standing in the doorway of the armory, one shoulder leaning against the frosted timber frame.

"It holds the edge better this way," Eadric replied, wiping soot from his forehead with the back of a calloused hand.

Kal took three slow, deliberate strides into the forge. The limp was slight today, but still there. "The trial doesn't care about a sharp edge, boy. It cares about whether you can strike without blinking."`

  const draft = extractDraftDetails(chapterProse, 'Looks good, write chapter 3')

  assert.equal(draft.isDraft, true)
  assert.equal(draft.isOutline, false)
  assert.equal(draft.suggestedTitle, 'Chapter 3: The Oath')
  assert.ok(draft.wordCount > 100)
})

test('extractDraftDetails correctly flags scene rewrites without chapter headers', () => {
  const rewriteProse = `The forge fires roared with sudden ferocity as Eadric pumped the bellows, showering sparks across the blackened cobblestones. He plunged the glowing blade into the freezing brine with violent precision. Steam exploded into the rafters, blinding him for a split second—a welcome blindness that shut out the memory of the dead soldier.

Kal stepped from the shadows behind the anvil. "Strike while the iron yields, Eadric. Hesitation in the ring will cost you your head."`

  const draft = extractDraftDetails(
    rewriteProse,
    'Rewrite this scene to heighten the sensory tension and conflict'
  )

  assert.equal(draft.isDraft, true)
  assert.equal(draft.suggestedTitle, 'Scene Rewrite')
  assert.ok(draft.wordCount > 50)
})

test('extractDraftDetails ignores non-fiction explanations and worldbuilding lore discussions', () => {
  const loreExplanation = `The Chronocrafters do not alter time globally; instead, they create localized chronological pockets known as chronospheres. Within these fields, thermodynamic entropy can be accelerated or reversed.

This explains why the airplane observed in Ashenfort was able to hover without stalling: its propulsion systems operate in a forward-accelerated temporal loop relative to the surrounding atmosphere.

Would you like to explore how Kal's prescience interacts with these chronospheres?`

  const draft = extractDraftDetails(
    loreExplanation,
    'Explain how the Chronocrafter magic system and airplane work'
  )

  assert.equal(draft.isDraft, false)
})

test('parseMessageArtifacts separates model opening preamble, chapter artifact, and closing postscript', () => {
  const content = `Here is Chapter 3 based on our approved outline:

<manuscript_chapter title="Chapter 3: The Oath">
# Chapter 3: The Oath

The forge fires in the mountain basin burned a sullen orange against the dawn frost. Eadric knelt by the stone trough, dipping the curved iron blade into the brine. Steam hissed upward in a sulfurous plume, stinging his eyes and sticking to the woolen cowl.

"You're working the steel too cold," Kal said.

Eadric did not startle. His father's voice never surprised him anymore; half the time, the thought arrived in his head a heartbeat before Kal spoke.
</manuscript_chapter>

I focused on the quiet tension between Eadric and Kal here. What do you think of the pacing? Should we proceed to Scene 2?`

  const parsed = parseMessageArtifacts(content, 'write chapter 3')

  assert.equal(parsed.hasArtifact, true)
  assert.equal(parsed.artifact.title, 'Chapter 3: The Oath')
  assert.equal(parsed.artifact.isComplete, true)
  assert.ok(parsed.artifact.wordCount > 40)

  // Verify preamble and postscript commentary
  assert.equal(parsed.preamble, 'Here is Chapter 3 based on our approved outline:')
  assert.equal(
    parsed.postscript,
    'I focused on the quiet tension between Eadric and Kal here. What do you think of the pacing? Should we proceed to Scene 2?'
  )

  // Critical: Verify that model comments are NOT present in the chapter prose!
  assert.ok(!parsed.artifact.prose.includes('Here is Chapter 3'))
  assert.ok(!parsed.artifact.prose.includes('I focused on the quiet tension'))
  assert.ok(parsed.artifact.prose.startsWith('# Chapter 3: The Oath'))

  // extractDraftDetails should also reflect the pure prose
  const draft = extractDraftDetails(content, 'write chapter 3')
  assert.equal(draft.isDraft, true)
  assert.equal(draft.hasArtifact, true)
  assert.equal(draft.suggestedTitle, 'Chapter 3: The Oath')
  assert.ok(!draft.cleanProse.includes('Here is Chapter 3'))
  assert.ok(!draft.cleanProse.includes('I focused on the quiet tension'))
})

test('parseMessageArtifacts handles live streaming incomplete artifact tags', () => {
  const streamingChunk = `Writing Chapter 3 now:

<manuscript_chapter title="Chapter 3: The Oath">
# Chapter 3: The Oath

The forge fires in the mountain basin burned a sullen orange against the dawn frost. Eadric knelt by the stone trough, dipping the curved iron blade into the brine.`

  const parsed = parseMessageArtifacts(streamingChunk, 'write chapter 3')

  assert.equal(parsed.hasArtifact, true)
  assert.equal(parsed.artifact.title, 'Chapter 3: The Oath')
  assert.equal(parsed.artifact.isComplete, false)
  assert.ok(parsed.artifact.wordCount > 10)
  assert.equal(parsed.preamble, 'Writing Chapter 3 now:')
  assert.equal(parsed.postscript, '')
  assert.ok(!parsed.artifact.prose.includes('Writing Chapter 3 now'))
})

test('parseMessageArtifacts heuristic strips conversational preambles and postscripts from untagged drafts', () => {
  const untaggedContent = `Here is the revised chapter:

# Chapter 3: The Oath

The forge fires in the mountain basin burned a sullen orange against the dawn frost. Eadric knelt by the stone trough, dipping the curved iron blade into the brine. Steam hissed upward in a sulfurous plume.

"You're working the steel too cold," Kal said from the doorway of the armory.

Let me know what you think of this draft and if we should adjust anything.`

  const parsed = parseMessageArtifacts(untaggedContent, 'Looks good, write it')

  assert.equal(parsed.hasArtifact, true)
  assert.equal(parsed.artifact.title, 'Chapter 3: The Oath')
  assert.equal(parsed.preamble, 'Here is the revised chapter:')
  assert.equal(
    parsed.postscript,
    'Let me know what you think of this draft and if we should adjust anything.'
  )
  assert.ok(!parsed.artifact.prose.includes('Here is the revised chapter'))
  assert.ok(!parsed.artifact.prose.includes('Let me know what you think'))
})

test('parseInlineMarkdown converts italics, bold, bold-italic, and strikethrough into ProseMirror text marks', () => {
  const italic = parseInlineMarkdown('He felt *cold* down to the bone.')
  assert.equal(italic.length, 3)
  assert.equal(italic[0].text, 'He felt ')
  assert.equal(italic[1].text, 'cold')
  assert.deepEqual(italic[1].marks, [{ type: 'italic' }])
  assert.equal(italic[2].text, ' down to the bone.')

  const underscoreItalic = parseInlineMarkdown('She whispered, _hurry_.')
  assert.equal(underscoreItalic.length, 3)
  assert.equal(underscoreItalic[0].text, 'She whispered, ')
  assert.equal(underscoreItalic[1].text, 'hurry')
  assert.deepEqual(underscoreItalic[1].marks, [{ type: 'italic' }])
  assert.equal(underscoreItalic[2].text, '.')

  const bold = parseInlineMarkdown('Kal was **stronger** than anyone.')
  assert.equal(bold.length, 3)
  assert.equal(bold[1].text, 'stronger')
  assert.deepEqual(bold[1].marks, [{ type: 'bold' }])

  const boldItalic = parseInlineMarkdown('The airplane was ***impossible***.')
  assert.equal(boldItalic.length, 3)
  assert.equal(boldItalic[1].text, 'impossible')
  assert.deepEqual(boldItalic[1].marks, [{ type: 'bold' }, { type: 'italic' }])

  const strike = parseInlineMarkdown('He ~~hesitated~~ moved forward.')
  assert.equal(strike.length, 3)
  assert.equal(strike[1].text, 'hesitated')
  assert.deepEqual(strike[1].marks, [{ type: 'strike' }])
})

test('parseInlineMarkdown handles dialogue, quotes, and punctuation with italics', () => {
  const dialogue = parseInlineMarkdown('"Kal?" *No answer.* "Kal!"')
  assert.equal(dialogue.length, 3)
  assert.equal(dialogue[0].text, '"Kal?" ')
  assert.equal(dialogue[1].text, 'No answer.')
  assert.deepEqual(dialogue[1].marks, [{ type: 'italic' }])
  assert.equal(dialogue[2].text, ' "Kal!"')

  const yelled = parseInlineMarkdown('"*Run!*" he shouted.')
  assert.equal(yelled.length, 3)
  assert.equal(yelled[0].text, '"')
  assert.equal(yelled[1].text, 'Run!')
  assert.deepEqual(yelled[1].marks, [{ type: 'italic' }])
  assert.equal(yelled[2].text, '" he shouted.')
})

test('parseInlineMarkdown handles nested bold and italic formatting', () => {
  const nested = parseInlineMarkdown('**The *night* was dark.**')
  assert.equal(nested.length, 3)
  assert.equal(nested[0].text, 'The ')
  assert.deepEqual(nested[0].marks, [{ type: 'bold' }])
  assert.equal(nested[1].text, 'night')
  assert.deepEqual(nested[1].marks, [{ type: 'bold' }, { type: 'italic' }])
  assert.equal(nested[2].text, ' was dark.')
  assert.deepEqual(nested[2].marks, [{ type: 'bold' }])
})

test('parseInlineMarkdown preserves snake_case and math symbols without false styling', () => {
  const snake = parseInlineMarkdown('Checking file_name_final.txt in the database')
  assert.equal(snake.length, 1)
  assert.equal(snake[0].text, 'Checking file_name_final.txt in the database')
  assert.equal(snake[0].marks, undefined)

  const math = parseInlineMarkdown('3 * 5 = 15 is simple math')
  assert.equal(math.length, 1)
  assert.equal(math[0].text, '3 * 5 = 15 is simple math')
  assert.equal(math[0].marks, undefined)
})

test('textToProseMirrorDoc parses scene breaks, blockquotes, and lists in manuscripts', () => {
  const manuscript = `# Chapter 4: The Clocktower

*Night fell over Ashenfort.*

> "A city that never sleeps is a city waiting to burn."
> — Maelin

Kal drew his daggers:

- Stay low
- Watch the shadows

***

The gear mechanism ground to a halt.`

  const doc = textToProseMirrorDoc(manuscript, 'Chapter 4')

  assert.equal(doc.type, 'doc')
  assert.equal(doc.title, 'Chapter 4')

  // 1. Heading
  assert.equal(doc.content[0].type, 'heading')
  assert.equal(doc.content[0].attrs.level, 1)
  assert.equal(doc.content[0].content[0].text, 'Chapter 4: The Clocktower')

  // 2. Paragraph with italics
  assert.equal(doc.content[1].type, 'paragraph')
  assert.equal(doc.content[1].content[0].text, 'Night fell over Ashenfort.')
  assert.deepEqual(doc.content[1].content[0].marks, [{ type: 'italic' }])

  // 3. Blockquote
  assert.equal(doc.content[2].type, 'blockquote')
  assert.equal(doc.content[2].content[0].type, 'paragraph')
  assert.equal(
    doc.content[2].content[0].content[0].text,
    '"A city that never sleeps is a city waiting to burn."'
  )

  // 4. Paragraph
  assert.equal(doc.content[3].type, 'paragraph')
  assert.equal(doc.content[3].content[0].text, 'Kal drew his daggers:')

  // 5. Bullet list
  assert.equal(doc.content[4].type, 'bulletList')
  assert.equal(doc.content[4].content.length, 2)
  assert.equal(doc.content[4].content[0].type, 'listItem')
  assert.equal(doc.content[4].content[0].content[0].content[0].text, 'Stay low')

  // 6. Horizontal rule (scene break)
  assert.equal(doc.content[5].type, 'horizontalRule')

  // 7. Post-break paragraph
  assert.equal(doc.content[6].type, 'paragraph')
  assert.equal(doc.content[6].content[0].text, 'The gear mechanism ground to a halt.')
})
