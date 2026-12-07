import { checkText, autoFix } from './src/renderer/src/extensions/GrammerChecker.js'

// ============================================================
// SECTION 1: Unit Tests (Individual Rules — Creative Writing Focus)
// ============================================================

const unitTestCases = [
  // ──────────────────────────────────────────────────────────
  // APOSTROPHES — Contractions in narrative voice
  // ──────────────────────────────────────────────────────────
  { input: 'dont go', expectedIssues: 1, fix: "don't go", category: 'apostrophe' },
  { input: 'I cant see', expectedIssues: 1, fix: "I can't see", category: 'apostrophe' },
  { input: 'youre welcome', expectedIssues: 1, fix: "you're welcome", category: 'apostrophe' },
  { input: 'couldntve known', expectedIssues: 1, fix: "couldn't've known", category: 'apostrophe' },
  { input: 'wont stop', expectedIssues: 1, fix: "won't stop", category: 'apostrophe' },
  { input: 'didnt happen', expectedIssues: 1, fix: "didn't happen", category: 'apostrophe' },
  { input: 'wouldnt dare', expectedIssues: 1, fix: "wouldn't dare", category: 'apostrophe' },
  { input: 'shouldnt have', expectedIssues: 1, fix: "shouldn't have", category: 'apostrophe' },
  { input: 'isnt it', expectedIssues: 1, fix: "isn't it", category: 'apostrophe' },
  { input: 'wasnt there', expectedIssues: 1, fix: "wasn't there", category: 'apostrophe' },
  { input: 'hasnt arrived', expectedIssues: 1, fix: "hasn't arrived", category: 'apostrophe' },
  { input: 'havent eaten', expectedIssues: 1, fix: "haven't eaten", category: 'apostrophe' },
  { input: 'theyre coming', expectedIssues: 1, fix: "they're coming", category: 'apostrophe' },
  { input: 'weve arrived', expectedIssues: 1, fix: "we've arrived", category: 'apostrophe' },
  { input: 'ive seen it', expectedIssues: 1, fix: "I've seen it", category: 'apostrophe' },
  { input: 'hes gone', expectedIssues: 1, fix: "he's gone", category: 'apostrophe' },
  { input: 'shes here', expectedIssues: 1, fix: "she's here", category: 'apostrophe' },
  { input: 'thats right', expectedIssues: 1, fix: "that's right", category: 'apostrophe' },
  { input: 'whats up', expectedIssues: 1, fix: "what's up", category: 'apostrophe' },
  { input: 'whos there', expectedIssues: 1, fix: "who's there", category: 'apostrophe' },
  { input: 'wouldve helped', expectedIssues: 1, fix: "would've helped", category: 'apostrophe' },
  { input: 'couldve been', expectedIssues: 1, fix: "could've been", category: 'apostrophe' },
  { input: 'shouldve said', expectedIssues: 1, fix: "should've said", category: 'apostrophe' },
  { input: 'mustve left', expectedIssues: 1, fix: "must've left", category: 'apostrophe' },
  { input: 'mightve worked', expectedIssues: 1, fix: "might've worked", category: 'apostrophe' },
  {
    input: 'arent you coming',
    expectedIssues: 1,
    fix: "aren't you coming",
    category: 'apostrophe'
  },
  {
    input: 'werent they there',
    expectedIssues: 1,
    fix: "weren't they there",
    category: 'apostrophe'
  },
  { input: 'hadnt left yet', expectedIssues: 1, fix: "hadn't left yet", category: 'apostrophe' },
  {
    input: 'wouldntve guessed',
    expectedIssues: 1,
    fix: "wouldn't've guessed",
    category: 'apostrophe'
  },
  {
    input: 'shouldntve done that',
    expectedIssues: 1,
    fix: "shouldn't've done that",
    category: 'apostrophe'
  },
  { input: 'heres the thing', expectedIssues: 1, fix: "here's the thing", category: 'apostrophe' },
  { input: 'wheres my phone', expectedIssues: 1, fix: "where's my phone", category: 'apostrophe' },

  // Apostrophes embedded in longer prose-like fragments
  {
    input: 'she didnt know what shed do if he wasnt there',
    expectedIssues: 3,
    fix: "she didn't know what she'd do if he wasn't there",
    category: 'apostrophe-chain'
  },
  {
    input: 'they couldnt believe theyd been lied to and they werent happy',
    expectedIssues: 3,
    fix: "they couldn't believe they'd been lied to and they weren't happy",
    category: 'apostrophe-chain'
  },
  {
    input: 'hed never said hed leave but shed always known hed go',
    expectedIssues: 4,
    fix: "he'd never said he'd leave but she'd always known he'd go",
    category: 'apostrophe-chain'
  },

  // Context-sensitive: its → it's
  { input: 'its raining', expectedIssues: 1, fix: "it's raining", category: 'apostrophe-context' },
  { input: 'its a dog', expectedIssues: 1, fix: "it's a dog", category: 'apostrophe-context' },
  {
    input: 'its going well',
    expectedIssues: 1,
    fix: "it's going well",
    category: 'apostrophe-context'
  },
  {
    input: 'its not fair',
    expectedIssues: 1,
    fix: "it's not fair",
    category: 'apostrophe-context'
  },
  {
    input: 'its really good',
    expectedIssues: 1,
    fix: "it's really good",
    category: 'apostrophe-context'
  },
  {
    input: 'its clear now',
    expectedIssues: 1,
    fix: "it's clear now",
    category: 'apostrophe-context'
  },

  // Context-sensitive: lets → let's
  { input: 'lets go', expectedIssues: 1, fix: "let's go", category: 'apostrophe-context' },
  {
    input: 'lets try again',
    expectedIssues: 1,
    fix: "let's try again",
    category: 'apostrophe-context'
  },
  {
    input: 'lets see what happens',
    expectedIssues: 1,
    fix: "let's see what happens",
    category: 'apostrophe-context'
  },
  {
    input: 'lets not do that',
    expectedIssues: 1,
    fix: "let's not do that",
    category: 'apostrophe-context'
  },
  {
    input: 'lets just wait',
    expectedIssues: 1,
    fix: "let's just wait",
    category: 'apostrophe-context'
  },

  // ──────────────────────────────────────────────────────────
  // WORD CONFUSION — Common creative writing pitfalls
  // ──────────────────────────────────────────────────────────

  // should/could/would/must/might of → have
  {
    input: 'should of known',
    expectedIssues: 1,
    fix: 'should have known',
    category: 'word-confusion'
  },
  { input: 'could of been', expectedIssues: 1, fix: 'could have been', category: 'word-confusion' },
  {
    input: 'would of helped',
    expectedIssues: 1,
    fix: 'would have helped',
    category: 'word-confusion'
  },
  { input: 'must of left', expectedIssues: 1, fix: 'must have left', category: 'word-confusion' },
  {
    input: 'might of worked',
    expectedIssues: 1,
    fix: 'might have worked',
    category: 'word-confusion'
  },

  // more/better/rather then → than
  { input: 'more then that', expectedIssues: 1, fix: 'more than that', category: 'word-confusion' },
  {
    input: 'better then ever',
    expectedIssues: 1,
    fix: 'better than ever',
    category: 'word-confusion'
  },
  {
    input: 'rather then wait',
    expectedIssues: 1,
    fix: 'rather than wait',
    category: 'word-confusion'
  },
  {
    input: 'other then that',
    expectedIssues: 1,
    fix: 'other than that',
    category: 'word-confusion'
  },
  {
    input: 'less then expected',
    expectedIssues: 1,
    fix: 'less than expected',
    category: 'word-confusion'
  },
  {
    input: 'faster then light',
    expectedIssues: 1,
    fix: 'faster than light',
    category: 'word-confusion'
  },
  {
    input: 'worse then before',
    expectedIssues: 1,
    fix: 'worse than before',
    category: 'word-confusion'
  },

  // to → too before adjectives
  { input: 'to much water', expectedIssues: 1, fix: 'too much water', category: 'word-confusion' },
  {
    input: 'to many people',
    expectedIssues: 1,
    fix: 'too many people',
    category: 'word-confusion'
  },
  {
    input: 'to little time',
    expectedIssues: 1,
    fix: 'too little time',
    category: 'word-confusion'
  },
  {
    input: 'to few options',
    expectedIssues: 1,
    fix: 'too few options',
    category: 'word-confusion'
  },
  {
    input: 'to fast for me',
    expectedIssues: 1,
    fix: 'too fast for me',
    category: 'word-confusion'
  },
  { input: 'to late now', expectedIssues: 1, fix: 'too late now', category: 'word-confusion' },
  {
    input: 'to early to tell',
    expectedIssues: 1,
    fix: 'too early to tell',
    category: 'word-confusion'
  },
  {
    input: 'to hot outside',
    expectedIssues: 1,
    fix: 'too hot outside',
    category: 'word-confusion'
  },
  {
    input: 'to cold in here',
    expectedIssues: 1,
    fix: 'too cold in here',
    category: 'word-confusion'
  },
  { input: 'to aggressive', expectedIssues: 1, fix: 'too aggressive', category: 'word-confusion' },
  { input: 'to ambitious', expectedIssues: 1, fix: 'too ambitious', category: 'word-confusion' },
  {
    input: 'to severe to reverse',
    expectedIssues: 1,
    fix: 'too severe to reverse',
    category: 'word-confusion'
  },

  // a → an before vowel sounds
  { input: 'a hour ago', expectedIssues: 1, fix: 'an hour ago', category: 'word-confusion' },
  { input: 'a honest man', expectedIssues: 1, fix: 'an honest man', category: 'word-confusion' },
  { input: 'a umbrella', expectedIssues: 1, fix: 'an umbrella', category: 'word-confusion' },
  { input: 'a elephant', expectedIssues: 1, fix: 'an elephant', category: 'word-confusion' },
  { input: 'a apple', expectedIssues: 1, fix: 'an apple', category: 'word-confusion' },
  { input: 'a orange cat', expectedIssues: 1, fix: 'an orange cat', category: 'word-confusion' },
  {
    input: 'a interesting idea',
    expectedIssues: 1,
    fix: 'an interesting idea',
    category: 'word-confusion'
  },
  { input: 'a ugly house', expectedIssues: 1, fix: 'an ugly house', category: 'word-confusion' },

  // a/an Acronyms
  {
    input: 'a FBI agent',
    expectedIssues: 1,
    fix: 'an FBI agent',
    category: 'word-confusion-acronym'
  },
  {
    input: 'a HTML document',
    expectedIssues: 1,
    fix: 'an HTML document',
    category: 'word-confusion-acronym'
  },
  { input: 'a SUV', expectedIssues: 1, fix: 'an SUV', category: 'word-confusion-acronym' },
  { input: 'a x-ray', expectedIssues: 1, fix: 'an x-ray', category: 'word-confusion-acronym' },

  // their is/are/was/were → there
  { input: 'their is a cat', expectedIssues: 1, fix: 'there is a cat', category: 'word-confusion' },
  { input: 'their are many', expectedIssues: 1, fix: 'there are many', category: 'word-confusion' },
  {
    input: 'their was nobody',
    expectedIssues: 1,
    fix: 'there was nobody',
    category: 'word-confusion'
  },
  {
    input: 'their were three',
    expectedIssues: 1,
    fix: 'there were three',
    category: 'word-confusion'
  },
  {
    input: 'their will be more',
    expectedIssues: 1,
    fix: 'there will be more',
    category: 'word-confusion'
  },
  {
    input: 'their has been a change',
    expectedIssues: 1,
    fix: 'there has been a change',
    category: 'word-confusion'
  },

  // your → you're before adjectives/states
  { input: 'your welcome', expectedIssues: 1, fix: "you're welcome", category: 'word-confusion' },
  { input: 'your right', expectedIssues: 1, fix: "you're right", category: 'word-confusion' },
  { input: 'your wrong', expectedIssues: 1, fix: "you're wrong", category: 'word-confusion' },
  {
    input: 'your going to love it',
    expectedIssues: 1,
    fix: "you're going to love it",
    category: 'word-confusion'
  },
  {
    input: 'your not listening',
    expectedIssues: 1,
    fix: "you're not listening",
    category: 'word-confusion'
  },
  {
    input: 'your kidding me',
    expectedIssues: 1,
    fix: "you're kidding me",
    category: 'word-confusion'
  },
  {
    input: 'your doing great',
    expectedIssues: 1,
    fix: "you're doing great",
    category: 'word-confusion'
  },
  {
    input: 'your ready now',
    expectedIssues: 1,
    fix: "you're ready now",
    category: 'word-confusion'
  },

  // ──────────────────────────────────────────────────────────
  // EGGCORNS
  // ──────────────────────────────────────────────────────────
  { input: 'sneak peak', expectedIssues: 1, fix: 'sneak peek', category: 'eggcorn' },
  { input: 'baited breath', expectedIssues: 1, fix: 'bated breath', category: 'eggcorn' },
  { input: 'nip it in the butt', expectedIssues: 1, fix: 'nip it in the bud', category: 'eggcorn' },
  { input: 'per say', expectedIssues: 1, fix: 'per se', category: 'eggcorn' },
  {
    input: 'for all intensive purposes',
    expectedIssues: 1,
    fix: 'for all intents and purposes',
    category: 'eggcorn'
  },
  { input: 'could care less', expectedIssues: 1, fix: "couldn't care less", category: 'eggcorn' },
  { input: 'one in the same', expectedIssues: 1, fix: 'one and the same', category: 'eggcorn' },
  { input: 'deep seeded', expectedIssues: 1, fix: 'deep-seated', category: 'eggcorn' },
  { input: 'free reign', expectedIssues: 1, fix: 'free rein', category: 'eggcorn' },
  {
    input: 'peaked my interest',
    expectedIssues: 1,
    fix: 'piqued my interest',
    category: 'eggcorn'
  },
  { input: 'case and point', expectedIssues: 1, fix: 'case in point', category: 'eggcorn' },
  { input: 'wet your appetite', expectedIssues: 1, fix: 'whet your appetite', category: 'eggcorn' },
  { input: 'beckon call', expectedIssues: 1, fix: 'beck and call', category: 'eggcorn' },
  { input: 'by in large', expectedIssues: 1, fix: 'by and large', category: 'eggcorn' },
  { input: 'doggy dog world', expectedIssues: 1, fix: 'dog-eat-dog world', category: 'eggcorn' },
  { input: 'escape goat', expectedIssues: 1, fix: 'scapegoat', category: 'eggcorn' },
  { input: 'mute point', expectedIssues: 1, fix: 'moot point', category: 'eggcorn' },
  { input: 'wreck havoc', expectedIssues: 1, fix: 'wreak havoc', category: 'eggcorn' },
  { input: 'on tender hooks', expectedIssues: 1, fix: 'on tenterhooks', category: 'eggcorn' },
  { input: 'extract revenge', expectedIssues: 1, fix: 'exact revenge', category: 'eggcorn' },
  { input: 'shoe in', expectedIssues: 1, fix: 'shoo-in', category: 'eggcorn' },
  { input: 'hone in', expectedIssues: 0, fix: 'hone in', category: 'eggcorn' },
  { input: 'tow the line', expectedIssues: 1, fix: 'toe the line', category: 'eggcorn' },
  { input: 'piece of mind', expectedIssues: 1, fix: 'peace of mind', category: 'eggcorn' },
  { input: 'take for granite', expectedIssues: 1, fix: 'take for granted', category: 'eggcorn' },
  { input: 'chock it up', expectedIssues: 1, fix: 'chalk it up', category: 'eggcorn' },
  { input: 'slight of hand', expectedIssues: 1, fix: 'sleight of hand', category: 'eggcorn' },

  // ──────────────────────────────────────────────────────────
  // PUNCTUATION
  // ──────────────────────────────────────────────────────────
  { input: 'Hello , world', expectedIssues: 1, fix: 'Hello, world', category: 'punctuation' },
  { input: 'Wait . . .', expectedIssues: 3, fix: 'Wait...', category: 'punctuation' },
  { input: 'Wait...', expectedIssues: 0, fix: 'Wait...', category: 'punctuation-negative' },
  {
    input: 'Duplicate ,, comma',
    expectedIssues: 1,
    fix: 'Duplicate, comma',
    category: 'punctuation'
  },
  { input: 'Hello ;; there', expectedIssues: 1, fix: 'Hello; there', category: 'punctuation' },
  { input: 'What ?? really', expectedIssues: 1, fix: 'What? really', category: 'punctuation' },
  { input: 'No !! way', expectedIssues: 1, fix: 'No! way', category: 'punctuation' },
  { input: 'space ; here', expectedIssues: 1, fix: 'space; here', category: 'punctuation' },
  { input: 'space : here', expectedIssues: 1, fix: 'space: here', category: 'punctuation' },
  { input: 'end .', expectedIssues: 1, fix: 'end.', category: 'punctuation' },
  { input: 'question ?', expectedIssues: 1, fix: 'question?', category: 'punctuation' },
  { input: 'wow !', expectedIssues: 1, fix: 'wow!', category: 'punctuation' },

  // ──────────────────────────────────────────────────────────
  // REPEATED WORDS
  // ──────────────────────────────────────────────────────────
  { input: 'the the cat', expectedIssues: 1, fix: 'the cat', category: 'repeated-word' },
  { input: 'I I am', expectedIssues: 1, fix: 'I am', category: 'repeated-word' },
  { input: 'and and then', expectedIssues: 1, fix: 'and then', category: 'repeated-word' },
  { input: 'is is that', expectedIssues: 1, fix: 'is that', category: 'repeated-word' },
  { input: 'to to go', expectedIssues: 1, fix: 'to go', category: 'repeated-word' },
  { input: 'a a big house', expectedIssues: 1, fix: 'a big house', category: 'repeated-word' },
  { input: 'we we should', expectedIssues: 1, fix: 'we should', category: 'repeated-word' },
  { input: 'of of course', expectedIssues: 1, fix: 'of course', category: 'repeated-word' },
  { input: 'in in time', expectedIssues: 1, fix: 'in time', category: 'repeated-word' },
  { input: 'on on top', expectedIssues: 1, fix: 'on top', category: 'repeated-word' },
  { input: 'for for now', expectedIssues: 1, fix: 'for now', category: 'repeated-word' },
  { input: 'at at least', expectedIssues: 1, fix: 'at least', category: 'repeated-word' },
  { input: 'but but why', expectedIssues: 1, fix: 'but why', category: 'repeated-word' },
  { input: 'or or maybe', expectedIssues: 1, fix: 'or maybe', category: 'repeated-word' },
  { input: 'with with care', expectedIssues: 1, fix: 'with care', category: 'repeated-word' },

  // ──────────────────────────────────────────────────────────
  // SPACING
  // ──────────────────────────────────────────────────────────
  { input: 'Multiple   spaces', expectedIssues: 1, fix: 'Multiple spaces', category: 'spacing' },
  { input: '( space )', expectedIssues: 2, fix: '(space)', category: 'spacing' },
  { input: 'way     too     far', expectedIssues: 2, fix: 'way too far', category: 'spacing' },
  { input: '[ bracket ]', expectedIssues: 2, fix: '[bracket]', category: 'spacing' },
  {
    input: 'inside (  here  ) now',
    expectedIssues: 2,
    fix: 'inside (here) now',
    category: 'spacing'
  },

  // ──────────────────────────────────────────────────────────
  // CASING PRESERVATION
  // ──────────────────────────────────────────────────────────
  { input: 'DONT go', expectedIssues: 1, fix: "DON'T go", category: 'casing' },
  { input: 'SNEAK PEAK', expectedIssues: 1, fix: 'SNEAK PEEK', category: 'casing' },
  { input: 'Their is a cat', expectedIssues: 1, fix: 'There is a cat', category: 'casing' },
  { input: 'THEIR IS A CAT', expectedIssues: 1, fix: 'THERE IS A CAT', category: 'casing' },
  { input: 'Dont worry', expectedIssues: 1, fix: "Don't worry", category: 'casing' },
  { input: 'CANT stop', expectedIssues: 1, fix: "CAN'T stop", category: 'casing' },
  { input: 'WONT work', expectedIssues: 1, fix: "WON'T work", category: 'casing' },
  { input: 'Should Of known', expectedIssues: 1, fix: 'Should Have known', category: 'casing' },
  { input: 'SHOULD OF known', expectedIssues: 1, fix: 'SHOULD HAVE known', category: 'casing' },
  { input: 'MUTE POINT', expectedIssues: 1, fix: 'MOOT POINT', category: 'casing' },
  { input: 'Sneak Peak', expectedIssues: 1, fix: 'Sneak Peek', category: 'casing' },

  // Spongebob/Inverse Case
  { input: 'sHOULD oF', expectedIssues: 1, fix: 'sHOULD hAVE', category: 'casing-extreme' },
  { input: 'cAnT', expectedIssues: 1, fix: "cAn'T", category: 'casing-extreme' },
  { input: 'tHeReS', expectedIssues: 1, fix: "tHeRe'S", category: 'casing-extreme' },

  // ──────────────────────────────────────────────────────────
  // NEGATIVE TESTS — Should NOT flag
  // ──────────────────────────────────────────────────────────
  { input: "don't go", expectedIssues: 0, fix: "don't go", category: 'negative' },
  { input: "can't see", expectedIssues: 0, fix: "can't see", category: 'negative' },
  { input: "won't stop", expectedIssues: 0, fix: "won't stop", category: 'negative' },
  { input: "you're welcome", expectedIssues: 0, fix: "you're welcome", category: 'negative' },
  { input: 'should have known', expectedIssues: 0, fix: 'should have known', category: 'negative' },
  { input: 'more than that', expectedIssues: 0, fix: 'more than that', category: 'negative' },
  { input: 'too much water', expectedIssues: 0, fix: 'too much water', category: 'negative' },
  { input: 'an hour ago', expectedIssues: 0, fix: 'an hour ago', category: 'negative' },
  { input: 'there is a cat', expectedIssues: 0, fix: 'there is a cat', category: 'negative' },
  { input: 'sneak peek', expectedIssues: 0, fix: 'sneak peek', category: 'negative' },
  { input: 'Hello, world', expectedIssues: 0, fix: 'Hello, world', category: 'negative' },
  { input: 'the cat', expectedIssues: 0, fix: 'the cat', category: 'negative' },
  {
    input: 'Normal sentence here.',
    expectedIssues: 0,
    fix: 'Normal sentence here.',
    category: 'negative'
  },
  { input: '', expectedIssues: 0, fix: '', category: 'negative' },
  { input: '   ', expectedIssues: 0, fix: '   ', category: 'negative' },
  {
    input: 'for all intents and purposes',
    expectedIssues: 0,
    fix: 'for all intents and purposes',
    category: 'negative'
  },
  {
    input: "couldn't care less",
    expectedIssues: 0,
    fix: "couldn't care less",
    category: 'negative'
  },
  { input: 'peace of mind', expectedIssues: 0, fix: 'peace of mind', category: 'negative' },
  { input: 'on tenterhooks', expectedIssues: 0, fix: 'on tenterhooks', category: 'negative' }
]

// ============================================================
// SECTION 2: Long Passage Tests — Creative Writing Scenarios
// ============================================================

const longPassageTests = [
  {
    name: 'First-person literary fiction with unreliable narrator',
    input: `I shouldnt of gone back to that house. I knew it the moment I stepped through the door — the air was to thick, to still, like the building itself was holding its breath. Their was something wrong with the light, the way it pooled in the corners and didnt quite reach the center of the room.

The wallpaper was peeling. It had been peeling for years, I think. I couldnt remember a time when it wasnt. Mother would of said it gave the place "character." She always said things like that, as if decay was something you could dress up with the right words.

I dont know why I expected it to be different. People dont change, and neither do the houses they haunt. The kitchen smelled the same — mildew and something sweeter underneath, like fruit thats been left to rot in a bowl no one remembers filling.

Their were stains on the ceiling I hadnt noticed before. Or maybe I had. Maybe Id just chosen not to see them, the way you choose not to see a lot of things when your young and the world is to big and to frightening to look at head-on.

I should of left then. I shouldnt of climbed the stairs. But I did, because thats what you do in stories like this — you go up. You always go up.`,
    minExpectedIssues: 18,
    category: 'long-passage-literary'
  },

  {
    name: 'Dialogue-heavy scene with rapid exchanges and interruptions',
    input: `"I dont understand why your being like this," she said, her voice cracking at the edges.

"Im not being like anything." He wouldnt look at her. "Your imagining things."

"Im imagining things? Thats rich, coming from you. You couldnt even—"

"Dont." His voice was quiet. "Dont finish that sentence."

Their was a silence that stretched between them like a wire pulled to tight. She could feel it humming in her teeth.

"Fine," she said. "I wont say it. But you know its true, dont you? You know what you should of done."

He turned away. "Their isnt anything I could of done differently."

"Thats not true and you know it. You could of stayed. You should of fought for us. Instead you—"

"I said dont!" He slammed his hand against the table. The glasses rattled. One fell. Neither of them moved to pick it up.

She watched the water spread across the floor. "Its to late now, isnt it?"

He didnt answer. He didnt need to. They both knew their wasnt anything left to say.

"I cant do this anymore," she whispered. "I just cant."

"Then dont," he said. And she could hear it in his voice — the thing hed been hiding, the thing he shouldnt of kept from her. He wasnt angry. He was relieved.

"Youve been waiting for me to say that, havent you?"

He closed his eyes. "I wouldnt put it that way."

"Then how would you put it?"

"I dont know. I just... I dont know."

Their was nothing else. She picked up her coat. The door closed behind her with a sound that was to quiet for an ending.`,
    minExpectedIssues: 28,
    category: 'long-passage-dialogue'
  },

  {
    name: 'Gothic horror with dense atmospheric prose',
    input: `The house had stood on the hill for longer then anyone could remember. Its windows stared down at the village like the eyes of something that had been watching for centuries and had long since lost the ability to blink.

No one went their anymore. Their wasnt any reason to — the family had died out, one by one, each death stranger then the last. The first had been a drowning in a bathtub. The second, a fall down stairs that shouldnt of been fatal. The third simply vanished, leaving behind nothing but a half-eaten meal and a chair that was still rocking when the neighbors arrived.

The locals could care less about the truth. They preferred their own stories, each one more elaborate then the last. The house was haunted, they said. The house was alive. The house was hungry.

I didnt believe any of it. I was a rational person — a journalist, for all intensive purposes — and I wasnt about to let superstition stop me from getting a good story. Their were facts to uncover, and I intended to uncover them.

The gate creaked when I pushed it open. The path was overgrown, weeds pushing through cracks in the stone like fingers reaching for something they couldnt quite grasp. The front door was unlocked. Of course it was.

Inside, the air was thick with dust and the smell of something I couldnt identify. It wasnt decay, exactly. It was more like the absence of something — like the house had been emptied of its warmth and left with nothing but the cold.

I shouldnt of gone upstairs. I knew that. But their was a sound — a soft, rhythmic tapping, like someone drumming their fingers on wood — and I couldnt ignore it. Its the same instinct that makes you look into a dark room when you hear something move. You dont want to see whats there, but you cant stop yourself from looking.

The bedroom was at the end of the hall. The door was ajar. The tapping was louder now, insistent, like a heartbeat thats to fast and to irregular to belong to anything healthy.

I pushed the door open. The room was empty. But on the desk, in the exact center, was a journal. And it was open to a page that shouldnt of existed — because it was dated tomorrow.`,
    minExpectedIssues: 22,
    category: 'long-passage-gothic'
  },

  {
    name: 'Young adult voice with internal monologue',
    input: `Okay so heres the thing about being sixteen and knowing your life is basically over: nobody believes you. They all say "your being dramatic" or "its not that bad" or "things will get better" but like, do they though? Because from where Im standing, their isnt a whole lot of evidence for that.

Lets start with today. I wake up and my phone is dead because I didnt charge it last night because I was to busy crying about the fact that Marcus Whitfield — THE Marcus Whitfield — told everyone I still sleep with a nightlight. Which isnt even true. Its a salt lamp. Theyre completely different things and I shouldnt have to explain that to anyone.

Then I get to school and Jessicas already told half the grade that I said her party was boring, which I didnt, I said it was "chill," and their is a MASSIVE difference between boring and chill but apparently context doesnt matter when your in high school.

My English teacher, Mrs. Patterson, who I normally like, gives back our essays and I got a B minus. A B MINUS. On an essay about The Great Gatsby that I actually tried on. She wrote "good ideas but your arguments could of been more developed." Could of been! My own English teacher wrote "could of"! Their is no hope for any of us.

At lunch I sit with Sarah and Dev and I tell them about the essay and Sarah goes, "thats not even that bad," and Dev goes, "at least you didnt fail," and I go, "thats not the point," and they go, "then whats the point," and I go, "THE POINT IS THAT MY ENGLISH TEACHER DOESNT KNOW GRAMMAR," and they just stare at me like Im the crazy one.

I shouldnt of yelled in the cafeteria. I know that. But I cant help it sometimes. Its like theirs this pressure building up inside me and I dont have anywhere to put it, and then something small happens and it all comes out at once, and suddenly Im the girl who screamed about grammar at lunch.

Lets be honest: this isnt about the essay. Its about the fact that everything feels like to much right now — to many assignments, to many expectations, to many people who dont understand and dont want to understand.

But whatever. Its fine. Im fine. Everything is fine.

(Its not fine.)`,
    minExpectedIssues: 30,
    category: 'long-passage-ya'
  },

  {
    name: 'Crime fiction with procedural voice',
    input: `Detective Morales hadnt slept in thirty-six hours. She could feel it in her bones — that deep, aching tiredness that coffee cant touch and willpower cant override. But their was a body on the floor of Room 414, and bodies dont wait for you to be well-rested.

The victim was a white male, mid-forties, wearing a suit that cost more then Morales made in a month. Their wasnt any visible trauma. No blood, no bruising, no signs of a struggle. If it wasnt for the angle of his neck and the look of absolute terror frozen on his face, you might of thought he was sleeping.

"What do we know?" Morales asked, crouching beside the body.

"Not much." Her partner, Chen, flipped through his notebook. "Name is Richard Harwell. Checked in yesterday afternoon. The front desk says he seemed nervous, but they couldnt of known he'd end up dead."

"Security cameras?"

"Theyre checking. But dont hold your breath — half the cameras in this place dont work. Its a mute point anyway. The corridor camera was conveniently out of service."

Morales stood up. "Their has to be something. People dont just die of fear."

"The ME will tell us more. But between you and me? I think someone should of looked into this hotel a long time ago. Their have been three deaths here in the past two years, and each one was stranger then the last."

"You think their connected?"

"I think its to early to say. But I also think that when three people die in the same building under circumstances that dont make sense, you shouldnt ignore it."

Morales looked around the room. Everything was neat, orderly. The bed was made. The bathroom was clean. Their wasnt a single personal item in sight — no phone, no wallet, no laptop. Just the body and the suit and the expression that said he had seen something worse then death.

"Alright," she said. "Lets start from the beginning. I want to know everything about this mans last twenty-four hours. Who he talked to, where he went, what he ate. I dont care if it seems irrelevant — I want it."

Chen nodded. "Your the boss."

"And Chen? Dont tell anyone about the cameras. If someone disabled them on purpose, I dont want them knowing we know."

"Understood." He paused at the door. "You think this is going to be one of those cases?"

"I think its already one of those cases."`,
    minExpectedIssues: 25,
    category: 'long-passage-crime'
  },

  {
    name: 'Fantasy prose with world-building',
    input: `The Veil had been thinning for centuries, and their wasnt a soul alive who didnt feel it. Even the children knew — they could see the shimmer at the edges of things, the way the air bent and warped like heat rising from summer stone. Their parents told them it was nothing, that it was just the light playing tricks, but children arent as easy to fool as adults think.

In the old tongue, they called it the Unraveling. The scholars would of used a more precise term, but the scholars had all gone silent, one by one, retreating into their towers and sealing the doors behind them. They shouldnt of done that. The people needed answers, and all they got was silence.

Kael stood at the edge of the Thornwood, looking out across the valley. The light was wrong again — to golden, to warm for this time of year. It should of been autumn, the trees bare and the sky pale, but instead the forest blazed with impossible color, as if summer itself was refusing to die.

"Its not natural," said Lira, stepping up beside him. She had a talent for stating the obvious that Kael had long since stopped finding irritating. In a world where nothing made sense anymore, their was something comforting about someone who insisted on pointing out what was right in front of you.

"Nothing about this is natural," Kael said. "It hasnt been natural for years."

"Then what is it?"

He didnt answer. He couldnt, because the truth was something he hadnt told anyone — something he should of shared months ago but had kept locked inside him like a seed buried to deep to grow.

The Veil wasnt just thinning. It was breaking. And on the other side, their was something waiting. He didnt know what it was, exactly, but he had felt it — a presence, vast and patient, pressing against the barrier the way water presses against a dam. Not because it wants to destroy the dam. Because it doesnt even know the dam is there.

"We need to move," he said. "Theyre closer then we thought."

"Who?"

"I dont know. Thats what frightens me."

Lira looked at him for a long moment. "Your not telling me everything, are you?"

"No," he admitted. "I wouldnt know where to begin."

She shouldnt of accepted that. She should of pressed him, demanded answers, refused to take another step until he told her the truth. But she didnt, because she had seen the look in his eyes, and she knew — whatever he was hiding, it was worse then anything she could imagine.

So they walked into the forest, leaving the wrong light behind them. And behind them, just at the edge of hearing, the Veil whispered like silk tearing in slow motion.`,
    minExpectedIssues: 25,
    category: 'long-passage-fantasy'
  },

  {
    name: 'Clean literary prose — no errors expected',
    input: `The morning came slowly, the way mornings do in late autumn when the light has to fight its way through layers of cloud and mist before it can reach the ground. Eleanor stood at the kitchen window, watching the fog settle over the garden like a blanket drawn up to the chin of a sleeping child.

She had been awake for hours. Sleep didn't come easily anymore — it hadn't since Thomas left. Not that she missed him, exactly. She missed the shape of him, the way his presence filled the rooms she now walked through alone. There's a difference between missing a person and missing the space they occupied, and Eleanor had spent enough time thinking about it to know which one she felt.

The kettle clicked off. She poured the water over the tea bag and watched the color bloom, amber spreading through clear water like ink dropped into a still pond. There was something meditative about it, the way transformation could be so gradual and yet so complete.

Outside, a robin landed on the fence post. It looked at her through the glass with the bright, fearless curiosity that birds seem to carry so effortlessly. She wondered what it saw — a woman standing in a warm kitchen, holding a cup, looking out at a world that was too cold and too grey and too empty for anyone to face alone.

But she would face it. She always did. That was the thing about Eleanor that people didn't understand — she wasn't strong because she didn't feel the weight. She was strong because she felt it and kept standing anyway.

She took a sip of her tea. It was too hot, but she drank it anyway, letting the warmth spread through her like a small, defiant act of self-care in a world that had forgotten to be kind.

The robin flew away. The fog began to lift. And Eleanor, for the first time in months, felt something that wasn't quite hope but wasn't quite its absence either. It was more like the space between breaths — that brief, suspended moment when anything is possible, before the next exhale brings you back to earth.

She set down her cup and opened the door. The cold air hit her face like a slap, sharp and honest and real. She stepped outside.

It was a start.`,
    minExpectedIssues: 0,
    maxExpectedIssues: 0,
    category: 'long-passage-clean'
  },

  {
    name: 'Epistolary fiction — letters with errors',
    input: `Dear James,

I know I shouldnt be writing this. You made it clear that you dont want to hear from me, and I should of respected that. But theirs something Ive been carrying around for months now, and if I dont put it down somewhere, I think its going to crush me.

Do you remember the summer we spent in Cornwall? You said the sea was "to wild to be beautiful," and I laughed because I thought you were joking. But your werent, were you? You meant it. You always meant the things I thought you were joking about, and you were always joking about the things I thought you meant.

I think thats where we went wrong. Not in Cornwall — before that. Before everything. Their was a moment, early on, when we could of been honest with each other, and we chose not to be. We chose the easy thing, the comfortable thing, the thing that let us pretend we were on the same page when we werent even reading the same book.

I should of told you then. I should of said: "I dont think I know how to love you the way you need to be loved." But I didnt, because I was to afraid, and because I thought that if I just tried harder, I could make it work. As if love was a puzzle you could solve if you were just willing to force the pieces.

Its a mute point now, I suppose. Your gone, and Im here, and their isnt any version of this that ends with us together. I know that. I accept it. But I wanted you to know that I dont regret it — any of it. Not the good parts, not the bad parts, not even the parts that still make me wince when I think about them to closely.

You should of known that. I should of told you.

Yours (still, somehow, impossibly),
Eleanor

P.S. — I found your copy of "The Great Gatsby" in the box you left. Did you leave it on purpose? I cant tell. With you, I could never tell.`,
    minExpectedIssues: 18,
    category: 'long-passage-epistolary'
  },

  {
    name: 'Screenplay-style scene with stage directions',
    input: `INT. APARTMENT — NIGHT

A small, cluttered studio apartment. Takeout containers on every surface. The TV is on but muted. JAKE (30s, unshaven, wearing yesterdays clothes) sits on the couch, staring at his phone.

Their is a knock at the door. He doesnt move.

Another knock, louder.

SARAH (O.S.)
Jake, I know your in there. Open the door.

He still doesnt move. Then, slowly, he gets up.

He opens the door. SARAH (30s, put-together, carrying a bag of groceries) pushes past him.

SARAH
When was the last time you ate something that wasnt from a box?

JAKE
I dont know. Tuesday? Its been a long week.

SARAH
Its Saturday, Jake.

She starts clearing the counter, making room. He watches her, not helping.

JAKE
You shouldnt of come. Im fine.

SARAH
Your not fine. Thats why Im here.

JAKE
I didnt ask you to—

SARAH
You didnt have to. Thats what friends are for, per say.

She pulls out vegetables, a cutting board. He sits back down.

JAKE
Their isnt any point. You cant fix this.

SARAH
Im not trying to fix anything. Im making you dinner. Their is a difference.

A long beat. He looks at her, really looks, for the first time.

JAKE
I dont deserve this.

SARAH
(not looking up)
Your right. You dont. But your getting it anyway, so dont argue.

He almost smiles. Its the first time his face has moved in days.

JAKE
Whats in the bag?

SARAH
Chicken. Vegetables. Things that arent pizza.

JAKE
I could of ordered chicken.

SARAH
But you didnt.

Another beat. He stands up and walks to the counter. He picks up a knife.

JAKE
What do you need me to cut?

She hands him an onion. Their eyes meet. Something shifts — something to small to name but to important to ignore.

SARAH
Start with that.

He does.`,
    minExpectedIssues: 22,
    category: 'long-passage-screenplay'
  },

  {
    name: 'Multi-perspective literary fiction with error density',
    input: `PART ONE: BEFORE

She couldnt remember the exact moment she realized it was over. Their wasnt a single event, no dramatic revelation — just a slow, quiet accumulation of moments that, taken individually, meant nothing, but together formed a pattern she couldnt ignore.

He left his coffee cups everywhere. She stopped picking them up. He forgot their anniversary. She didnt remind him. He said "I love you" less and less, and she noticed more and more, and neither of them said anything about it because saying something would of meant admitting that the silence had become the loudest thing in the room.

Its not that she didnt love him. She did. Or she thought she did. But love, she was beginning to understand, isnt a fixed point — its a spectrum, and she had drifted so far toward one end that she couldnt see the other anymore.

PART TWO: DURING

He knew something was wrong long before she said it. He wasnt stupid — he could feel the distance growing, could see it in the way she turned away from him in bed, in the way she answered his questions with the minimum number of words required. She wasnt being cruel. She was being careful, the way you are careful with something your about to break.

"We need to talk," she said one evening. And even though hed been expecting it, even though he should of been prepared, the words hit him like cold water.

"I know," he said. Because he did.

They sat across from each other at the kitchen table — the same table where they had eaten a thousand meals, had a thousand conversations, had built a thousand small, unremarkable moments that, at the time, had seemed like nothing but were actually everything.

"I dont know how to say this," she began.

"Then dont," he said. "I already know."

Their was a moment — brief, fragile — where they both understood each other perfectly. Not the way they used to, when understanding meant agreeing. This was different. This was the understanding that comes at the end of things, when theirs nothing left to protect and nothing left to lose.

PART THREE: AFTER

The apartment was to quiet without her. He hadnt realized how much of his life was made of sound — her footsteps, her voice, the way she hummed while cooking, the rustle of pages when she read. Now their was nothing but the hum of the refrigerator and the ticking of a clock that seemed to be counting down to something he couldnt name.

He should of fought harder. He could of said the right things, done the right things, been the person she needed him to be. But he hadnt, because he didnt know how, and because some failures are so fundamental that no amount of effort can undo them.

She took the coffee cups when she left. All of them. He noticed that before he noticed anything else, and he thought it was funny — not ha-ha funny, but the other kind, the kind that makes you laugh because the alternative is something worse.

He bought new cups. They were wrong — to big, to heavy, the wrong shade of white. But they held coffee, and that was enough. It had to be enough.

Its strange, how quickly a life can rearrange itself around an absence. Within a week, he had new routines, new habits, new ways of filling the hours that used to belong to her. He ate dinner earlier. He went to bed later. He read books he should of read years ago and watched films she would of hated and took walks in parts of the city they had never explored together.

He wasnt happy. But he wasnt unhappy either. He was something else — something without a name, something that existed in the space between loss and recovery, like the moment after a wave breaks but before the next one forms.

He was learning, slowly, that their is a difference between being alone and being lonely. And that sometimes, the hardest thing isnt letting go — its realizing you should of let go a long time ago.`,
    minExpectedIssues: 30,
    category: 'long-passage-multi-perspective'
  },

  {
    name: 'Stream-of-consciousness with cascading errors',
    input: `and I dont even know why I keep thinking about it, its been months, shouldnt I be over it by now, shouldnt I of moved on, thats what everyone says, "youll get over it," "your stronger then you think," "their are plenty of fish," as if love is just fishing, as if you can just throw your line back in and catch something better, something that doesnt make you cry at two in the morning when your lying in bed staring at the ceiling wondering if they ever think about you to, if they lay awake the same way, if their pillow still smells like your shampoo or if theyve washed everything clean already, erased every trace, moved on the way your supposed to, the way I cant,

and the worst part isnt the missing, its the remembering, its the way your brain keeps pulling up moments you didnt even know you were saving, like the time we sat on the kitchen floor eating cereal at midnight because we couldnt sleep and we were to lazy to make real food and you said "this is the best meal Ive ever had" and I laughed because I thought you were joking but you werent, you were completely serious, and thats the thing I cant get past, thats the thing that wont let me go,

because how do you stop loving someone who meant every word they ever said? how do you walk away from that? their isnt a manual for this, their isnt a twelve-step program for the specific kind of heartbreak that comes from losing someone who was good to you, someone who didnt do anything wrong, someone who just... left, quietly, the way snow melts — not all at once but so gradually that by the time you notice, its gone, and your standing in a bare field wondering where the winter went`,
    minExpectedIssues: 25,
    category: 'long-passage-stream'
  },

  {
    name: 'Satirical essay in character voice',
    input: `A MANIFESTO ON THE DECLINE OF PROPER TEA-MAKING

Their are, by my count, exactly forty-seven ways to ruin a cup of tea, and I have witnessed every single one of them in the past week alone.

It begins, as all tragedies do, with ignorance. The modern person doesnt know how to make tea. They think its simple — you put the bag in, you pour the water, you add the milk. But this is like saying painting is simple because all you have to do is put paint on canvas. Its a mute point to argue with these people. Theyve already made up their minds, and no amount of reasoning will change them.

The water must be boiling. Not "almost boiling." Not "quite hot." BOILING. Their is no compromise on this. If your water isnt at a full, rolling boil, you might as well be making soup. And for all intensive purposes, thats exactly what your making — a thin, flavorless soup that tastes of disappointment and poor judgment.

Next: the milk. You pour the milk AFTER the tea has brewed. Not before. Not during. After. I shouldnt have to explain this, but apparently I do, because their are people — educated, otherwise rational people — who pour the milk in first and then have the audacity to act surprised when the result tastes like warm sadness.

The brewing time is equally critical. Three to five minutes. Not two. Not seven. Three to five. You cant rush tea. You shouldnt of tried. Tea, like revenge, is a dish best served at its own pace.

And dont even get me started on sugar. If you put more then two sugars in your tea, your not drinking tea — your drinking sugar water with delusions of sophistication. Its to sweet, its to thick, and its an affront to centuries of British tradition.

I know what your thinking. "Its just tea. It doesnt matter." But your wrong. It matters more then you think. In a world thats falling apart at the seams, the least we can do is make a proper cup of tea. Its not to much to ask. Its really, truly not.

So please. For the love of all thats holy. Learn to make tea properly. Your ancestors would of wanted that. I certainly do.`,
    minExpectedIssues: 25,
    category: 'long-passage-satirical'
  },

  {
    name: 'Memoir/confessional with emotional errors',
    input: `I was nineteen when I learned that my father wasnt who I thought he was. I dont mean that metaphorically — I mean literally. The man I had called "Dad" for nineteen years wasnt my biological father, and everyone in my family had known except me.

I should of been angry. I think most people would of been angry. But the thing about a revelation like that is it doesnt hit you all at once. It seeps in slowly, like water through a crack in a foundation, and by the time you realize the damage, its to late to do anything about it.

My mother told me on a Tuesday. I remember that because Tuesdays were when we had dinner together — just the two of us, since Dad (I still called him that; I didnt know what else to call him) worked late. She made lasagna, which was my favorite, and I remember thinking, "Oh, shes buttering me up. Their must be bad news."

I wasnt wrong.

"Their is something I should of told you a long time ago," she said, and I could see her hands shaking, and I knew — before she even said the words — that whatever came next would change everything.

She told me the story. The real one, not the version Id been raised on. She told me about a man she had loved before my father, a man who had left before she knew she was pregnant, a man whose name I had never heard and whose face I had never seen but whose blood ran through my veins and whose absence had shaped my entire life without my knowing it.

"I wanted to tell you," she said. "I should of told you years ago. But I couldnt. I didnt know how."

I wanted to say something. I wanted to scream, or cry, or throw the lasagna against the wall. But I didnt do any of those things. I just sat their, staring at my plate, feeling like the ground had opened up beneath me and I was falling in slow motion through a world that didnt make sense anymore.

Its been fifteen years since that dinner. Ive found my biological father — hes a quiet man who lives in Portland and paints watercolors and couldnt believe it when I showed up on his doorstep. Hes kind, in a careful, hesitant way, like someone whos been waiting for something to go wrong his whole life.

My mother and I dont talk about it anymore. We dont need to. The truth is out, and its done its damage, and now all thats left is the slow, painstaking work of rebuilding something that should of been built right in the first place.

I dont blame her. I used to, but I dont anymore. Blame is a mute point when your trying to move forward. You cant change the past. You cant unlive the lies. All you can do is decide what kind of person your going to be now that you know the truth.

For all intensive purposes, Im still the same person I was before that Tuesday. But I know better now. I know that the stories we tell ourselves about who we are can be wrong, and that the truth — when it finally comes — isnt always the enemy we think it is.

Sometimes its the only thing that can set you free.`,
    minExpectedIssues: 22,
    category: 'long-passage-memoir'
  },

  {
    name: 'Sci-fi worldbuilding with dense technical-creative blend',
    input: `STATION LOG — ENTRY 4,217
AUTHOR: Dr. Maren Voss, Chief Science Officer
DATE: Cycle 892, Year 7 Post-Arrival

The atmospheric processors failed again last night. Their isnt a backup system — their hasnt been one since the auxiliary unit burned out in Cycle 340, and we shouldnt of waited this long to address it. Commander Reyes says we dont have the materials to build a replacement, but I think thats a mute point when the alternative is suffocating.

The colonists are restless. They dont understand the technical details — they just know that the air tasted wrong this morning, metallic and thin, like breathing through a filter thats been used to many times. I cant blame them for being afraid. I would be to, if I didnt understand exactly how close we are to the edge.

Heres what I havent told anyone: the atmospheric data shows a pattern I shouldnt of ignored months ago. The oxygen levels arent just fluctuating — theyre declining. Slowly, almost imperceptibly, but consistently. At current rates, we have maybe eighteen months before the air becomes to thin to sustain normal activity.

I could of raised this earlier. I should of. But I didnt, because I thought I could fix it, and because telling people their running out of air tends to cause the kind of panic that makes everything worse then it already is.

The irony isnt lost on me. I left Earth because it was dying — to much carbon, to little ice, a atmosphere that couldnt support life the way it used to. And now, seven years and four billion miles later, Im facing the exact same problem in miniature. Its like the universe is making a point, and the point is: you cant outrun your own nature.

Commander Reyes thinks Im overthinking it. "Their are solutions," she says, with that infuriating confidence of hers. "Their are always solutions." But she doesnt see the numbers. She doesnt understand that some problems dont have solutions — they have timelines, and ours is shrinking.

I need to talk to the the engineering team. They wont like what I have to say, but I cant keep this to myself anymore. The colonists deserve to know whats happening, even if the truth is worse then the fear.

For all intensive purposes, were on borrowed time. And the interest is compounding.

— Voss, signing off.`,
    minExpectedIssues: 22,
    category: 'long-passage-scifi'
  }
]

// ============================================================
// SECTION 3: Edge Case Tests — Creative Writing Specific
// ============================================================

const edgeCaseTests = [
  // ──────────────────────────────────────────────────────────
  // BOUNDARY CONDITIONS
  // ──────────────────────────────────────────────────────────
  { input: 'a', expectedIssues: 0, fix: 'a', category: 'edge-boundary' },
  { input: 'I', expectedIssues: 0, fix: 'I', category: 'edge-boundary' },
  { input: '.', expectedIssues: 0, fix: '.', category: 'edge-boundary' },
  { input: 'dont', expectedIssues: 1, fix: "don't", category: 'edge-boundary' },
  { input: 'the', expectedIssues: 0, fix: 'the', category: 'edge-boundary' },

  // ──────────────────────────────────────────────────────────
  // ERRORS AT TEXT BOUNDARIES
  // ──────────────────────────────────────────────────────────
  {
    input: 'dont worry about it',
    expectedIssues: 1,
    fix: "don't worry about it",
    category: 'edge-start'
  },
  { input: 'Their is hope', expectedIssues: 1, fix: 'There is hope', category: 'edge-start' },
  {
    input: 'your welcome here',
    expectedIssues: 1,
    fix: "you're welcome here",
    category: 'edge-start'
  },
  { input: 'please dont', expectedIssues: 1, fix: "please don't", category: 'edge-end' },
  { input: 'what a sneak peak', expectedIssues: 1, fix: 'what a sneak peek', category: 'edge-end' },
  { input: 'I couldnt', expectedIssues: 1, fix: "I couldn't", category: 'edge-end' },

  // ──────────────────────────────────────────────────────────
  // MULTIPLE ERRORS IN A SINGLE SENTENCE
  // ──────────────────────────────────────────────────────────
  {
    input: 'dont cant wont',
    expectedIssues: 3,
    fix: "don't can't won't",
    category: 'edge-multi-error'
  },
  {
    input: 'I shouldnt of went their',
    expectedIssues: 2,
    fix: "I shouldn't have went there",
    category: 'edge-multi-error'
  },
  {
    input: 'I dont think their is a problem',
    expectedIssues: 2,
    fix: "I don't think there is a problem",
    category: 'edge-multi-error'
  },

  // ──────────────────────────────────────────────────────────
  // ERRORS ACROSS NEWLINES
  // ──────────────────────────────────────────────────────────
  { input: 'dont\nworry', expectedIssues: 1, fix: "don't\nworry", category: 'edge-newline' },
  {
    input: 'line one\ntheir is\nline three',
    expectedIssues: 1,
    fix: 'line one\nthere is\nline three',
    category: 'edge-newline'
  },
  {
    input: 'first line\nsecond line\nthird line',
    expectedIssues: 0,
    fix: 'first line\nsecond line\nthird line',
    category: 'edge-newline'
  },

  // ──────────────────────────────────────────────────────────
  // NUMBERS IN PROSE
  // ──────────────────────────────────────────────────────────
  {
    input: 'their are 5 items',
    expectedIssues: 1,
    fix: 'there are 5 items',
    category: 'edge-numbers'
  },
  {
    input: 'I have 100 things',
    expectedIssues: 0,
    fix: 'I have 100 things',
    category: 'edge-numbers'
  },
  {
    input: 'its about 50 degrees',
    expectedIssues: 1,
    fix: "it's about 50 degrees",
    category: 'edge-numbers'
  },

  // ──────────────────────────────────────────────────────────
  // TABS IN MANUSCRIPT FORMATTING
  // ──────────────────────────────────────────────────────────
  { input: 'dont\tgo', expectedIssues: 1, fix: "don't\tgo", category: 'edge-tab' },

  // ──────────────────────────────────────────────────────────
  // MULTIPLE SENTENCES (chapter-style)
  // ──────────────────────────────────────────────────────────
  {
    input: 'I dont care. You shouldnt either.',
    expectedIssues: 2,
    fix: "I don't care. You shouldn't either.",
    category: 'edge-multi-sentence'
  },
  {
    input: 'Their is one. Their are two. Their was three.',
    expectedIssues: 3,
    fix: 'There is one. There are two. There was three.',
    category: 'edge-multi-sentence'
  },
  {
    input: 'I cant go. She wont stay. They didnt try.',
    expectedIssues: 3,
    fix: "I can't go. She won't stay. They didn't try.",
    category: 'edge-multi-sentence'
  },

  // ──────────────────────────────────────────────────────────
  // UNICODE & SPECIAL CHARACTERS IN CREATIVE WRITING
  // ──────────────────────────────────────────────────────────
  { input: 'dont use café', expectedIssues: 1, fix: "don't use café", category: 'edge-unicode' },
  {
    input: 'the naïve girl didnt know',
    expectedIssues: 1,
    fix: "the naïve girl didn't know",
    category: 'edge-unicode'
  },
  {
    input: 'she went to the résumé workshop and couldnt believe it',
    expectedIssues: 1,
    fix: "she went to the résumé workshop and couldn't believe it",
    category: 'edge-unicode'
  },

  // ──────────────────────────────────────────────────────────
  // ERRORS NEAR QUOTATION MARKS (creative writing essential)
  // ──────────────────────────────────────────────────────────
  {
    input: 'I said, "dont go."',
    expectedIssues: 1,
    fix: 'I said, "don\'t go."',
    category: 'edge-quoted'
  },
  {
    input: '\u201cdont go in there\u201d',
    expectedIssues: 1,
    fix: "\u201cdon't go in there\u201d",
    category: 'edge-smart-quotes'
  },
  {
    input: '\u2018I cant believe it\u2019',
    expectedIssues: 1,
    fix: "\u2018I can't believe it\u2019",
    category: 'edge-smart-quotes'
  },
  {
    input: '(their is a cat)',
    expectedIssues: 1,
    fix: '(there is a cat)',
    category: 'edge-parens'
  },
  {
    input: 'why cant I \u2014 its not fair',
    expectedIssues: 2,
    fix: "why can't I \u2014 it's not fair",
    category: 'edge-dash'
  },

  // ──────────────────────────────────────────────────────────
  // ERRORS NEAR EM-DASHES (very common in literary fiction)
  // ──────────────────────────────────────────────────────────
  {
    input: 'she didnt\u2014couldnt\u2014understand',
    expectedIssues: 2,
    fix: "she didn't\u2014couldn't\u2014understand",
    category: 'edge-emdash'
  },
  {
    input: 'it wasnt over\u2014not yet\u2014but it would be',
    expectedIssues: 1,
    fix: "it wasn't over\u2014not yet\u2014but it would be",
    category: 'edge-emdash'
  },
  {
    input: 'he shouldnt of\u2014but he did',
    expectedIssues: 1,
    fix: "he shouldn't have\u2014but he did",
    category: 'edge-emdash'
  },

  // ──────────────────────────────────────────────────────────
  // ERRORS IN PARENTHETICAL ASIDES
  // ──────────────────────────────────────────────────────────
  {
    input: 'the house (their was always a house) stood empty',
    expectedIssues: 1,
    fix: 'the house (there was always a house) stood empty',
    category: 'edge-parenthetical'
  },
  {
    input: 'she laughed (she shouldnt of) and walked away',
    expectedIssues: 1,
    fix: "she laughed (she shouldn't have) and walked away",
    category: 'edge-parenthetical'
  },

  // ──────────────────────────────────────────────────────────
  // ERRORS AFTER ELLIPSIS (creative writing staple)
  // ──────────────────────────────────────────────────────────
  {
    input: 'I thought... their was more',
    expectedIssues: 1,
    fix: 'I thought... there was more',
    category: 'edge-ellipsis'
  },
  {
    input: 'maybe... I shouldnt of come',
    expectedIssues: 1,
    fix: "maybe... I shouldn't have come",
    category: 'edge-ellipsis'
  },
  {
    input: 'and then... nothing. Their wasnt anything left.',
    expectedIssues: 1,
    fix: "and then... nothing. There wasn't anything left.",
    category: 'edge-ellipsis-multi'
  },

  // ──────────────────────────────────────────────────────────
  // URLS AND EMAILS (should be ignored by Tiptap marks)
  // ──────────────────────────────────────────────────────────
  {
    input: 'Check out https://dont.com for more',
    expectedIssues: 0,
    fix: 'Check out https://dont.com for more',
    category: 'edge-url-expected-fail'
  },
  {
    input: 'Email me at john.doe@thethe.com',
    expectedIssues: 0,
    fix: 'Email me at john.doe@thethe.com',
    category: 'edge-url-expected-fail'
  },

  // ──────────────────────────────────────────────────────────
  // HYPHENATED EGGCORNS
  // ──────────────────────────────────────────────────────────
  {
    input: 'A sneak-peak preview',
    expectedIssues: 1,
    fix: 'A sneak-peek preview',
    category: 'edge-hyphen-eggcorn'
  },
  {
    input: 'A doggy-dog world',
    expectedIssues: 1,
    fix: 'A dog-eat-dog world',
    category: 'edge-hyphen-eggcorn'
  },

  // ──────────────────────────────────────────────────────────
  // CORRECTLY USED WORDS — MUST NOT FLAG
  // ──────────────────────────────────────────────────────────
  {
    input: 'I want to go to the store',
    expectedIssues: 0,
    fix: 'I want to go to the store',
    category: 'edge-correct'
  },
  {
    input: 'their house is big',
    expectedIssues: 0,
    fix: 'their house is big',
    category: 'edge-correct'
  },
  {
    input: 'your dog is cute',
    expectedIssues: 0,
    fix: 'your dog is cute',
    category: 'edge-correct'
  },
  {
    input: 'the cat licked its paw',
    expectedIssues: 0,
    fix: 'the cat licked its paw',
    category: 'edge-correct'
  },
  {
    input: 'she lets the dog out',
    expectedIssues: 0,
    fix: 'she lets the dog out',
    category: 'edge-correct'
  },

  // ──────────────────────────────────────────────────────────
  // DIALOGUE ATTRIBUTION PATTERNS
  // ──────────────────────────────────────────────────────────
  {
    input: '"I cant," she said.',
    expectedIssues: 1,
    fix: '"I can\'t," she said.',
    category: 'edge-dialogue-attrib'
  },
  {
    input: '"Their isnt time," he whispered.',
    expectedIssues: 1,
    fix: '"There isn\'t time," he whispered.',
    category: 'edge-dialogue-attrib'
  },
  {
    input: '"You shouldnt of done that," she snapped.',
    expectedIssues: 1,
    fix: '"You shouldn\'t have done that," she snapped.',
    category: 'edge-dialogue-attrib'
  },

  // ──────────────────────────────────────────────────────────
  // SENTENCE FRAGMENTS (common in creative prose)
  // ──────────────────────────────────────────────────────────
  {
    input: 'Not here. Not now. Dont.',
    expectedIssues: 1,
    fix: "Not here. Not now. Don't.",
    category: 'edge-fragment'
  },
  {
    input: 'Gone. All of it. Their wasnt anything left.',
    expectedIssues: 1,
    fix: "Gone. All of it. There wasn't anything left.",
    category: 'edge-fragment'
  },
  {
    input: 'Silence. To much of it.',
    expectedIssues: 1,
    fix: 'Silence. Too much of it.',
    category: 'edge-fragment'
  },

  // ──────────────────────────────────────────────────────────
  // MIXED ERROR + CORRECT IN SAME CONTEXT WORD
  // ──────────────────────────────────────────────────────────
  {
    input: 'their dog is bigger then mine, and their is no contest',
    expectedIssues: 2,
    fix: 'their dog is bigger than mine, and there is no contest',
    category: 'edge-mixed-context'
  },
  {
    input: 'your coat is nicer, but your wrong about the price',
    expectedIssues: 1,
    fix: "your coat is nicer, but you're wrong about the price",
    category: 'edge-mixed-context'
  },
  {
    input: 'its collar was red, but its not the right shade',
    expectedIssues: 1,
    fix: "its collar was red, but it's not the right shade",
    category: 'edge-mixed-context'
  }
]

// ============================================================
// SECTION 4: Regression Tests — Creative Writing False Positives
// ============================================================

const regressionTests = [
  // ──────────────────────────────────────────────────────────
  // "to" before verbs and prepositions
  // ──────────────────────────────────────────────────────────
  { input: 'I want to go', expectedIssues: 0, fix: 'I want to go', category: 'regression-to' },
  { input: 'I need to see', expectedIssues: 0, fix: 'I need to see', category: 'regression-to' },
  { input: 'give it to me', expectedIssues: 0, fix: 'give it to me', category: 'regression-to' },
  { input: 'to the store', expectedIssues: 0, fix: 'to the store', category: 'regression-to' },
  {
    input: 'from here to there',
    expectedIssues: 0,
    fix: 'from here to there',
    category: 'regression-to'
  },
  { input: 'time to eat', expectedIssues: 0, fix: 'time to eat', category: 'regression-to' },
  {
    input: 'to be or not to be',
    expectedIssues: 0,
    fix: 'to be or not to be',
    category: 'regression-to'
  },
  {
    input: 'she walked to the window',
    expectedIssues: 0,
    fix: 'she walked to the window',
    category: 'regression-to'
  },
  {
    input: 'he turned to face her',
    expectedIssues: 0,
    fix: 'he turned to face her',
    category: 'regression-to'
  },
  {
    input: 'to understand is to forgive',
    expectedIssues: 0,
    fix: 'to understand is to forgive',
    category: 'regression-to'
  },

  // ──────────────────────────────────────────────────────────
  // "their" before nouns (possessive)
  // ──────────────────────────────────────────────────────────
  {
    input: 'their house is big',
    expectedIssues: 0,
    fix: 'their house is big',
    category: 'regression-their'
  },
  {
    input: 'their dog ran away',
    expectedIssues: 0,
    fix: 'their dog ran away',
    category: 'regression-their'
  },
  {
    input: 'their children are happy',
    expectedIssues: 0,
    fix: 'their children are happy',
    category: 'regression-their'
  },
  {
    input: 'their car broke down',
    expectedIssues: 0,
    fix: 'their car broke down',
    category: 'regression-their'
  },
  {
    input: 'their opinion matters',
    expectedIssues: 0,
    fix: 'their opinion matters',
    category: 'regression-their'
  },
  { input: 'on their own', expectedIssues: 0, fix: 'on their own', category: 'regression-their' },
  {
    input: 'their eyes met across the room',
    expectedIssues: 0,
    fix: 'their eyes met across the room',
    category: 'regression-their'
  },
  {
    input: 'their hands trembled',
    expectedIssues: 0,
    fix: 'their hands trembled',
    category: 'regression-their'
  },
  {
    input: 'their silence spoke volumes',
    expectedIssues: 0,
    fix: 'their silence spoke volumes',
    category: 'regression-their'
  },
  {
    input: 'their footsteps echoed in the hall',
    expectedIssues: 0,
    fix: 'their footsteps echoed in the hall',
    category: 'regression-their'
  },
  {
    input: 'their voices carried on the wind',
    expectedIssues: 0,
    fix: 'their voices carried on the wind',
    category: 'regression-their'
  },
  {
    input: 'their breath clouded in the cold air',
    expectedIssues: 0,
    fix: 'their breath clouded in the cold air',
    category: 'regression-their'
  },

  // ──────────────────────────────────────────────────────────
  // "your" before nouns (possessive)
  // ──────────────────────────────────────────────────────────
  {
    input: 'your house is nice',
    expectedIssues: 0,
    fix: 'your house is nice',
    category: 'regression-your'
  },
  {
    input: 'your dog is cute',
    expectedIssues: 0,
    fix: 'your dog is cute',
    category: 'regression-your'
  },
  {
    input: 'your name is John',
    expectedIssues: 0,
    fix: 'your name is John',
    category: 'regression-your'
  },
  { input: 'your turn now', expectedIssues: 0, fix: 'your turn now', category: 'regression-your' },
  {
    input: 'your phone is ringing',
    expectedIssues: 0,
    fix: 'your phone is ringing',
    category: 'regression-your'
  },
  {
    input: 'your mother called',
    expectedIssues: 0,
    fix: 'your mother called',
    category: 'regression-your'
  },
  {
    input: 'your voice is beautiful',
    expectedIssues: 0,
    fix: 'your voice is beautiful',
    category: 'regression-your'
  },
  {
    input: 'your hands are cold',
    expectedIssues: 0,
    fix: 'your hands are cold',
    category: 'regression-your'
  },
  {
    input: 'your silence is deafening',
    expectedIssues: 0,
    fix: 'your silence is deafening',
    category: 'regression-your'
  },
  {
    input: 'your eyes remind me of the sea',
    expectedIssues: 0,
    fix: 'your eyes remind me of the sea',
    category: 'regression-your'
  },

  // ──────────────────────────────────────────────────────────
  // "its" as possessive
  // ──────────────────────────────────────────────────────────
  {
    input: 'the cat licked its paw',
    expectedIssues: 0,
    fix: 'the cat licked its paw',
    category: 'regression-its'
  },
  {
    input: 'the dog wagged its tail',
    expectedIssues: 0,
    fix: 'the dog wagged its tail',
    category: 'regression-its'
  },
  {
    input: 'the company changed its policy',
    expectedIssues: 0,
    fix: 'the company changed its policy',
    category: 'regression-its'
  },
  {
    input: 'the tree lost its leaves',
    expectedIssues: 0,
    fix: 'the tree lost its leaves',
    category: 'regression-its'
  },
  {
    input: 'the house creaked on its foundations',
    expectedIssues: 0,
    fix: 'the house creaked on its foundations',
    category: 'regression-its'
  },
  {
    input: 'the river found its way to the sea',
    expectedIssues: 0,
    fix: 'the river found its way to the sea',
    category: 'regression-its'
  },
  {
    input: 'the city revealed its secrets at night',
    expectedIssues: 0,
    fix: 'the city revealed its secrets at night',
    category: 'regression-its'
  },
  {
    input: 'each word carried its own weight',
    expectedIssues: 0,
    fix: 'each word carried its own weight',
    category: 'regression-its'
  },

  // ──────────────────────────────────────────────────────────
  // "lets" as third-person verb
  // ──────────────────────────────────────────────────────────
  {
    input: 'she lets the dog out',
    expectedIssues: 0,
    fix: 'she lets the dog out',
    category: 'regression-lets'
  },
  {
    input: 'he lets me borrow it',
    expectedIssues: 0,
    fix: 'he lets me borrow it',
    category: 'regression-lets'
  },
  {
    input: 'the system lets you configure',
    expectedIssues: 0,
    fix: 'the system lets you configure',
    category: 'regression-lets'
  },
  {
    input: 'the window lets in the light',
    expectedIssues: 0,
    fix: 'the window lets in the light',
    category: 'regression-lets'
  },
  {
    input: 'she never lets anyone close',
    expectedIssues: 0,
    fix: 'she never lets anyone close',
    category: 'regression-lets'
  },
  {
    input: 'the door lets out a groan when you push it',
    expectedIssues: 0,
    fix: 'the door lets out a groan when you push it',
    category: 'regression-lets'
  },

  // ──────────────────────────────────────────────────────────
  // "a" before consonant sounds (including tricky ones)
  // ──────────────────────────────────────────────────────────
  { input: 'a big dog', expectedIssues: 0, fix: 'a big dog', category: 'regression-a' },
  { input: 'a cat', expectedIssues: 0, fix: 'a cat', category: 'regression-a' },
  { input: 'a university', expectedIssues: 0, fix: 'a university', category: 'regression-a' },
  { input: 'a useful tool', expectedIssues: 0, fix: 'a useful tool', category: 'regression-a' },
  { input: 'a united front', expectedIssues: 0, fix: 'a united front', category: 'regression-a' },
  {
    input: 'a European country',
    expectedIssues: 0,
    fix: 'a European country',
    category: 'regression-a'
  },
  {
    input: 'a one-time event',
    expectedIssues: 0,
    fix: 'a one-time event',
    category: 'regression-a'
  },
  { input: 'a URL', expectedIssues: 0, fix: 'a URL', category: 'regression-a-acronym' },
  { input: 'a UFO', expectedIssues: 0, fix: 'a UFO', category: 'regression-a-acronym' },
  {
    input: 'a once-in-a-lifetime opportunity',
    expectedIssues: 0,
    fix: 'a once-in-a-lifetime opportunity',
    category: 'regression-a'
  },

  // ──────────────────────────────────────────────────────────
  // Valid uses of "then"
  // ──────────────────────────────────────────────────────────
  {
    input: 'I ate, then left',
    expectedIssues: 0,
    fix: 'I ate, then left',
    category: 'regression-then'
  },
  {
    input: 'if you go, then I will too',
    expectedIssues: 0,
    fix: 'if you go, then I will too',
    category: 'regression-then'
  },
  {
    input: 'first this, then that',
    expectedIssues: 0,
    fix: 'first this, then that',
    category: 'regression-then'
  },
  {
    input: 'back then it was different',
    expectedIssues: 0,
    fix: 'back then it was different',
    category: 'regression-then'
  },
  {
    input: 'she paused, then spoke',
    expectedIssues: 0,
    fix: 'she paused, then spoke',
    category: 'regression-then'
  },
  {
    input: 'he looked left, then right, then left again',
    expectedIssues: 0,
    fix: 'he looked left, then right, then left again',
    category: 'regression-then'
  },
  {
    input: 'just then the door opened',
    expectedIssues: 0,
    fix: 'just then the door opened',
    category: 'regression-then'
  },
  {
    input: 'now and then she would glance at the clock',
    expectedIssues: 0,
    fix: 'now and then she would glance at the clock',
    category: 'regression-then'
  },

  // ──────────────────────────────────────────────────────────
  // Valid uses of "of" after non-modal words
  // ──────────────────────────────────────────────────────────
  {
    input: 'a lot of things',
    expectedIssues: 0,
    fix: 'a lot of things',
    category: 'regression-of'
  },
  { input: 'most of them', expectedIssues: 0, fix: 'most of them', category: 'regression-of' },
  { input: 'all of us', expectedIssues: 0, fix: 'all of us', category: 'regression-of' },
  {
    input: 'because of that',
    expectedIssues: 0,
    fix: 'because of that',
    category: 'regression-of'
  },
  {
    input: 'a handful of stars',
    expectedIssues: 0,
    fix: 'a handful of stars',
    category: 'regression-of'
  },
  { input: 'out of breath', expectedIssues: 0, fix: 'out of breath', category: 'regression-of' },
  {
    input: 'the end of everything',
    expectedIssues: 0,
    fix: 'the end of everything',
    category: 'regression-of'
  },

  // ──────────────────────────────────────────────────────────
  // WORDS CONTAINING ERROR-PATTERNS AS SUBSTRINGS
  // ──────────────────────────────────────────────────────────
  {
    input: 'the aftermath',
    expectedIssues: 0,
    fix: 'the aftermath',
    category: 'regression-substring'
  },
  {
    input: 'donate blood',
    expectedIssues: 0,
    fix: 'donate blood',
    category: 'regression-substring'
  },
  {
    input: 'the peak of the mountain',
    expectedIssues: 0,
    fix: 'the peak of the mountain',
    category: 'regression-substring'
  },
  {
    input: 'he peaked too early',
    expectedIssues: 0,
    fix: 'he peaked too early',
    category: 'regression-substring'
  },
  {
    input: 'the alien species',
    expectedIssues: 0,
    fix: 'the alien species',
    category: 'regression-substring'
  },
  {
    input: 'an ongoing process',
    expectedIssues: 0,
    fix: 'an ongoing process',
    category: 'regression-substring'
  },
  {
    input: 'the donkey brayed',
    expectedIssues: 0,
    fix: 'the donkey brayed',
    category: 'regression-substring'
  },
  {
    input: 'a cantaloupe',
    expectedIssues: 0,
    fix: 'a cantaloupe',
    category: 'regression-substring'
  },
  {
    input: 'the wonton soup',
    expectedIssues: 0,
    fix: 'the wonton soup',
    category: 'regression-substring'
  },

  // ──────────────────────────────────────────────────────────
  // REPEATED WORDS — GRAMMATICALLY VALID IN LITERARY PROSE
  // ──────────────────────────────────────────────────────────
  {
    input: 'she had had enough',
    expectedIssues: 0,
    fix: 'she had had enough',
    category: 'regression-repeat'
  },
  {
    input: 'that that was unexpected',
    expectedIssues: 0,
    fix: 'that that was unexpected',
    category: 'regression-repeat'
  },

  // Repeated words separated by punctuation (dialogue, lists)
  {
    input: 'I know that, that is the truth.',
    expectedIssues: 0,
    fix: 'I know that, that is the truth.',
    category: 'regression-repeat-punct'
  },
  {
    input: 'Wait, wait, let me think.',
    expectedIssues: 0,
    fix: 'Wait, wait, let me think.',
    category: 'regression-repeat-punct'
  },
  {
    input: 'It is what it is\u2014is that so wrong?',
    expectedIssues: 0,
    fix: 'It is what it is\u2014is that so wrong?',
    category: 'regression-repeat-punct'
  },

  // ──────────────────────────────────────────────────────────
  // LITERARY DEVICES THAT LOOK LIKE ERRORS
  // ──────────────────────────────────────────────────────────
  // Intentional repetition for emphasis
  {
    input: 'far, far away',
    expectedIssues: 0,
    fix: 'far, far away',
    category: 'regression-literary-device'
  },
  {
    input: 'again and again and again',
    expectedIssues: 0,
    fix: 'again and again and again',
    category: 'regression-literary-device'
  },
  {
    input: 'more and more and more',
    expectedIssues: 0,
    fix: 'more and more and more',
    category: 'regression-literary-device'
  },

  // ──────────────────────────────────────────────────────────
  // DIALOGUE PATTERNS THAT MUST NOT FALSE-POSITIVE
  // ──────────────────────────────────────────────────────────
  {
    input: '"To the end," she said.',
    expectedIssues: 0,
    fix: '"To the end," she said.',
    category: 'regression-dialogue'
  },
  {
    input: '"Then what?" he asked.',
    expectedIssues: 0,
    fix: '"Then what?" he asked.',
    category: 'regression-dialogue'
  },
  {
    input: '"Their house, their rules," she muttered.',
    expectedIssues: 0,
    fix: '"Their house, their rules," she muttered.',
    category: 'regression-dialogue'
  },
  {
    input: '"Your move," he said.',
    expectedIssues: 0,
    fix: '"Your move," he said.',
    category: 'regression-dialogue'
  },
  {
    input: '"Its paw was bleeding," she explained.',
    expectedIssues: 0,
    fix: '"Its paw was bleeding," she explained.',
    category: 'regression-dialogue'
  },

  // ──────────────────────────────────────────────────────────
  // POSSESSIVES NEAR BODY PARTS (common in fiction)
  // ──────────────────────────────────────────────────────────
  {
    input: 'she tucked her hair behind her ear',
    expectedIssues: 0,
    fix: 'she tucked her hair behind her ear',
    category: 'regression-body'
  },
  {
    input: 'his jaw tightened',
    expectedIssues: 0,
    fix: 'his jaw tightened',
    category: 'regression-body'
  },
  {
    input: 'their shoulders brushed',
    expectedIssues: 0,
    fix: 'their shoulders brushed',
    category: 'regression-body'
  },
  {
    input: 'your hands are shaking',
    expectedIssues: 0,
    fix: 'your hands are shaking',
    category: 'regression-body'
  },

  // ──────────────────────────────────────────────────────────
  // TRICKY "peak" vs "peek" — valid uses of "peak"
  // ──────────────────────────────────────────────────────────
  {
    input: 'the mountain peak was covered in snow',
    expectedIssues: 0,
    fix: 'the mountain peak was covered in snow',
    category: 'regression-peak'
  },
  {
    input: 'she reached the peak of her career',
    expectedIssues: 0,
    fix: 'she reached the peak of her career',
    category: 'regression-peak'
  },
  {
    input: 'peak performance',
    expectedIssues: 0,
    fix: 'peak performance',
    category: 'regression-peak'
  },

  // ──────────────────────────────────────────────────────────
  // TRICKY "reign" vs "rein" — valid uses of "reign"
  // ──────────────────────────────────────────────────────────
  {
    input: "the queen's reign lasted fifty years",
    expectedIssues: 0,
    fix: "the queen's reign lasted fifty years",
    category: 'regression-reign'
  },
  {
    input: 'during his reign of terror',
    expectedIssues: 0,
    fix: 'during his reign of terror',
    category: 'regression-reign'
  },

  // ──────────────────────────────────────────────────────────
  // CREATIVE WRITING FORMATTING — MUST NOT FLAG
  // ──────────────────────────────────────────────────────────
  {
    input: 'Chapter One',
    expectedIssues: 0,
    fix: 'Chapter One',
    category: 'regression-formatting'
  },
  {
    input: 'PART TWO: THE RECKONING',
    expectedIssues: 0,
    fix: 'PART TWO: THE RECKONING',
    category: 'regression-formatting'
  },
  { input: '* * *', expectedIssues: 0, fix: '* * *', category: 'regression-formatting' },
  { input: '---', expectedIssues: 0, fix: '---', category: 'regression-formatting' },
  {
    input: 'INT. KITCHEN \u2014 NIGHT',
    expectedIssues: 0,
    fix: 'INT. KITCHEN \u2014 NIGHT',
    category: 'regression-formatting'
  }
]

// ============================================================
// TEST RUNNER UTILITIES
// ============================================================

function truncate(str, maxLen) {
  if (!str) return ''
  if (str.length <= maxLen) return str
  return str.substring(0, maxLen - 3) + '...'
}

function runSingleTest(tc, label) {
  let issues, fixed
  let testPassed = true
  const errors = { label, input: tc.input, category: tc.category }

  try {
    issues = checkText(tc.input)
    fixed = autoFix(tc.input)
  } catch (err) {
    console.error(`  ❌ ${label} [${tc.category}]: THREW ERROR — ${err.message}`)
    return { passed: false, label, input: tc.input, issueError: `Exception: ${err.message}` }
  }

  if (issues.length !== tc.expectedIssues) {
    errors.issueError = `Expected ${tc.expectedIssues} issues, found ${issues.length}`
    errors.issues = issues
    testPassed = false
  }

  if (fixed !== tc.fix) {
    errors.fixError = `Expected "${truncate(tc.fix, 60)}", got "${truncate(fixed, 60)}"`
    testPassed = false
  }

  if (testPassed) {
    console.log(`  ✅ ${label} [${tc.category}]: "${truncate(tc.input, 50)}"`)
  } else {
    console.error(`  ❌ ${label} [${tc.category}]: "${truncate(tc.input, 50)}"`)
    if (errors.issueError) console.error(`     ${errors.issueError}`)
    if (errors.fixError) console.error(`     ${errors.fixError}`)
    if (errors.issues && errors.issues.length > 0) {
      console.error(`     Found issues:`)
      errors.issues.forEach((issue) => {
        console.error(
          `       - [${issue.from}:${issue.to}] "${issue.match}" → "${issue.suggestion}" (${issue.type})`
        )
      })
    }
  }

  return { passed: testPassed, ...errors }
}

function runPassageTest(tc, label) {
  let issues, fixed
  let testPassed = true
  const errors = { label, input: tc.input, category: tc.category }

  try {
    issues = checkText(tc.input)
    fixed = autoFix(tc.input)
  } catch (err) {
    console.error(`  ❌ ${label} ("${tc.name}"): THREW ERROR — ${err.message}`)
    return { passed: false, label, input: tc.input, issueError: `Exception: ${err.message}` }
  }

  // Check minimum issue count
  if (tc.minExpectedIssues !== undefined && issues.length < tc.minExpectedIssues) {
    errors.issueError = `Expected at least ${tc.minExpectedIssues} issues, found ${issues.length}`
    errors.issues = issues
    testPassed = false
  }

  // Check maximum issue count
  if (tc.maxExpectedIssues !== undefined && issues.length > tc.maxExpectedIssues) {
    errors.issueError = `Expected at most ${tc.maxExpectedIssues} issues, found ${issues.length}`
    errors.issues = issues
    testPassed = false
  }

  // autoFix should modify text when issues exist
  if (issues.length > 0 && fixed === tc.input) {
    errors.fixError = `autoFix did not modify text despite ${issues.length} issues found`
    testPassed = false
  }

  // autoFix should NOT modify clean text
  if (issues.length === 0 && fixed !== tc.input) {
    errors.fixError = `autoFix modified text despite no issues found`
    testPassed = false
  }

  // Fixed text should have fewer issues
  if (issues.length > 0) {
    const fixedIssues = checkText(fixed)
    if (fixedIssues.length >= issues.length) {
      errors.fixError = `autoFix did not reduce issues (before: ${issues.length}, after: ${fixedIssues.length})`
      testPassed = false
    }
  }

  if (testPassed) {
    console.log(`  ✅ ${label}: "${tc.name}" (${issues.length} issues found, fixed successfully)`)
  } else {
    console.error(`  ❌ ${label}: "${tc.name}" (${issues.length} issues found)`)
    if (errors.issueError) console.error(`     ${errors.issueError}`)
    if (errors.fixError) console.error(`     ${errors.fixError}`)
    if (errors.issues) {
      console.error(`     Issues found:`)
      errors.issues.forEach((issue) => {
        console.error(
          `       - [${issue.from}:${issue.to}] "${issue.match}" → "${issue.suggestion}" (${issue.type})`
        )
      })
    }
  }

  return { passed: testPassed, ...errors }
}

function runTests() {
  let totalPassed = 0
  let totalFailed = 0
  const failures = []
  const categoryResults = {}

  function trackResult(result, category) {
    if (!categoryResults[category]) {
      categoryResults[category] = { passed: 0, failed: 0 }
    }
    if (result.passed) {
      totalPassed++
      categoryResults[category].passed++
    } else {
      totalFailed++
      categoryResults[category].failed++
      failures.push(result)
    }
  }

  console.log('═══════════════════════════════════════════════════════════')
  console.log('   DRAFTFORGE GRAMMAR ENGINE TEST SUITE')
  console.log('   (Creative Writing Focus — Hardened Edition)')
  console.log('═══════════════════════════════════════════════════════════\n')

  // ── Section 1: Unit Tests ──────────────────────────────────
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
  console.log('  SECTION 1: Unit Tests')
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n')

  unitTestCases.forEach((tc, i) => {
    const result = runSingleTest(tc, `Unit #${i + 1}`)
    trackResult(result, tc.category)
  })

  // ── Section 2: Long Passages ───────────────────────────────
  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
  console.log('  SECTION 2: Long Passage Tests (Creative Writing)')
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n')

  longPassageTests.forEach((tc, i) => {
    const result = runPassageTest(tc, `Passage #${i + 1}`)
    trackResult(result, tc.category)
  })

  // ── Section 3: Edge Cases ──────────────────────────────────
  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
  console.log('  SECTION 3: Edge Case Tests (Creative Writing Specific)')
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n')

  edgeCaseTests.forEach((tc, i) => {
    const result = runSingleTest(tc, `Edge #${i + 1}`)
    trackResult(result, tc.category)
  })

  // ── Section 4: Regression Tests ────────────────────────────
  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
  console.log('  SECTION 4: Regression Tests (False Positive Prevention)')
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n')

  regressionTests.forEach((tc, i) => {
    const result = runSingleTest(tc, `Regression #${i + 1}`)
    trackResult(result, tc.category)
  })

  // ── Summary ────────────────────────────────────────────────
  console.log('\n═══════════════════════════════════════════════════════════')
  console.log('                    TEST SUMMARY')
  console.log('═══════════════════════════════════════════════════════════\n')

  console.log('Results by Category:')
  console.log('─────────────────────────────────────────────────────────')
  Object.keys(categoryResults)
    .sort()
    .forEach((category) => {
      const r = categoryResults[category]
      const total = r.passed + r.failed
      const status = r.failed === 0 ? '✅' : '❌'
      console.log(`  ${status} ${category.padEnd(35)} ${r.passed}/${total} passed`)
    })

  const total = totalPassed + totalFailed
  const rate = total > 0 ? ((totalPassed / total) * 100).toFixed(1) : '0.0'

  console.log('\n─────────────────────────────────────────────────────────')
  console.log(`  Total:  ${totalPassed} passed, ${totalFailed} failed, ${total} total`)
  console.log(`  Rate:   ${rate}%`)
  console.log('─────────────────────────────────────────────────────────\n')

  // ── Failure Details ────────────────────────────────────────
  if (failures.length > 0) {
    console.log('═══════════════════════════════════════════════════════════')
    console.log('                    FAILURE DETAILS')
    console.log('═══════════════════════════════════════════════════════════\n')

    failures.forEach((f, i) => {
      console.log(`  ❌ Failure ${i + 1}: ${f.label} [${f.category}]`)
      console.log(`     Input:    "${truncate(f.input, 80)}"`)
      if (f.issueError) console.log(`     Issues:   ${f.issueError}`)
      if (f.fixError) console.log(`     Fix:      ${f.fixError}`)
      if (f.issues && f.issues.length > 0) {
        console.log(`     Found:`)
        f.issues.forEach((issue) => {
          console.log(
            `       - [${issue.from}:${issue.to}] "${issue.match}" → "${issue.suggestion}" (${issue.type})`
          )
        })
      }
      console.log()
    })
  }

  return { totalPassed, totalFailed, failures }
}

// ============================================================
// SECTION 5: Performance Tests
// ============================================================

function runPerformanceTests() {
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
  console.log('  SECTION 5: Performance Tests')
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n')

  const shortText = 'I dont think their should of been issues.'
  const mediumText = longPassageTests[0].input
  const longText = longPassageTests.map((t) => t.input).join('\n\n')
  const veryLongText = longText.repeat(10)

  // Short text
  let start = performance.now()
  for (let i = 0; i < 1000; i++) checkText(shortText)
  let elapsed = performance.now() - start
  console.log(
    `  Short text  (1000 iters):   ${elapsed.toFixed(2)}ms  (${(elapsed / 1000).toFixed(4)}ms/iter)`
  )

  // Medium text
  start = performance.now()
  for (let i = 0; i < 100; i++) checkText(mediumText)
  elapsed = performance.now() - start
  console.log(
    `  Medium text (100 iters):    ${elapsed.toFixed(2)}ms  (${(elapsed / 100).toFixed(4)}ms/iter)`
  )

  // Long text
  start = performance.now()
  for (let i = 0; i < 10; i++) checkText(longText)
  elapsed = performance.now() - start
  console.log(
    `  Long text   (10 iters):     ${elapsed.toFixed(2)}ms  (${(elapsed / 10).toFixed(4)}ms/iter)  [${longText.length} chars]`
  )

  // Very long text (novel-length)
  start = performance.now()
  checkText(veryLongText)
  elapsed = performance.now() - start
  console.log(
    `  Novel-len   (1 iter):       ${elapsed.toFixed(2)}ms  [${veryLongText.length} chars]`
  )

  // autoFix performance
  start = performance.now()
  for (let i = 0; i < 100; i++) autoFix(mediumText)
  elapsed = performance.now() - start
  console.log(
    `  autoFix     (100 iters):    ${elapsed.toFixed(2)}ms  (${(elapsed / 100).toFixed(4)}ms/iter)`
  )

  // Threshold check (creative writing = real-time checking needed)
  start = performance.now()
  checkText(mediumText)
  elapsed = performance.now() - start
  const status = elapsed < 100 ? '✅' : '⚠️'
  console.log(`\n  ${status} Single medium check: ${elapsed.toFixed(2)}ms (threshold: 100ms)`)
}

// ============================================================
// SECTION 6: Idempotency Tests
// ============================================================

function runIdempotencyTests() {
  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
  console.log('  SECTION 6: Idempotency Tests')
  console.log('  (autoFix applied twice should produce same result)')
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n')

  let passed = 0
  let failed = 0

  const textsToTest = [
    'I dont think their should of been issues.',
    'DONT WORRY about it. THEIR is nothing wrong.',
    'your welcome here. Your going to love it.',
    'its raining. lets go inside.',
    longPassageTests[0].input,
    longPassageTests[1].input,
    longPassageTests[3].input,
    longPassageTests[5].input,
    "Hello , world ! How are you ?? I'm fine .",
    'the the the the cat sat on the mat',
    'Multiple   spaces   everywhere',
    'for all intensive purposes its a mute point per say',
    'I could care less about this sneak peak',
    'a umbrella and a elephant and a hour',
    // Creative-specific idempotency
    'she didnt\u2014couldnt\u2014understand why he wouldnt stay',
    '"I cant," she whispered. "Their isnt time."',
    'the house (their was always a house) stood on the hill, its windows dark, its doors sealed',
    'and I dont even know why, its been months, shouldnt I of moved on'
  ]

  textsToTest.forEach((text, index) => {
    const firstFix = autoFix(text)
    const secondFix = autoFix(firstFix)
    const thirdFix = autoFix(secondFix)

    if (secondFix === firstFix && thirdFix === secondFix) {
      console.log(`  ✅ Idempotency #${index + 1}: "${truncate(text, 50)}"`)
      passed++
    } else {
      console.error(`  ❌ Idempotency #${index + 1}: "${truncate(text, 50)}"`)
      console.error(`     1st fix: "${truncate(firstFix, 60)}"`)
      console.error(`     2nd fix: "${truncate(secondFix, 60)}"`)
      if (thirdFix !== secondFix) {
        console.error(`     3rd fix: "${truncate(thirdFix, 60)}"`)
      }
      failed++
    }
  })

  console.log(`\n  Idempotency: ${passed} passed, ${failed} failed`)
  return { passed, failed }
}

// ============================================================
// SECTION 7: Issue Position Accuracy Tests
// ============================================================

function runPositionTests() {
  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
  console.log('  SECTION 7: Issue Position Accuracy Tests')
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n')

  let passed = 0
  let failed = 0

  const positionTests = [
    {
      input: 'I dont know',
      expectedMatch: 'dont',
      expectedStart: 2,
      expectedEnd: 6
    },
    {
      input: 'the the cat',
      expectedMatch: 'the the',
      expectedStart: 0,
      expectedEnd: 7
    },
    {
      input: 'should of known',
      expectedMatch: 'should of',
      expectedStart: 0,
      expectedEnd: 9
    },
    {
      input: 'text before sneak peak here',
      expectedMatch: 'sneak peak',
      expectedStart: 12,
      expectedEnd: 22
    },
    {
      input: 'a big mute point there',
      expectedMatch: 'mute point',
      expectedStart: 6,
      expectedEnd: 16
    },
    {
      input: 'hello their is a test',
      expectedMatch: 'their is',
      expectedStart: 6,
      expectedEnd: 14
    },
    // Creative writing position tests
    {
      input: '"I cant believe it," she said.',
      expectedMatch: 'cant',
      expectedStart: 3,
      expectedEnd: 7
    },
    {
      input: 'she whispered\u2014dont go\u2014and then left',
      expectedMatch: 'dont',
      expectedStart: 14,
      expectedEnd: 18
    }
  ]

  positionTests.forEach((tc, index) => {
    const issues = checkText(tc.input)

    if (issues.length === 0) {
      console.error(`  ❌ Position #${index + 1}: No issues found for "${tc.input}"`)
      failed++
      return
    }

    // Find the issue that matches our expected match
    const issue = issues.find((i) => i.match === tc.expectedMatch) || issues[0]
    let testPassed = true

    if (issue.from !== tc.expectedStart) {
      console.error(
        `  ❌ Position #${index + 1}: Expected start ${tc.expectedStart}, got ${issue.from}`
      )
      testPassed = false
    }
    if (issue.to !== tc.expectedEnd) {
      console.error(`  ❌ Position #${index + 1}: Expected end ${tc.expectedEnd}, got ${issue.to}`)
      testPassed = false
    }

    // Verify the matched text at those positions equals what we expect
    const extracted = tc.input.substring(issue.from, issue.to)
    if (extracted !== tc.expectedMatch) {
      console.error(
        `  ❌ Position #${index + 1}: Text at [${issue.from}:${issue.to}] is "${extracted}", expected "${tc.expectedMatch}"`
      )
      testPassed = false
    }

    if (testPassed) {
      console.log(
        `  ✅ Position #${index + 1}: "${tc.input}" → "${tc.expectedMatch}" at [${issue.from}:${issue.to}]`
      )
      passed++
    } else {
      console.error(`     Actual issue: [${issue.from}:${issue.to}] "${issue.match}"`)
      failed++
    }
  })

  console.log(`\n  Position tests: ${passed} passed, ${failed} failed`)
  return { passed, failed }
}

// ============================================================
// SECTION 8: autoFix Quality Tests
// ============================================================

function runAutoFixQualityTests() {
  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
  console.log('  SECTION 8: autoFix Quality Tests')
  console.log('  (fixed text should have zero or fewer issues)')
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n')

  let passed = 0
  let failed = 0

  const qualityTests = [
    'I dont think their should of been issues.',
    'your welcome. your right about that.',
    'for all intensive purposes its a mute point.',
    'I could care less about this sneak peak.',
    'their are to many issues and I cant fix them.',
    'Hello , world ! This is to much .',
    'the the cat sat on on the mat.',
    'lets go. Its raining. We shouldnt of waited.',
    longPassageTests[0].input,
    longPassageTests[1].input,
    longPassageTests[3].input,
    longPassageTests[5].input,
    // Creative writing quality tests
    '"I cant," she said. "Their isnt time. You shouldnt of come."',
    'she didnt\u2014couldnt\u2014understand why he wouldnt stay, and their wasnt anything she could of said to change his mind',
    'the house stood on the hill, its windows dark, and their wasnt a soul who didnt feel the the cold seeping through the walls'
  ]

  qualityTests.forEach((text, index) => {
    const beforeIssues = checkText(text)
    const fixed = autoFix(text)
    const afterIssues = checkText(fixed)

    if (afterIssues.length === 0) {
      console.log(`  ✅ Quality #${index + 1}: ${beforeIssues.length} issues → 0 issues`)
      passed++
    } else if (afterIssues.length < beforeIssues.length) {
      console.log(
        `  ⚠️  Quality #${index + 1}: ${beforeIssues.length} issues → ${afterIssues.length} issues (partial fix)`
      )
      console.log(`     Remaining:`)
      afterIssues.forEach((issue) => {
        console.log(`       - "${issue.match}" → "${issue.suggestion}" (${issue.type})`)
      })
      passed++ // Still acceptable
    } else {
      console.error(
        `  ❌ Quality #${index + 1}: ${beforeIssues.length} issues → ${afterIssues.length} issues (NOT reduced)`
      )
      failed++
    }
  })

  console.log(`\n  Quality tests: ${passed} passed, ${failed} failed`)
  return { passed, failed }
}

// ============================================================
// MAIN EXECUTION
// ============================================================

try {
  const mainResults = runTests()

  runPerformanceTests()
  const idempotencyResults = runIdempotencyTests()
  const positionResults = runPositionTests()
  const qualityResults = runAutoFixQualityTests()

  // ── Final Summary ──────────────────────────────────────────
  console.log('\n═══════════════════════════════════════════════════════════')
  console.log('                 FINAL SUMMARY')
  console.log('═══════════════════════════════════════════════════════════\n')

  const allPassed =
    mainResults.totalPassed +
    idempotencyResults.passed +
    positionResults.passed +
    qualityResults.passed

  const allFailed =
    mainResults.totalFailed +
    idempotencyResults.failed +
    positionResults.failed +
    qualityResults.failed

  const allTotal = allPassed + allFailed
  const allRate = allTotal > 0 ? ((allPassed / allTotal) * 100).toFixed(1) : '0.0'

  console.log(
    `  Main tests:        ${mainResults.totalPassed} passed, ${mainResults.totalFailed} failed`
  )
  console.log(
    `  Idempotency:       ${idempotencyResults.passed} passed, ${idempotencyResults.failed} failed`
  )
  console.log(
    `  Position:          ${positionResults.passed} passed, ${positionResults.failed} failed`
  )
  console.log(
    `  Quality:           ${qualityResults.passed} passed, ${qualityResults.failed} failed`
  )
  console.log(`  ─────────────────────────────────────────────`)
  console.log(`  TOTAL:             ${allPassed} passed, ${allFailed} failed, ${allTotal} total`)
  console.log(`  PASS RATE:         ${allRate}%\n`)

  if (allFailed > 0) {
    console.log(`  ❌ ${allFailed} test(s) failed. Check 'FAILURE DETAILS' for next steps.\n`)
    process.exitCode = 1
  } else {
    console.log('  🎉 All tests passed!\n')
    process.exit(0)
  }
} catch (err) {
  console.error('\n💥 Test execution failed with unexpected error:')
  console.error(err)
  process.exit(1)
}
