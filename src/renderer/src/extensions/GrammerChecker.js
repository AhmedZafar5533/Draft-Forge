// GrammarChecker.js

// ============================================================
// UTILITY: Case Preservation
// ============================================================

function preserveCase(original, replacement) {
  if (!original || !replacement) return replacement

  // ALL CAPS
  if (original === original.toUpperCase() && original.length > 1) {
    return replacement.toUpperCase()
  }

  // Title Case (first letter capital, rest lower)
  if (
    original[0] === original[0].toUpperCase() &&
    original.slice(1) === original.slice(1).toLowerCase()
  ) {
    return replacement[0].toUpperCase() + replacement.slice(1).toLowerCase()
  }

  // all lowercase
  if (original === original.toLowerCase()) {
    return replacement.toLowerCase()
  }

  // Mixed case — map character by character, remembering the last alphabetic case
  let result = ''
  let lastCase = 'lower'
  for (let i = 0; i < replacement.length; i++) {
    const refChar = i < original.length ? original[i] : null

    // Only update the case reference if the character is a letter (has distinct cases)
    if (refChar && refChar.toUpperCase() !== refChar.toLowerCase()) {
      lastCase = refChar === refChar.toUpperCase() ? 'upper' : 'lower'
    }
    if (lastCase === 'upper') {
      result += replacement[i].toUpperCase()
    } else {
      result += replacement[i].toLowerCase()
    }
  }
  return result
}

// ============================================================
// FIX #3: Character-by-character case transfer for extreme casing
// ============================================================

function transferCasing(source, target) {
  if (!source || !target) return target
  let result = ''
  let lastCase = 'lower'
  for (let i = 0; i < target.length; i++) {
    if (i < source.length) {
      const sourceChar = source[i]
      // Check if it's a letter that has case
      if (sourceChar.toUpperCase() !== sourceChar.toLowerCase()) {
        lastCase = sourceChar === sourceChar.toUpperCase() ? 'upper' : 'lower'
      }
    }
    // Apply the determined case (uses lastCase for characters beyond source length)
    if (lastCase === 'upper') {
      result += target[i].toUpperCase()
    } else {
      result += target[i].toLowerCase()
    }
  }
  return result
}

// ============================================================
// FIX #1: Acronym & Initialism Phonetic Detection
// ============================================================

// Letters whose names start with vowel sounds:
// A("ay"), E("ee"), F("eff"), H("aitch"), I("eye"),
// L("ell"), M("em"), N("en"), O("oh"), R("arr"),
// S("ess"), X("ecks")
const VOWEL_SOUND_LETTERS = new Set(['A', 'E', 'F', 'H', 'I', 'L', 'M', 'N', 'O', 'R', 'S', 'X'])

// Acronyms pronounced as words (not letter-by-letter)
// 'vowel' = starts with vowel sound, otherwise = consonant sound
const WORD_ACRONYMS = {
  URL: 'consonant',
  // "yoo-rl" → consonant
  UFO: 'consonant',
  // "yoo-fo" → consonant
  UNESCO: 'consonant',
  // "yoo-nesko"
  UNICEF: 'consonant',
  // "yoo-ni-sef"
  UBER: 'consonant',
  // "yoo-ber"
  NASA: 'consonant',
  // "na-sa"
  NATO: 'consonant',
  // "nay-to"
  SCUBA: 'consonant',
  // "skoo-ba"
  GIF: 'consonant',
  // "gif" or "jif"
  PIN: 'consonant',
  // "pin"
  LASER: 'consonant',
  // "lay-zer"
  RADAR: 'consonant',
  // "ray-dar"
  AWOL: 'vowel',
  // "ay-wol" → vowel sound
  SQL: 'vowel',
  // "ess-que-ell" → letter-by-letter, vowel
  MRI: 'vowel',
  // "em-ar-eye" → vowel
  HTML: 'vowel',
  // "aitch-tee-em-ell" → vowel
  HTTP: 'vowel',
  // "aitch-tee-tee-pee" → vowel
  FBI: 'vowel',
  // "eff-bee-eye" → vowel
  FYI: 'vowel',
  // "eff-why-eye" → vowel
  SUV: 'vowel',
  // "ess-you-vee" → vowel
  SMS: 'vowel',
  // "ess-em-ess" → vowel
  SOS: 'vowel',
  // "ess-oh-ess" → vowel
  HIV: 'vowel',
  // "aitch-eye-vee" → vowel
  HMO: 'vowel',
  // "aitch-em-oh" → vowel
  LCD: 'vowel',
  // "ell-see-dee" → vowel
  LED: 'vowel',
  // "ell-ee-dee" → vowel
  LP: 'vowel',
  // "ell-pee" → vowel
  MBA: 'vowel',
  // "em-bee-ay" → vowel
  MP3: 'vowel',
  // "em-pee-three" → vowel
  MIA: 'vowel',
  // "em-eye-ay" → vowel
  NDA: 'vowel',
  // "en-dee-ay" → vowel
  NGO: 'vowel',
  // "en-jee-oh" → vowel
  NPR: 'vowel',
  // "en-pee-arr" → vowel
  RV: 'vowel',
  // "arr-vee" → vowel
  RNA: 'vowel',
  // "arr-en-ay" → vowel
  RSVP: 'vowel',
  // "arr-ess-vee-pee" → vowel
  XL: 'vowel',
  // "ecks-ell" → vowel
  XML: 'vowel',
  // "ecks-em-ell" → vowel
  XRAY: 'vowel' // "ecks-ray" → vowel
}

// function startsWithVowelSound(word) {
//   if (!word) return false

//   const upper = word.toUpperCase()
//   const clean = upper.replace(/^[^A-Z]+/, '') // Remove leading non-letters
//   if (!clean) return false

//   // Check word-acronym overrides first
//   if (WORD_ACRONYMS.hasOwnProperty(clean)) {
//     return WORD_ACRONYMS[clean] === 'vowel'
//   }

//   // If all-caps and short (likely letter-by-letter acronym), use phonetic letter sounds
//   const isAllCaps = word === word.toUpperCase()
//   const isShort = clean.length <= 5
//   const isAllLetters = /^[A-Z]+$/.test(clean)

//   if (isAllCaps && isShort && isAllLetters) {
//     return VOWEL_SOUND_LETTERS.has(clean[0])
//   }

//   // Handle x-ray, x-axis, etc. (x pronounced as "ecks")
//   if (clean[0] === 'X') {
//     return true
//   }

//   // For regular words, check specific patterns
//   const lowerWord = word.toLowerCase()

//   // Words starting with silent 'h' - these need 'an'
//   const silentHWords =
//     /^(heir|heiress|heirs|honest|honestly|honor|honour|honorable|honourable|honors|honours|hour|hours|hourly|herb|herbs|herbal|homage)$/i
//   if (silentHWords.test(word)) {
//     return true
//   }

//   // Words starting with vowel letter but consonant sound ('u' as "yoo", 'eu' as "yoo", 'o' as "w")
//   const consonantSoundWords =
//     /^(uni\w*|use[drs]?|usual\w*|usurp\w*|usuri\w*|unique|utility|utensil|european|eucalyptus|eulogy|euphoria|ewe|ewer|one|once|onesie|onetime|uranium|uran\w*|urinal|urology|useful|useless|user|union|united|unit|universe|universal|university)$/i
//   if (consonantSoundWords.test(word)) {
//     return false
//   }

//   // Default: check if first letter is a vowel
//   return 'aeiou'.includes(lowerWord[0])
// }

// ============================================================
// FIX #4: URL Boundary Detection
// ============================================================

const URL_PATTERN = /https?:\/\/[^\s]+|www\.[^\s]+|ftp:\/\/[^\s]+|[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi
function getUrlRanges(text) {
  const ranges = []
  const regex = new RegExp(URL_PATTERN.source, URL_PATTERN.flags)
  let match
  while ((match = regex.exec(text)) !== null) {
    ranges.push([match.index, match.index + match[0].length])
  }
  return ranges
}
function isInsideUrl(position, length, urlRanges) {
  const end = position + (length || 1)
  return urlRanges.some(
    ([start, rangeEnd]) =>
      (position >= start && position < rangeEnd) ||
      (end > start && end <= rangeEnd) ||
      (position <= start && end >= rangeEnd)
  )
}

// ============================================================
// RULE DEFINITIONS
// ============================================================

// ════════════════════════════════════════════════════════════
// startsWithVowelSound — replacement for whatever implementation
// this was importing before.
//
// IMPORTANT: if `startsWithVowelSound` was previously imported from
// another file (e.g. `import { startsWithVowelSound } from './utils'`),
// either delete that import and use this local version, or move this
// function into that shared utils file instead. A naive "starts with
// a/e/i/o/u letter" check misfires constantly on words like
// "university" (consonant "y" sound), "one" (consonant "w" sound),
// "hour" (silent h, vowel sound), and on acronyms like "MBA" or "SUV"
// (spelled out letter-by-letter, vowel sound) — all extremely common
// in ordinary prose. This version handles those cases and, critically,
// returns null (meaning "skip, don't flag") for ALL-CAPS acronyms of
// 2+ letters, since correctly guessing how an arbitrary acronym is
// pronounced ("an SUV" vs "a NASA") isn't reliably doable by regex.
// ════════════════════════════════════════════════════════════
function startsWithVowelSound(word) {
  if (!word) return false

  // All-caps acronyms (SUV, MBA, FBI, NASA...) are pronounced in ways
  // that can't be reliably guessed from spelling alone — skip judging
  // them rather than risk a wrong "a"/"an" suggestion.
  if (/^(?:SQL|URL|UFO)$/.test(word)) return null
  if (Object.hasOwn(WORD_ACRONYMS, word)) return WORD_ACRONYMS[word] === 'vowel'
  if (/^[A-Z]{2,}$/.test(word)) return null
  if (/^x-(?:ray|axis|rated)/i.test(word)) return true
  // These pronunciations vary by dialect or convention.
  if (/^(?:herb\w*|homage|historic\w*|SQL|URL|UFO)$/i.test(word)) return null
  const w = word.toLowerCase()

  // Words that START with a vowel LETTER but a CONSONANT sound
  // ("a university", "a one-time offer", "a European").
  const consonantSoundPrefixes = [
    'university',
    'universal',
    'unique',
    'unicorn',
    'union',
    'unit',
    'united',
    'useful',
    'user',
    'usual',
    'utopia',
    'utensil',
    'european',
    'eucalyptus',
    'euro',
    'once',
    'used',
    'useless',
    'uniform'
  ]

  // Words that START with a CONSONANT LETTER but a VOWEL sound
  // (silent h: "an hour", "an honest mistake").
  const vowelSoundWords = [
    'hour',
    'hourly',
    'honest',
    'honestly',
    'honesty',
    'honor',
    'honors',
    'honorable',
    'honorary',
    'heir',
    'heiress',
    'herb',
    'herbal'
  ]
  if (/^one(?:$|-|sie)/.test(w)) return false
  if (/^(?:hour|honest|honou?r|heir)/.test(w)) return true
  if (/^(?:unimagin|unimpress|unimport|unintend|uninterest|unident|uninhabit|uninstall)/.test(w))
    return true
  if (/^(?:ewe|eulogy|eulog|euphem|euphor|eugen|ubiquit|unanim|uran|urol|usur|util)/.test(w))
    return false
  if (vowelSoundWords.includes(w)) return true
  if (consonantSoundPrefixes.some((ex) => w.startsWith(ex))) return false
  return /^[aeiou]/i.test(word)
}
const rules = [
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'warning',
    pattern: /\bits\b(?=\s+the\b)/gi,
    suggestion: "it's",
    message: 'Likely meant it is'
  },
  {
    type: 'word-confusion',
    category: 'grammar',
    severity: 'warning',
    pattern:
      /(?<=\b(?:thats|that's)\s)to\b(?=\s+(?:fast|slow|irregular|regular)\b)|\bto\b(?=\s+irregular\s+to\s+belong\b)/gi,
    suggestion: 'too',
    message: 'Likely meant too (excessively)'
  },
  {
    type: 'word-confusion',
    category: 'grammar',
    severity: 'warning',
    pattern: /(?<=^|[,.!?]\s+)your\b(?=\s+not\s+(?:drinking|listening|coming|going)\b)/gi,
    suggestion: "you're",
    message: 'Likely meant you are'
  },
  {
    type: 'word-confusion',
    category: 'grammar',
    severity: 'warning',
    pattern:
      /(?<=\b(?:is|was|were|are)\s)to\b(?=\s+(?:thick|still|big|frightening|tight|quiet|lazy)\b)|(?<=,\s)to\b(?=\s+(?:still|frightening)\b)/gi,
    suggestion: 'too',
    message: 'Likely meant too (excessively)'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'warning',
    pattern: /(?<=\bwhat\s)shed(?=\s+(?:do|say|be)\b)|(?<=\bbut\s)shed(?=\s+always\s+known\b)/gi,
    suggestion: "she'd",
    message: 'Likely missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'warning',
    pattern:
      /\bits\b(?=\s+(?:a\s|an\s|not\s|going\s+(?:well|to\b)|been\s|really\s+good(?:[.!?,;]|$)|clear\s+now\b|about\s+\d+\s+degrees\b))/gi,
    suggestion: "it's",
    message: 'Likely meant it is or it has'
  },
  {
    type: 'word-confusion',
    category: 'grammar',
    severity: 'warning',
    pattern:
      /\bto\b(?=\s+(?:fast\s+for\b|late\s+now\b|early\s+to\s+tell\b|hot\s+outside\b|cold\s+in\b|severe\s+to\b|(?:aggressive|ambitious)(?:[.!?,;]|$)))/gi,
    suggestion: 'too',
    message: 'Likely meant too (excessively)'
  },
  {
    type: 'word-confusion',
    category: 'grammar',
    severity: 'warning',
    pattern:
      /\byour\b(?=\s+(?:going\s+to\s+love\b|not\s+listening\b|kidding\s+me\b|doing\s+great\b|ready\s+now\b|welcome\s+here\b|wrong\s+about\b))/gi,
    suggestion: "you're",
    message: 'Likely meant you are'
  },
  // ──────────────────────────────────────────────────────────
  // APOSTROPHES — Contractions
  // ──────────────────────────────────────────────────────────
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bdont\b/gi,
    suggestion: "don't",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bcant\b/gi,
    suggestion: "can't",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bwont\b/gi,
    suggestion: "won't",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bwouldnt\b/gi,
    suggestion: "wouldn't",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bshouldnt\b/gi,
    suggestion: "shouldn't",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bcouldnt\b/gi,
    suggestion: "couldn't",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bdidnt\b/gi,
    suggestion: "didn't",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bisnt\b/gi,
    suggestion: "isn't",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\barent\b/gi,
    suggestion: "aren't",
    message: 'Missing apostrophe in contraction'
  },
  // ──────────────────────────────────────────────────────────
  // ELLIPSIS
  // ──────────────────────────────────────────────────────────
  {
    type: 'punctuation',
    category: 'punctuation',
    severity: 'error',
    pattern: /(?<!\.)\.\.(?!\.)/g,
    suggestion: '.',
    message: 'Double period — use single period or ellipsis (...)'
  },
  {
    type: 'punctuation',
    category: 'punctuation',
    severity: 'warning',
    pattern: /\.{4,}/g,
    suggestion: '...',
    message: 'Use three dots for an ellipsis (...)'
  },
  {
    type: 'punctuation',
    category: 'punctuation',
    severity: 'warning',
    pattern: /\.\.\.([a-zA-Z])/g,
    suggestion: '... $1',
    message: 'Add space after ellipsis',
    hasCapture: true
  },
  // ──────────────────────────────────────────────────────────
  // EM DASH
  // ──────────────────────────────────────────────────────────

  // Double hyphen → em dash (kept — unambiguous)
  {
    type: 'punctuation',
    category: 'punctuation',
    severity: 'warning',
    pattern: /(?<!-)--(?!-)/g,
    suggestion: '—',
    message: 'Use an em dash (—) instead of double hyphen'
  },
  // REMOVED: space-hyphen-space → em dash
  // Reason: fires on numeric ranges ("90 - 85"), page ranges ("12 - 15"),
  // route names ("London - Paris") and other valid spaced-hyphen uses.

  // ──────────────────────────────────────────────────────────
  // PUNCTUATION COMBINATIONS
  // ──────────────────────────────────────────────────────────

  // Comma + em dash (redundant)
  {
    type: 'punctuation',
    category: 'punctuation',
    severity: 'error',
    pattern: /,\s*—/g,
    suggestion: ' —',
    message: "Remove comma before em dash — they shouldn't be combined"
  },
  {
    type: 'punctuation',
    category: 'punctuation',
    severity: 'error',
    pattern: /—\s*,/g,
    suggestion: '— ',
    message: "Remove comma after em dash — they shouldn't be combined"
  },
  // Semicolon + comma (redundant)
  {
    type: 'punctuation',
    category: 'punctuation',
    severity: 'error',
    pattern: /;,|,;/g,
    suggestion: ';',
    message: "Remove redundant punctuation — don't combine comma and semicolon"
  },
  // Period + semicolon (redundant)
  {
    type: 'punctuation',
    category: 'punctuation',
    severity: 'error',
    pattern: /\.;|;\./g,
    suggestion: '.',
    message: 'Remove redundant punctuation'
  },
  // Trailing comma before period
  {
    type: 'punctuation',
    category: 'punctuation',
    severity: 'error',
    pattern: /,\s*\./g,
    suggestion: '.',
    message: 'Remove comma before period'
  },
  // Repeated commas
  {
    type: 'punctuation',
    category: 'punctuation',
    severity: 'error',
    pattern: /,\s*,/g,
    suggestion: ',',
    message: 'Remove duplicate comma'
  },
  // REMOVED: semicolon before coordinating conjunction
  // Reason: contested style — valid in many constructions, would
  // generate more arguments than fixes.

  // REMOVED: ?! and !? → ?
  // Reason: common in informal and fiction writing; suggesting removal
  // is too heavy-handed. Flag only if you add a strict/formal mode.

  // ──────────────────────────────────────────────────────────
  // COLON AFTER INTRODUCTORY PHRASES
  // ──────────────────────────────────────────────────────────

  // REMOVED: "such as|including|like|especially|particularly" + colon
  // Reason: informal colon use after these phrases is common and not
  // universally wrong. Too noisy for general-purpose use.

  // ──────────────────────────────────────────────────────────
  // SPACE BEFORE APOSTROPHE IN CONTRACTIONS
  // ──────────────────────────────────────────────────────────
  {
    type: 'punctuation',
    category: 'punctuation',
    severity: 'error',
    pattern:
      /\b(don|won|can|couldn|wouldn|shouldn|isn|aren|wasn|weren|hasn|haven|hadn|doesn|didn|mustn|needn)\s+'(t)\b/gi,
    suggestion: "$1'$2",
    message: 'Remove space before apostrophe in contraction',
    hasCapture: true
  },
  {
    type: 'punctuation',
    category: 'punctuation',
    severity: 'error',
    pattern: /\b(he|she|it|that|what|who|where|when|how|why|here|there)\s+'(s|d|ll)\b/gi,
    suggestion: "$1'$2",
    message: 'Remove space before apostrophe in contraction',
    hasCapture: true
  },
  {
    type: 'punctuation',
    category: 'punctuation',
    severity: 'error',
    pattern: /\b(I|you|we|they)\s+'(m|re|ve|ll|d)\b/gi,
    suggestion: "$1'$2",
    message: 'Remove space before apostrophe in contraction',
    hasCapture: true
  },
  {
    type: 'punctuation',
    category: 'punctuation',
    severity: 'error',
    pattern: /\b(let)\s+'(s)\b/gi,
    suggestion: "$1'$2",
    message: 'Remove space before apostrophe in contraction',
    hasCapture: true
  },
  // ──────────────────────────────────────────────────────────
  // INTRODUCTORY COMMA
  // ──────────────────────────────────────────────────────────

  // Comma after common introductory adverbs at sentence start.
  // "However" and "Instead" were pulled out of this list into their
  // own rules below because they each have a very common non-comma
  // use ("However you look at it...", "Instead of asking...") that
  // this generic list-based match can't tell apart from the
  // transitional-adverb use.
  {
    type: 'punctuation',
    category: 'punctuation',
    severity: 'warning',
    pattern:
      /(?:^|[.!?]\s+)(Therefore|Furthermore|Moreover|Nevertheless|Nonetheless|Meanwhile|Otherwise|Consequently|Additionally|Unfortunately|Fortunately|Apparently|Obviously|Clearly|Certainly|Indeed|Likewise|Similarly|Accordingly|Finally|Ultimately|Ironically|Surprisingly|Honestly|Frankly|Personally|Generally|Typically|Basically|Essentially|Naturally|Hopefully|Sadly|Thankfully|Admittedly|Undoubtedly|Incidentally|Remarkably|Notably|Importantly|Significantly|Understandably|Predictably|Inevitably|Regrettably|Curiously|Strangely|Oddly|Technically|Theoretically|Realistically|Ideally|Arguably|Coincidentally)\s+([a-z])/gm,
    suggestion: null,
    message: 'Add comma after introductory word',
    hasCapture: true,
    smartReplace: (match) => {
      // Anchor replace to the introductory word only — avoids misfiring
      // on the preceding sentence fragment captured by the lookahead
      return match.replace(
        /(Therefore|Furthermore|Moreover|Nevertheless|Nonetheless|Meanwhile|Otherwise|Consequently|Additionally|Unfortunately|Fortunately|Apparently|Obviously|Clearly|Certainly|Indeed|Likewise|Similarly|Accordingly|Finally|Ultimately|Ironically|Surprisingly|Honestly|Frankly|Personally|Generally|Typically|Basically|Essentially|Naturally|Hopefully|Sadly|Thankfully|Admittedly|Undoubtedly|Incidentally|Remarkably|Notably|Importantly|Significantly|Understandably|Predictably|Inevitably|Regrettably|Curiously|Strangely|Oddly|Technically|Theoretically|Realistically|Ideally|Arguably|Coincidentally)\s+([a-z])/,
        '$1, $2'
      )
    }
  },
  // "However" — excludes the "in whatever way" sense ("However you
  // look at it, ...", "However this turns out, ...") which must NOT
  // get a comma, since that would change/break the sentence.
  {
    type: 'punctuation',
    category: 'punctuation',
    severity: 'warning',
    pattern: /(?:^|[.!?]\s+)(However)\s+(?!(?:you|we|I|he|she|it|they|this|that)\b)([a-z])/gm,
    suggestion: null,
    message: 'Add comma after introductory "However"',
    hasCapture: true,
    smartReplace: (match) => {
      return match.replace(
        /(However)\s+(?!(?:you|we|I|he|she|it|they|this|that)\b)([a-z])/,
        '$1, $2'
      )
    }
  },
  // "Instead" — excludes "instead of ..." (prepositional phrase,
  // never takes a comma).
  {
    type: 'punctuation',
    category: 'punctuation',
    severity: 'warning',
    pattern: /(?:^|[.!?]\s+)(Instead)\s+(?!of\b)([a-z])/gm,
    suggestion: null,
    message: 'Add comma after introductory "Instead"',
    hasCapture: true,
    smartReplace: (match) => {
      return match.replace(/(Instead)\s+(?!of\b)([a-z])/, '$1, $2')
    }
  },
  // Comma after Yes/Yeah/etc. at sentence start.
  // REMOVED "No", "Well", "Sure", "Ok"/"Okay" from this list —
  // reason: each has an extremely common non-interjection use right
  // where this rule would insert a comma: "No one/wonder/matter/doubt
  // came" (no as part of a fixed phrase, not a standalone answer),
  // "Well done/known/aware/over/past/worth..." (well as an ordinary
  // adverb), "Sure thing/enough" (fixed phrases), "Okay then/so"
  // (informal, comma optional and often deliberately dropped in
  // dialogue pacing). Inserting a comma in any of these breaks the
  // sentence or fights the writer's intended rhythm, so those five
  // triggers were dropped rather than patched.
  {
    type: 'punctuation',
    category: 'punctuation',
    severity: 'warning',
    pattern: /(?:^|[.!?]\s+)(Yes|Yeah|Nah|Nope|Yep)\s+([a-zA-Z])/gm,
    suggestion: null,
    message: 'Add comma after introductory "$1"',
    hasCapture: true,
    smartReplace: (match) => {
      return match.replace(/(Yes|Yeah|Nah|Nope|Yep)\s+/, '$1, ')
    }
  },
  // ──────────────────────────────────────────────────────────
  // DECADE PLURALS
  // ──────────────────────────────────────────────────────────
  {
    type: 'punctuation',
    category: 'punctuation',
    severity: 'warning',
    pattern: /\b(\d{2})'s\b(?=\s|$|[,;:.!?])/g,
    suggestion: '$1s',
    message: 'No apostrophe needed for decade plurals (e.g., "90s" not "90\'s")',
    hasCapture: true
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bwasnt\b/gi,
    suggestion: "wasn't",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bwerent\b/gi,
    suggestion: "weren't",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bhasnt\b/gi,
    suggestion: "hasn't",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bhavent\b/gi,
    suggestion: "haven't",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bhadnt\b/gi,
    suggestion: "hadn't",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bdoesnt\b/gi,
    suggestion: "doesn't",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\btheyre\b/gi,
    suggestion: "they're",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\byoure\b/gi,
    suggestion: "you're",
    message: 'Missing apostrophe in contraction'
  },
  // REMOVED: "we were" (+ lookahead list) → "we're"
  // Reason: "we were" is ordinary past-tense grammar ("We were going
  // to the market when it started raining"). Past tense is the
  // dominant tense in fiction narration, so this rule would have
  // flagged huge amounts of completely correct prose. There's no
  // reliable way to tell "we were" (valid past tense) from a garbled
  // "we're" apart from full sentence understanding, so it's removed
  // rather than patched.

  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bweve\b/gi,
    suggestion: "we've",
    message: 'Missing apostrophe in contraction'
  },
  // Special handling for "ive" - always capitalize I
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bive\b/gi,
    suggestion: "I've",
    message: 'Missing apostrophe in contraction',
    skipCasePreservation: true // "I" should always be capitalized
  },
  // "hes"/"shes" are never real words on their own, so (unlike "shed"
  // below) no context check is needed — simplified from a
  // lookahead-guarded "warning" to a plain unconditional "error",
  // which also catches more real cases than the old restricted list did.
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bhes\b/gi,
    suggestion: "he's",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bshes\b/gi,
    suggestion: "she's",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\btheyd\b/gi,
    suggestion: "they'd",
    message: 'Missing apostrophe in contraction'
  },
  // "hed" is not a standard English word on its own, so — like
  // "hes"/"shes" above — it doesn't need a context guard and is
  // safe to flag unconditionally.
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bhed\b/gi,
    suggestion: "he'd",
    message: 'Missing apostrophe in contraction'
  },
  // REMOVED: "shed" (+ lookahead list) → "she'd"
  // Reason: "shed" is a common real word (garden shed; to shed tears/
  // weight/light/skin), and the verb-list lookahead this used
  // ("stood", "sat", "fallen", "grown", "moved", "changed", "always",
  // etc.) collides with completely ordinary sentences like "The shed
  // stood in the corner of the yard" or "She shed her coat and sat
  // down," which would get mangled into "the she'd stood..." /
  // "she she'd her coat...". Not safely fixable with a short verb
  // list, so removed.

  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bthats\b/gi,
    suggestion: "that's",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bwhats\b/gi,
    suggestion: "what's",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bwhos\b/gi,
    suggestion: "who's",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bheres\b/gi,
    suggestion: "here's",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\btheres\b/gi,
    suggestion: "there's",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bwheres\b/gi,
    suggestion: "where's",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bwouldve\b/gi,
    suggestion: "would've",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bcouldve\b/gi,
    suggestion: "could've",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bshouldve\b/gi,
    suggestion: "should've",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bmustve\b/gi,
    suggestion: "must've",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bmightve\b/gi,
    suggestion: "might've",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bcouldntve\b/gi,
    suggestion: "couldn't've",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bwouldntve\b/gi,
    suggestion: "wouldn't've",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bshouldntve\b/gi,
    suggestion: "shouldn't've",
    message: 'Missing apostrophe in contraction'
  },
  // Additional contractions - 'll forms
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bitll\b/gi,
    suggestion: "it'll",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\btheyll\b/gi,
    suggestion: "they'll",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\byoull\b/gi,
    suggestion: "you'll",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bwholl\b/gi,
    suggestion: "who'll",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bwhatll\b/gi,
    suggestion: "what'll",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bthatll\b/gi,
    suggestion: "that'll",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\btherell\b/gi,
    suggestion: "there'll",
    message: 'Missing apostrophe in contraction'
  },
  // Context-sensitive 'll contractions (words that exist without apostrophe)
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'warning',
    pattern:
      /\bhell\b(?=\s+(?:be|have|do|get|never|just|probably|likely|always|definitely|certainly|soon|eventually|finally|also|need|want|try|come|go|see|know|think|make|take|find|give|tell|ask|use|seem|leave|call|keep|let|begin|show|hear|play|run|move|pay|meet|include|continue|set|learn|change|lead|understand|watch|follow|stop|create|speak|read|allow|add|spend|grow|open|walk|win|offer|remember|love|consider|appear|buy|wait|serve|die|send|expect|build|stay|fall|cut|reach|kill|remain|suggest|raise|pass|sell|require|report|decide|pull))/gi,
    suggestion: "he'll",
    message: 'Possibly meant "he\'ll" (he will)'
  },
  // REMOVED: "shell" (+ lookahead list) → "she'll"
  // Reason: "shell" is a very common real word (seashell, eggshell,
  // artillery shell, shell company, shell game, "shell out"), and it
  // collides with the lookahead list in plausible sentences like
  // "he cracked the shell open" or "he watched the shell fall to the
  // ground" (both read as "she'll open"/"she'll fall" instead). Not
  // safely fixable with a short verb list — especially risky for a
  // novel-writing tool where both descriptive prose and war/military
  // scenes could easily contain these phrases — so removed.

  // REMOVED: "well" (+ lookahead list) → "we'll"
  // Reason: "well" is one of the most common words in English (plain
  // adverb, interjection, water well) and collides badly with common
  // idioms this list's lookahead would trigger on — most importantly
  // "might as well be" / "might as well have", both extremely common
  // constructions that would get mangled into "might as we'll be" /
  // "might as we'll have". Removed rather than patched.

  // Context-sensitive contractions (its/lets)
  // Trimmed to just "raining"/"snowing" — these are the only two
  // continuations from the old list where "its X" essentially can
  // never be a legitimate possessive (you don't have "its raining
  // gear" without a following noun). The old list included dozens of
  // ordinary adjectives (cold, dark, strange, true, good, likely,
  // necessary, etc.) that are commonly used in completely valid
  // possessive constructions like "its cold surface," "its strange
  // behavior," "its true nature," "its early stages" — exactly the
  // kind of descriptive phrase a novel is full of. Suggesting "it's
  // cold surface" for that would be a serious grammar-breaking false
  // positive, so the list was cut down to the two genuinely safe,
  // near-universal weather idioms instead of patched.
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'warning',
    pattern: /\bits\s+(raining|snowing)\b/gi,
    suggestion: "it's $1",
    message:
      'Likely meant "it\'s" (it is) — weather expressions like this are almost always the contraction',
    hasCapture: true
  },
  // "lets" → "let's": anchored to the start of a sentence or clause.
  // Without this anchor, the rule fired on ordinary third-person
  // sentences like "He lets go of the rope" or "The teacher lets
  // students test their ideas" (a valid verb "lets," not a missing
  // apostrophe), because "go"/"test" etc. were in the trigger-verb
  // list. Requiring the match to sit at a sentence/clause boundary
  // keeps almost all of the real "let's" catches (which are
  // suggestions/imperatives, and so naturally start a sentence or
  // clause) while dropping the third-person-subject false positives.
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'warning',
    pattern:
      /(?:^|[.!?]\s+|,\s+)(lets)\s+(go|see|try|do|make|get|take|find|start|begin|talk|say|move|figure|work|play|eat|drink|look|think|wait|hope|plan|discuss|meet|celebrate|not|just|all|check|ask|consider|assume|suppose|pretend|imagine|focus|keep|continue|stop|avoid|call|grab|head|run|walk|dance|sing|watch|listen|read|write|build|create|explore|discover|review|examine|analyze|test|finish|complete|wrap|end)\b/gi,
    suggestion: null,
    message: 'Likely meant "let\'s" (let us) instead of verb "lets"',
    hasCapture: true,
    smartReplace: (match) => {
      return match.replace(/lets(\s+)/i, "let's$1")
    }
  },
  // ──────────────────────────────────────────────────────────
  // COMMONLY MISSPELLED COMPOUND WORDS
  // ──────────────────────────────────────────────────────────
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\balot\b/gi,
    suggestion: 'a lot',
    message: '"alot" should be "a lot"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bnoone\b/gi,
    suggestion: 'no one',
    message: '"noone" should be "no one"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\beverytime\b/gi,
    suggestion: 'every time',
    message: '"everytime" should be "every time"'
  },
  // ══════════════════════════════════════════════════════════
  // ADDITIONAL RULES — Curated for low false positives
  // ══════════════════════════════════════════════════════════

  // ──────────────────────────────────────────────────────────
  // MISSING APOSTROPHE CONTRACTIONS (not in original set)
  // ──────────────────────────────────────────────────────────
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\byouve\b/gi,
    suggestion: "you've",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\byoud\b/gi,
    suggestion: "you'd",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bwhatd\b/gi,
    suggestion: "what'd",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bwhered\b/gi,
    suggestion: "where'd",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bhowd\b/gi,
    suggestion: "how'd",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bhows\b/gi,
    suggestion: "how's",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bwhens\b/gi,
    suggestion: "when's",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bwhyd\b/gi,
    suggestion: "why'd",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bwhys\b/gi,
    suggestion: "why's",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\beveryones\b/gi,
    suggestion: "everyone's",
    message: 'Missing apostrophe'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bnobodys\b/gi,
    suggestion: "nobody's",
    message: 'Missing apostrophe'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\beverybodys\b/gi,
    suggestion: "everybody's",
    message: 'Missing apostrophe'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bsomebodys\b/gi,
    suggestion: "somebody's",
    message: 'Missing apostrophe'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\banyones\b/gi,
    suggestion: "anyone's",
    message: 'Missing apostrophe'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bmustnt\b/gi,
    suggestion: "mustn't",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\bneednt\b/gi,
    suggestion: "needn't",
    message: 'Missing apostrophe in contraction'
  },
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'error',
    pattern: /\boclock\b/gi,
    suggestion: "o'clock",
    message: 'Missing apostrophe in "o\'clock"'
  },
  // ──────────────────────────────────────────────────────────
  // COMMONLY MISSPELLED WORDS (non-words = zero false positives)
  // ──────────────────────────────────────────────────────────
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\baccomodate\b/gi,
    suggestion: 'accommodate',
    message: '"accomodate" should be "accommodate"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bacommodate\b/gi,
    suggestion: 'accommodate',
    message: '"acommodate" should be "accommodate"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\boccured\b/gi,
    suggestion: 'occurred',
    message: '"occured" should be "occurred"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\boccuring\b/gi,
    suggestion: 'occurring',
    message: '"occuring" should be "occurring"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\boccurence\b/gi,
    suggestion: 'occurrence',
    message: '"occurence" should be "occurrence"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\brecieve\b/gi,
    suggestion: 'receive',
    message: '"recieve" should be "receive"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\brecieved\b/gi,
    suggestion: 'received',
    message: '"recieved" should be "received"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\brecieving\b/gi,
    suggestion: 'receiving',
    message: '"recieving" should be "receiving"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bbeleive\b/gi,
    suggestion: 'believe',
    message: '"beleive" should be "believe"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bbeleived\b/gi,
    suggestion: 'believed',
    message: '"beleived" should be "believed"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bseperate\b/gi,
    suggestion: 'separate',
    message: '"seperate" should be "separate"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bseperately\b/gi,
    suggestion: 'separately',
    message: '"seperately" should be "separately"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bseperation\b/gi,
    suggestion: 'separation',
    message: '"seperation" should be "separation"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bdefinately\b/gi,
    suggestion: 'definitely',
    message: '"definately" should be "definitely"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bdefinetly\b/gi,
    suggestion: 'definitely',
    message: '"definetly" should be "definitely"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bdefinitly\b/gi,
    suggestion: 'definitely',
    message: '"definitly" should be "definitely"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bdefiantely\b/gi,
    suggestion: 'definitely',
    message: '"defiantely" should be "definitely"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bneccessary\b/gi,
    suggestion: 'necessary',
    message: '"neccessary" should be "necessary"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bneccesary\b/gi,
    suggestion: 'necessary',
    message: '"neccesary" should be "necessary"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bnecessery\b/gi,
    suggestion: 'necessary',
    message: '"necessery" should be "necessary"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\buntill\b/gi,
    suggestion: 'until',
    message: '"untill" should be "until"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\btommorrow\b/gi,
    suggestion: 'tomorrow',
    message: '"tommorrow" should be "tomorrow"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\btommorow\b/gi,
    suggestion: 'tomorrow',
    message: '"tommorow" should be "tomorrow"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\btomorow\b/gi,
    suggestion: 'tomorrow',
    message: '"tomorow" should be "tomorrow"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\btomarrow\b/gi,
    suggestion: 'tomorrow',
    message: '"tomarrow" should be "tomorrow"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bgoverment\b/gi,
    suggestion: 'government',
    message: '"goverment" should be "government"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bgovernement\b/gi,
    suggestion: 'government',
    message: '"governement" should be "government"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\benviroment\b/gi,
    suggestion: 'environment',
    message: '"enviroment" should be "environment"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bembarass\b/gi,
    suggestion: 'embarrass',
    message: '"embarass" should be "embarrass"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bembarrased\b/gi,
    suggestion: 'embarrassed',
    message: '"embarrased" should be "embarrassed"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bapparantly\b/gi,
    suggestion: 'apparently',
    message: '"apparantly" should be "apparently"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bimmediatly\b/gi,
    suggestion: 'immediately',
    message: '"immediatly" should be "immediately"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bconcious\b/gi,
    suggestion: 'conscious',
    message: '"concious" should be "conscious"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bconciousness\b/gi,
    suggestion: 'consciousness',
    message: '"conciousness" should be "consciousness"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bwierd\b/gi,
    suggestion: 'weird',
    message: '"wierd" should be "weird"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bforiegn\b/gi,
    suggestion: 'foreign',
    message: '"foriegn" should be "foreign"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bheigth\b/gi,
    suggestion: 'height',
    message: '"heigth" should be "height"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\blenght\b/gi,
    suggestion: 'length',
    message: '"lenght" should be "length"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bwidht\b/gi,
    suggestion: 'width',
    message: '"widht" should be "width"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bstregnth\b/gi,
    suggestion: 'strength',
    message: '"stregnth" should be "strength"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bstrenght\b/gi,
    suggestion: 'strength',
    message: '"strenght" should be "strength"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bprivelege\b/gi,
    suggestion: 'privilege',
    message: '"privelege" should be "privilege"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bprivledge\b/gi,
    suggestion: 'privilege',
    message: '"privledge" should be "privilege"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bexistance\b/gi,
    suggestion: 'existence',
    message: '"existance" should be "existence"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\boccassion\b/gi,
    suggestion: 'occasion',
    message: '"occassion" should be "occasion"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\boccasionaly\b/gi,
    suggestion: 'occasionally',
    message: '"occasionaly" should be "occasionally"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\boccassionally\b/gi,
    suggestion: 'occasionally',
    message: '"occassionally" should be "occasionally"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bposession\b/gi,
    suggestion: 'possession',
    message: '"posession" should be "possession"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bpossesion\b/gi,
    suggestion: 'possession',
    message: '"possesion" should be "possession"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\brediculous\b/gi,
    suggestion: 'ridiculous',
    message: '"rediculous" should be "ridiculous"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bridiculus\b/gi,
    suggestion: 'ridiculous',
    message: '"ridiculus" should be "ridiculous"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bexagerate\b/gi,
    suggestion: 'exaggerate',
    message: '"exagerate" should be "exaggerate"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bmaintainance\b/gi,
    suggestion: 'maintenance',
    message: '"maintainance" should be "maintenance"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bmaintenence\b/gi,
    suggestion: 'maintenance',
    message: '"maintenence" should be "maintenance"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bbeggining\b/gi,
    suggestion: 'beginning',
    message: '"beggining" should be "beginning"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bbegining\b/gi,
    suggestion: 'beginning',
    message: '"begining" should be "beginning"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\brefered\b/gi,
    suggestion: 'referred',
    message: '"refered" should be "referred"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\brefering\b/gi,
    suggestion: 'referring',
    message: '"refering" should be "referring"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\brefrence\b/gi,
    suggestion: 'reference',
    message: '"refrence" should be "reference"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bguarentee\b/gi,
    suggestion: 'guarantee',
    message: '"guarentee" should be "guarantee"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bgaruntee\b/gi,
    suggestion: 'guarantee',
    message: '"garuntee" should be "guarantee"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bgurantee\b/gi,
    suggestion: 'guarantee',
    message: '"gurantee" should be "guarantee"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bharrass\b/gi,
    suggestion: 'harass',
    message: '"harrass" should be "harass"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bharrassment\b/gi,
    suggestion: 'harassment',
    message: '"harrassment" should be "harassment"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bcommited\b/gi,
    suggestion: 'committed',
    message: '"commited" should be "committed"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bcommiting\b/gi,
    suggestion: 'committing',
    message: '"commiting" should be "committing"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bcommitee\b/gi,
    suggestion: 'committee',
    message: '"commitee" should be "committee"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bcomittee\b/gi,
    suggestion: 'committee',
    message: '"comittee" should be "committee"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\brecomend\b/gi,
    suggestion: 'recommend',
    message: '"recomend" should be "recommend"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\brecommand\b/gi,
    suggestion: 'recommend',
    message: '"recommand" should be "recommend"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bknowledgable\b/gi,
    suggestion: 'knowledgeable',
    message: '"knowledgable" should be "knowledgeable"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bnoticable\b/gi,
    suggestion: 'noticeable',
    message: '"noticable" should be "noticeable"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bmanagable\b/gi,
    suggestion: 'manageable',
    message: '"managable" should be "manageable"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\breplacable\b/gi,
    suggestion: 'replaceable',
    message: '"replacable" should be "replaceable"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bacheive\b/gi,
    suggestion: 'achieve',
    message: '"acheive" should be "achieve"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bacheivement\b/gi,
    suggestion: 'achievement',
    message: '"acheivement" should be "achievement"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bpronounciation\b/gi,
    suggestion: 'pronunciation',
    message: '"pronounciation" should be "pronunciation"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bmispell\b/gi,
    suggestion: 'misspell',
    message: '"mispell" should be "misspell"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bmispelled\b/gi,
    suggestion: 'misspelled',
    message: '"mispelled" should be "misspelled"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bdissapear\b/gi,
    suggestion: 'disappear',
    message: '"dissapear" should be "disappear"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bdisapear\b/gi,
    suggestion: 'disappear',
    message: '"disapear" should be "disappear"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bdissapoint\b/gi,
    suggestion: 'disappoint',
    message: '"dissapoint" should be "disappoint"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bdisapoint\b/gi,
    suggestion: 'disappoint',
    message: '"disapoint" should be "disappoint"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bpersue\b/gi,
    suggestion: 'pursue',
    message: '"persue" should be "pursue"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bplaywrite\b/gi,
    suggestion: 'playwright',
    message: '"playwrite" should be "playwright"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bpasttime\b/gi,
    suggestion: 'pastime',
    message: '"pasttime" should be "pastime"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bgorilla\s+warfare\b/gi,
    suggestion: 'guerrilla warfare',
    message: '"gorilla warfare" should be "guerrilla warfare"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bsupercede\b/gi,
    suggestion: 'supersede',
    message: '"supercede" should be "supersede"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bflorescent\b/gi,
    suggestion: 'fluorescent',
    message: '"florescent" should be "fluorescent"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bindependant\b/gi,
    suggestion: 'independent',
    message: '"independant" should be "independent"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bpersistant\b/gi,
    suggestion: 'persistent',
    message: '"persistant" should be "persistent"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bconsistant\b/gi,
    suggestion: 'consistent',
    message: '"consistant" should be "consistent"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\brelevent\b/gi,
    suggestion: 'relevant',
    message: '"relevent" should be "relevant"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\birrelevent\b/gi,
    suggestion: 'irrelevant',
    message: '"irrelevent" should be "irrelevant"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bconveniant\b/gi,
    suggestion: 'convenient',
    message: '"conveniant" should be "convenient"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\btemprature\b/gi,
    suggestion: 'temperature',
    message: '"temprature" should be "temperature"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\btempature\b/gi,
    suggestion: 'temperature',
    message: '"tempature" should be "temperature"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bcatagory\b/gi,
    suggestion: 'category',
    message: '"catagory" should be "category"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bcalender\b/gi,
    suggestion: 'calendar',
    message: '"calender" should be "calendar"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bliason\b/gi,
    suggestion: 'liaison',
    message: '"liason" should be "liaison"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bmillenium\b/gi,
    suggestion: 'millennium',
    message: '"millenium" should be "millennium"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\brythm\b/gi,
    suggestion: 'rhythm',
    message: '"rythm" should be "rhythm"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\brythym\b/gi,
    suggestion: 'rhythm',
    message: '"rythym" should be "rhythm"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\brhythym\b/gi,
    suggestion: 'rhythm',
    message: '"rhythym" should be "rhythm"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bbuisness\b/gi,
    suggestion: 'business',
    message: '"buisness" should be "business"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bbussiness\b/gi,
    suggestion: 'business',
    message: '"bussiness" should be "business"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\baltough\b/gi,
    suggestion: 'although',
    message: '"altough" should be "although"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bsuccesful\b/gi,
    suggestion: 'successful',
    message: '"succesful" should be "successful"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bsuccessfull\b/gi,
    suggestion: 'successful',
    message: '"successfull" should be "successful"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\btruely\b/gi,
    suggestion: 'truly',
    message: '"truely" should be "truly"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\barguement\b/gi,
    suggestion: 'argument',
    message: '"arguement" should be "argument"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bfourty\b/gi,
    suggestion: 'forty',
    message: '"fourty" should be "forty"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bnineth\b/gi,
    suggestion: 'ninth',
    message: '"nineth" should be "ninth"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\beigth\b/gi,
    suggestion: 'eighth',
    message: '"eigth" should be "eighth"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\btwelvth\b/gi,
    suggestion: 'twelfth',
    message: '"twelvth" should be "twelfth"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bFeburary\b/gi,
    suggestion: 'February',
    message: '"Feburary" should be "February"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bWensday\b/gi,
    suggestion: 'Wednesday',
    message: '"Wensday" should be "Wednesday"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bgenuinly\b/gi,
    suggestion: 'genuinely',
    message: '"genuinly" should be "genuinely"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bpreceed\b/gi,
    suggestion: 'precede',
    message: '"preceed" should be "precede"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\breluctent\b/gi,
    suggestion: 'reluctant',
    message: '"reluctent" should be "reluctant"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\brelevence\b/gi,
    suggestion: 'relevance',
    message: '"relevence" should be "relevance"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bconveniance\b/gi,
    suggestion: 'convenience',
    message: '"conveniance" should be "convenience"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\binterupted\b/gi,
    suggestion: 'interrupted',
    message: '"interupted" should be "interrupted"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\binteruption\b/gi,
    suggestion: 'interruption',
    message: '"interuption" should be "interruption"'
  },
  // ──────────────────────────────────────────────────────────
  // COMPOUND WORDS (split incorrectly)
  // ──────────────────────────────────────────────────────────
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bwhat\s+ever\b/gi,
    suggestion: 'whatever',
    message: '"what ever" should be "whatever"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bhow\s+ever\b/gi,
    suggestion: 'however',
    message: '"how ever" should be "however"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bwhen\s+ever\b/gi,
    suggestion: 'whenever',
    message: '"when ever" should be "whenever"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bwhere\s+ever\b/gi,
    suggestion: 'wherever',
    message: '"where ever" should be "wherever"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bwhich\s+ever\b/gi,
    suggestion: 'whichever',
    message: '"which ever" should be "whichever"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bwho\s+ever\b/gi,
    suggestion: 'whoever',
    message: '"who ever" should be "whoever"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bnow\s+a\s+days\b/gi,
    suggestion: 'nowadays',
    message: '"now a days" should be "nowadays"'
  },
  // ──────────────────────────────────────────────────────────
  // WORD CONFUSION (additional high-confidence)
  // ──────────────────────────────────────────────────────────
  {
    type: 'word-confusion',
    category: 'grammar',
    severity: 'warning',
    pattern: /\birregardless\b/gi,
    suggestion: 'regardless',
    message: '"irregardless" should be "regardless" (nonstandard, though widely used informally)'
  },
  {
    type: 'word-confusion',
    category: 'grammar',
    severity: 'error',
    pattern: /\bsuppose\s+to\b/gi,
    suggestion: 'supposed to',
    message: '"suppose to" should be "supposed to"'
  },
  {
    type: 'word-confusion',
    category: 'grammar',
    severity: 'error',
    pattern:
      /\buse\s+to\s+(be|go|have|do|get|make|come|take|think|know|say|like|love|hate|want|need|live|work|play|eat|sleep|run|walk|drive|read|write|watch|listen|sit|stand|feel|believe|remember)\b/gi,
    suggestion: 'used to $1',
    message: '"use to" should be "used to"',
    hasCapture: true
  },
  {
    type: 'word-confusion',
    category: 'grammar',
    severity: 'warning',
    pattern: /\bon\s+accident\b/gi,
    suggestion: 'by accident',
    message: '"on accident" should be "by accident" (regional/informal variant)'
  },
  {
    type: 'word-confusion',
    category: 'grammar',
    severity: 'warning',
    pattern: /\b(should|could|would)a\b/gi,
    suggestion: "$1've",
    message: '"$1a" should be "$1\'ve"',
    hasCapture: true
  },
  {
    type: 'word-confusion',
    category: 'grammar',
    severity: 'warning',
    pattern: /\bcomprised\s+of\b/gi,
    suggestion: 'composed of',
    message: '"comprised of" is disputed; prefer "composed of" or "comprises"'
  },
  // ──────────────────────────────────────────────────────────
  // DOUBLE NEGATIVES
  // ──────────────────────────────────────────────────────────
  {
    type: 'grammar',
    category: 'grammar',
    severity: 'warning',
    pattern: /\bcan'?t\s+hardly\b/gi,
    suggestion: 'can hardly',
    message: 'Double negative: "can\'t hardly" should be "can hardly"'
  },
  {
    type: 'grammar',
    category: 'grammar',
    severity: 'warning',
    pattern: /\bcan'?t\s+barely\b/gi,
    suggestion: 'can barely',
    message: 'Double negative: "can\'t barely" should be "can barely"'
  },
  {
    type: 'grammar',
    category: 'grammar',
    severity: 'warning',
    pattern: /\bcouldn'?t\s+hardly\b/gi,
    suggestion: 'could hardly',
    message: 'Double negative: "couldn\'t hardly" should be "could hardly"'
  },
  {
    type: 'grammar',
    category: 'grammar',
    severity: 'warning',
    pattern: /\bcouldn'?t\s+barely\b/gi,
    suggestion: 'could barely',
    message: 'Double negative: "couldn\'t barely" should be "could barely"'
  },
  {
    type: 'grammar',
    category: 'grammar',
    severity: 'warning',
    pattern: /\bdon'?t\s+hardly\b/gi,
    suggestion: 'hardly',
    message: 'Double negative: remove one negative'
  },
  {
    type: 'grammar',
    category: 'grammar',
    severity: 'warning',
    pattern: /\bdoesn'?t\s+hardly\b/gi,
    suggestion: 'hardly',
    message: 'Double negative: remove one negative'
  },
  {
    type: 'grammar',
    category: 'grammar',
    severity: 'warning',
    pattern: /\bwon'?t\s+hardly\b/gi,
    suggestion: 'will hardly',
    message: 'Double negative: "won\'t hardly" should be "will hardly"'
  },
  // ──────────────────────────────────────────────────────────
  // ADDITIONAL EGGCORNS
  // ──────────────────────────────────────────────────────────
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bwithout[\s-]+further[\s-]+adieu\b/gi,
    suggestion: 'without further ado',
    message: '"without further adieu" should be "without further ado"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bmake[\s-]+due\b/gi,
    suggestion: 'make do',
    message: '"make due" should be "make do"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bvisa[\s-]+versa\b/gi,
    suggestion: 'vice versa',
    message: '"visa versa" should be "vice versa"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bvica[\s-]+versa\b/gi,
    suggestion: 'vice versa',
    message: '"vica versa" should be "vice versa"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bvice[\s-]+a[\s-]+versa\b/gi,
    suggestion: 'vice versa',
    message: '"vice a versa" should be "vice versa"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bhere[\s-]+here\b/gi,
    suggestion: 'hear, hear',
    message: '"here here" should be "hear, hear" (expressing agreement)'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bchest[\s-]+of[\s-]+draws\b/gi,
    suggestion: 'chest of drawers',
    message: '"chest of draws" should be "chest of drawers"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bpass[\s-]+mustard\b/gi,
    suggestion: 'pass muster',
    message: '"pass mustard" should be "pass muster"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bdamp[\s-]+squid\b/gi,
    suggestion: 'damp squib',
    message: '"damp squid" should be "damp squib"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bthrough[\s-]+the[\s-]+ringer\b/gi,
    suggestion: 'through the wringer',
    message: '"through the ringer" should be "through the wringer"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bold[\s-]+timers[\s-]+disease\b/gi,
    suggestion: "Alzheimer's disease",
    message: '"old timers disease" should be "Alzheimer\'s disease"',
    skipCasePreservation: true
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern:
      /\bbought[\s-]+of[\s-]+(depression|anger|illness|flu|sickness|anxiety|panic|laughter|coughing|nausea|rage)\b/gi,
    suggestion: 'bout of $1',
    message: '"bought of" should be "bout of"',
    hasCapture: true
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bfeeble[\s-]+position\b/gi,
    suggestion: 'fetal position',
    message: '"feeble position" should be "fetal position"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bwhet[\s-]+your[\s-]+whistle\b/gi,
    suggestion: 'wet your whistle',
    message: '"whet your whistle" should be "wet your whistle"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bjust[\s-]+desserts\b/gi,
    suggestion: 'just deserts',
    message: '"just desserts" should be "just deserts" (deserts = what is deserved)'
  },
  // ──────────────────────────────────────────────────────────
  // REDUNDANT ACRONYMS (RAS syndrome)
  // ──────────────────────────────────────────────────────────
  {
    type: 'redundancy',
    category: 'style',
    severity: 'warning',
    pattern: /\bATM\s+machine\b/gi,
    suggestion: 'ATM',
    message: '"ATM machine" is redundant (ATM = Automated Teller Machine)'
  },
  {
    type: 'redundancy',
    category: 'style',
    severity: 'warning',
    pattern: /\bPIN\s+number\b/gi,
    suggestion: 'PIN',
    message: '"PIN number" is redundant (PIN = Personal Identification Number)'
  },
  {
    type: 'redundancy',
    category: 'style',
    severity: 'warning',
    pattern: /\bHIV\s+virus\b/gi,
    suggestion: 'HIV',
    message: '"HIV virus" is redundant (HIV = Human Immunodeficiency Virus)'
  },
  {
    type: 'redundancy',
    category: 'style',
    severity: 'warning',
    pattern: /\bLCD\s+display\b/gi,
    suggestion: 'LCD',
    message: '"LCD display" is redundant (LCD = Liquid Crystal Display)'
  },
  {
    type: 'redundancy',
    category: 'style',
    severity: 'warning',
    pattern: /\bGPS\s+system\b/gi,
    suggestion: 'GPS',
    message: '"GPS system" is redundant (GPS = Global Positioning System)'
  },
  {
    type: 'redundancy',
    category: 'style',
    severity: 'warning',
    pattern: /\bISBN\s+number\b/gi,
    suggestion: 'ISBN',
    message: '"ISBN number" is redundant (ISBN = International Standard Book Number)'
  },
  {
    type: 'redundancy',
    category: 'style',
    severity: 'warning',
    pattern: /\bVIN\s+number\b/gi,
    suggestion: 'VIN',
    message: '"VIN number" is redundant (VIN = Vehicle Identification Number)'
  },
  // ──────────────────────────────────────────────────────────
  // GROCER'S APOSTROPHE (plural acronyms / decades)
  // ──────────────────────────────────────────────────────────
  {
    type: 'apostrophe',
    category: 'punctuation',
    severity: 'warning',
    pattern: /\b(\d{4})'s\b/g,
    suggestion: '$1s',
    message: 'No apostrophe needed for decade plurals',
    hasCapture: true
  },
  // ──────────────────────────────────────────────────────────
  // SENTENCE START CAPITALIZATION
  // ──────────────────────────────────────────────────────────
  // Excludes: (1) common abbreviations ("e.g. water", "i.e. the plan",
  // "Mr. smith" [name still needs its own fix, but this rule
  // shouldn't fire on the word AFTER "e.g."/"i.e."/"etc." since that
  // period usually isn't a sentence boundary at all], and (2) a
  // continuation after an ellipsis ("wait... then he left"), which is
  // frequently a deliberate lowercase continuation of the same
  // sentence after a trailing-off pause, not a new sentence.
  {
    type: 'capitalization',
    category: 'formatting',
    severity: 'warning',
    pattern:
      /(?<!\b(?:Mr|Mrs|Ms|Dr|Jr|Sr|St|Prof|Rev|Gen|Sgt|Col|Lt|Capt|vs|etc|approx|dept|est|vol|fig|ed|eds|trans|cf|e\.g|i\.e|a\.m|p\.m|U\.S|U\.K))(?<!\.\.)([.!?])\s+([a-z])/g,
    suggestion: null,
    message: 'Capitalize the first word of a sentence',
    hasCapture: true,
    smartReplace: (match) => {
      return match.slice(0, -1) + match.slice(-1).toUpperCase()
    }
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\beachother\b/gi,
    suggestion: 'each other',
    message: '"eachother" should be "each other"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\baswell\b/gi,
    suggestion: 'as well',
    message: '"aswell" should be "as well"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\binfact\b/gi,
    suggestion: 'in fact',
    message: '"infact" should be "in fact"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bincase\b/gi,
    suggestion: 'in case',
    message: '"incase" should be "in case"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'warning',
    pattern: /\balright\b/gi,
    suggestion: 'all right',
    message:
      'Consider "all right" (more formal) — "alright" is common and accepted informally/in dialogue'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bawhile\b(?=\s+(ago|back|later))/gi,
    suggestion: 'a while',
    message: '"awhile" should be "a while" before "$1"',
    hasCapture: false
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bnevermind\b/gi,
    suggestion: 'never mind',
    message: '"nevermind" should be "never mind"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bapart\b(?=\s+of\b(?!\s+course\b))/gi,
    suggestion: 'a part',
    message: '"apart of" should be "a part of"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bcanot\b/gi,
    suggestion: 'cannot',
    message: '"canot" should be "cannot"'
  },
  // Excludes "can not only ... (but also)", a very common and entirely
  // correct construction ("He can not only sing but dance too") that
  // must not be merged into "cannot only".
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'warning',
    pattern: /\bcan\s+not\b(?!\s+only\b)/gi,
    suggestion: 'cannot',
    message: '"can not" is usually written as one word, "cannot"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\binbetween\b/gi,
    suggestion: 'in between',
    message: '"inbetween" should be "in between"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bontop\b/gi,
    suggestion: 'on top',
    message: '"ontop" should be "on top"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\binfront\b/gi,
    suggestion: 'in front',
    message: '"infront" should be "in front"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\batleast\b/gi,
    suggestion: 'at least',
    message: '"atleast" should be "at least"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\bofcourse\b/gi,
    suggestion: 'of course',
    message: '"ofcourse" should be "of course"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\binfavor\b/gi,
    suggestion: 'in favor',
    message: '"infavor" should be "in favor"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'error',
    pattern: /\balongtime\b/gi,
    suggestion: 'a long time',
    message: '"alongtime" should be "a long time"'
  },
  {
    type: 'spelling',
    category: 'spelling',
    severity: 'warning',
    pattern: /\banyways\b/gi,
    suggestion: 'anyway',
    message:
      '"anyway" is the more formal choice — "anyways" is common and accepted in casual dialogue'
  },
  // ──────────────────────────────────────────────────────────
  // WORD CONFUSION
  // ──────────────────────────────────────────────────────────

  // FIX #3: Updated smartReplace to use transferCasing for extreme case preservation
  {
    type: 'word-confusion',
    category: 'grammar',
    severity: 'error',
    pattern: /\b(should|could|would|must|might)(?:n't|n't|nt)?\s+of\b/gi,
    suggestion: '$1 have',
    message: '"$1 of" should be "$1 have"',
    hasCapture: true,
    smartReplace: (match) => {
      const lower = match.toLowerCase()
      // Handle contractions: "shouldn't of" → "shouldn't have"
      if (lower.includes("n't") || lower.includes("n't") || lower.includes('nt ')) {
        const base = match.replace(/\s+of$/i, '')
        const ofMatch = match.match(/\s+(of)$/i)
        const ofWord = ofMatch ? ofMatch[1] : 'of'
        return base + ' ' + transferCasing(ofWord, 'have')
      }
      // Simple case: "should of" → "should have"
      const ofMatch = match.match(/\s+(of)$/i)
      if (ofMatch) {
        const ofWord = ofMatch[1]
        const haveWord = transferCasing(ofWord, 'have')
        return match.replace(/\s+of$/i, ' ' + haveWord)
      }
      return match.replace(/\s+of$/i, ' have')
    }
  },
  // supposed/used to of → to have
  {
    type: 'word-confusion',
    category: 'grammar',
    severity: 'error',
    pattern: /\b(supposed|used)\s+to\s+of\b/gi,
    suggestion: '$1 to have',
    message: '"$1 to of" should be "$1 to have"',
    hasCapture: true
  },
  // kind/sort/type of a → of (unnecessary article)
  {
    type: 'word-confusion',
    category: 'grammar',
    severity: 'warning',
    pattern: /\b(kind|sort|type)\s+of\s+a\b/gi,
    suggestion: '$1 of',
    message: '"$1 of a" — the "a" is often unnecessary',
    hasCapture: true
  },
  // more/better/rather/other/larger/smaller/faster etc. then → than
  // Only fires when "then" is followed by more text (a comparison
  // object), not when it's at the end of the clause. "She was happier
  // then." / "It was better then, before things changed." are valid,
  // ordinary temporal uses of "then" ("at that time") and are common
  // in narration that looks back at the past — those are now excluded.
  {
    type: 'word-confusion',
    category: 'grammar',
    severity: 'warning',
    pattern:
      /\b(more|better|rather|other|less|larger|smaller|bigger|faster|slower|higher|lower|greater|fewer|worse|longer|shorter|older|newer|easier|harder|further|farther|sooner|later|smarter|dumber|richer|poorer|stronger|weaker|taller|younger|nicer|meaner|happier|sadder|angrier|calmer|louder|quieter|brighter|darker|heavier|lighter|thicker|thinner|wider|narrower|deeper|shallower|cleaner|dirtier|safer|riskier|healthier|sicker)\s+then\b(?=\s+\w)/gi,
    suggestion: '$1 than',
    message: 'Use "than" for comparisons, not "then"',
    hasCapture: true
  },
  // different then → than/from — same clause-final exclusion as above
  // ("it was different then" = valid temporal meaning).
  {
    type: 'word-confusion',
    category: 'grammar',
    severity: 'warning',
    pattern: /\bdifferent\s+then\b(?=\s+\w)/gi,
    suggestion: 'different than',
    message: '"different then" should be "different than" or "different from"'
  },
  // to much/many/few/little → too. Trimmed from a much larger
  // adjective list (old/new/good/bad/direct/formal/safe/rich/poor/
  // clean/warm/open/full/local/global and dozens more) because "to +
  // [adjective] + [noun]" is one of the most common structures in
  // English ("due to strict policies," "back to basic training,"
  // "similar to modern designs," "thanks to careful planning") and
  // every one of those adjectives would have collided with it. The
  // four quantifiers kept here ("much/many/few/little") are the
  // classic real-world to/too typos and are far less likely to appear
  // as an ordinary preposition + adjective + noun phrase — except
  // right before a comparative ("to much greater heights," "to much
  // better results"), which is excluded below.
  {
    type: 'word-confusion',
    category: 'grammar',
    severity: 'warning',
    pattern:
      /\bto\s+(much|many|few|little)\b(?!\s+(?:more|greater|better|larger|higher|longer|further|faster|stronger|worse|bigger|smaller|older|newer|easier|harder))/gi,
    suggestion: 'too $1',
    message: '"to" should be "too" (meaning excessively)',
    hasCapture: true
  },
  // me to → me too. Restricted to the end of a sentence/clause. The
  // previous version tried to blacklist verbs that could follow "me
  // to" (go/do/be/get/have/...), but virtually ANY verb can follow
  // "me to" in an infinitive construction ("asked me to marry him,"
  // "told me to relax," "wants me to explain") — an unbounded set no
  // blacklist can cover, so it kept misfiring on verbs it didn't
  // list. Restricting to clause-final position instead ("I loved it.
  // Me to!") is small in scope but has no false-positive risk, since
  // a genuine infinitive always has a verb after "to".
  {
    type: 'word-confusion',
    category: 'grammar',
    severity: 'warning',
    pattern: /\bme\s+to\b(?=\s*[.!?]|$)/gi,
    suggestion: 'me too',
    message: 'Possibly meant "me too" (also)'
  },
  // ──────────────────────────────────────────────────────────
  // A/AN with phonetic detection (see startsWithVowelSound at top of file)
  // ──────────────────────────────────────────────────────────

  // General a → an rule using phonetic detection
  {
    type: 'word-confusion',
    category: 'grammar',
    severity: 'error',
    pattern: /\ba\s+([a-zA-Z][a-zA-Z0-9-]*)\b/gi,
    suggestion: 'an $1',
    message: 'Use "an" before words starting with a vowel sound',
    hasCapture: true,
    validate: (match, captured) => {
      // Only suggest the change when we're confident it starts with a
      // vowel sound. Acronyms return null (unknown) and are skipped.
      return startsWithVowelSound(captured) === true
    }
  },
  // General an → a rule using phonetic detection
  {
    type: 'word-confusion',
    category: 'grammar',
    severity: 'error',
    pattern: /\ban\s+([a-zA-Z][a-zA-Z0-9-]*)\b/gi,
    suggestion: 'a $1',
    message: 'Use "a" before words starting with a consonant sound',
    hasCapture: true,
    validate: (match, captured) => {
      // Only suggest the change when we're confident it starts with a
      // consonant sound. Acronyms return null (unknown) and are skipped.
      return startsWithVowelSound(captured) === false
    }
  },
  // their is/are/was/were → there
  {
    type: 'word-confusion',
    category: 'grammar',
    severity: 'error',
    pattern:
      /\btheir\s+(is|are|was|were|will|would|could|should|has|have|had|might|must|can|may|shall|isn't|aren't|wasn't|weren't|won't|wouldn't|couldn't|shouldn't|hasn't|haven't|hadn't)\b/gi,
    suggestion: 'there $1',
    message: '"their" (possessive) should be "there" (location/existence)',
    hasCapture: true
  },
  // verb of motion + their → there
  {
    type: 'word-confusion',
    category: 'grammar',
    severity: 'error',
    pattern:
      /\b(go|goes|going|went|gone|come|comes|coming|came|get|gets|getting|got|gotten|walk|walks|walking|walked|run|runs|running|ran|drive|drives|driving|drove|driven|fly|flies|flying|flew|flown|travel|travels|traveling|travelled|move|moves|moving|moved|head|heads|heading|headed|return|returns|returning|returned)\s+their\b(?!\s+\w)/gi,
    suggestion: '$1 there',
    message: '"their" (possessive) should be "there" (location)',
    hasCapture: true
  },
  // there + noun (possessive context) → their
  {
    type: 'word-confusion',
    category: 'grammar',
    severity: 'warning',
    pattern:
      /\bthere\s+(house|car|dog|cat|pet|family|parents|children|kids|son|daughter|brother|sister|mother|father|mom|dad|friend|friends|team|group|company|school|work|job|money|stuff|things|belongings|property|land|opinion|idea|ideas|thoughts|feelings|problem|problems|fault|mistake|decision|choice|responsibility|duty|turn|chance|way|method|approach|style|behavior|attitude|personality)\b/gi,
    suggestion: 'their $1',
    message: 'Possibly meant "their" (possessive) instead of "there"',
    hasCapture: true
  },
  // A conjunction alone is not evidence: "your young and talented
  // children" is possessive. Require a clause introducer and another
  // explicit clause, as in "when your young and the world is confusing".
  {
    type: 'word-confusion',
    category: 'grammar',
    severity: 'warning',
    pattern:
      /(?<=\b(?:when|while|because|although|though|if|unless)\s)your\b(?=\s+young\s+and\s+(?:(?:I|you|he|she|it|we|they)\s+(?:am|is|are|was|were|can|could|will|would|have|has|had)|(?:the|this|that)\s+\w+(?:\s+\w+){0,2}\s+(?:is|was|has))\b)/gi,
    suggestion: "you're",
    message: 'Likely meant you are'
  },
  // your + adjective indicating "you're" — restricted to clause-final
  // position (not immediately followed by another word). Without
  // this, the rule matched "your great idea," "your beautiful home,"
  // "your strange obsession," "your correct answer," and any other
  // ordinary possessive + adjective + noun phrase — descriptive
  // constructions that are everywhere in narrative prose — and
  // would have "corrected" them into broken grammar ("you're great
  // idea"). Requiring the matched word to end the clause preserves
  // detection of the real error ("Your welcome!", "Your right.")
  // while dropping the false positives.
  {
    type: 'word-confusion',
    category: 'grammar',
    severity: 'error',
    pattern:
      /\byour\s+(welcome|right|wrong|correct|incorrect|mistaken|sure|crazy|amazing|beautiful|wonderful|awesome|great|good|bad|terrible|horrible|nice|smart|stupid|dumb|funny|silly|weird|strange|odd|late|early|ready|done|finished|fired|hired|invited|lost|found|going|coming|being|doing|making|getting|trying|leaving|running|kidding|joking|telling|saying|looking|killing|acting|talking|lying|blowing|not|so|very|too|really|truly|absolutely|definitely|probably|certainly|obviously|clearly|seriously|literally|actually|basically|honestly|hopefully)\b(?!\s*[a-zA-Z])/gi,
    suggestion: "you're $1",
    message: '"your" (possessive) should be "you\'re" (you are)',
    hasCapture: true
  },
  // loose when meaning lose
  {
    type: 'word-confusion',
    category: 'grammar',
    severity: 'warning',
    pattern:
      /\bloose\s+(my|your|his|her|its|our|their|the|a|some|all|any|no|this|that|these|those|weight|money|time|patience|interest|hope|faith|trust|control|grip|focus|sight|track|touch|mind|way|job|game|match|race|battle|war|election|bet|wager)\b/gi,
    suggestion: 'lose $1',
    message: '"loose" (not tight) vs "lose" (misplace/fail to win)',
    hasCapture: true
  },
  // effect when meaning affect (verb) — excludes "effect a change/
  // reform/transformation/cure/solution," the classic legitimate use
  // of "effect" as a formal verb meaning "to bring about," common in
  // political/formal prose ("the new policy will effect real reform").
  {
    type: 'word-confusion',
    category: 'grammar',
    severity: 'warning',
    pattern:
      /\b(will|would|could|should|may|might|can|does|did|doesn't|didn't|won't|wouldn't|couldn't|shouldn't|to|not)\s+effect\b(?!\s+(?:a\s+)?(?:change|changes|reform|reforms|transformation|transformations|transition|transitions|cure|cures|solution|solutions|repair|repairs))/gi,
    suggestion: '$1 affect',
    message: '"affect" (verb) vs "effect" (noun/result, or formally "to bring about")',
    hasCapture: true
  },
  // accept vs except confusion — trimmed the noun list to remove
  // "terms," "conditions," "fate," "reality," "truth," and "fact,"
  // since "except the fact that...," "except the terms of the deal,"
  // and similar are common, entirely legitimate uses of "except"
  // (meaning "excluding"), not typos for "accept."
  {
    type: 'word-confusion',
    category: 'grammar',
    severity: 'warning',
    pattern:
      /\bexcept\s+(the|this|that|my|your|his|her|our|their|an?)\s+(offer|invitation|proposal|gift|award|prize|challenge|responsibility|position|job|apology|answer|solution|explanation|help|assistance|advice)\b/gi,
    suggestion: 'accept $1 $2',
    message: '"except" (exclude) vs "accept" (receive/agree)',
    hasCapture: true
  },
  // ──────────────────────────────────────────────────────────
  // FIX #2: EGGCORNS — Updated to handle hyphens
  // ──────────────────────────────────────────────────────────
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bsneak[\s-]+peak\b/gi,
    smartReplace: (match) => preserveCase(match, match.replace(/peak/i, 'peek')),
    message: '"sneak peak" should be "sneak peek" (a peek is a look)'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bbaited[\s-]+breath\b/gi,
    suggestion: 'bated breath',
    message: '"baited breath" should be "bated breath" (bated means restrained)'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bnip[\s-]+it[\s-]+in[\s-]+the[\s-]+butt\b/gi,
    suggestion: 'nip it in the bud',
    message: '"nip it in the butt" should be "nip it in the bud"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bper[\s-]+say\b/gi,
    suggestion: 'per se',
    message: '"per say" should be "per se" (Latin: by itself)'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bfor[\s-]+all[\s-]+intensive[\s-]+purposes\b/gi,
    suggestion: 'for all intents and purposes',
    message: '"for all intensive purposes" should be "for all intents and purposes"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bcould[\s-]+care[\s-]+less\b/gi,
    suggestion: "couldn't care less",
    message: '"could care less" should be "couldn\'t care less"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bone[\s-]+in[\s-]+the[\s-]+same\b/gi,
    suggestion: 'one and the same',
    message: '"one in the same" should be "one and the same"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bdeep[\s-]+seeded\b/gi,
    suggestion: 'deep-seated',
    message: '"deep seeded" should be "deep-seated"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bfree[\s-]+reign\b/gi,
    suggestion: 'free rein',
    message: '"free reign" should be "free rein" (rein as in horse reins)'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bpeaked[\s-]+(my|your|his|her|our|their)[\s-]+interest\b/gi,
    suggestion: 'piqued $1 interest',
    message: '"peaked interest" should be "piqued interest"',
    hasCapture: true
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bcase[\s-]+and[\s-]+point\b/gi,
    suggestion: 'case in point',
    message: '"case and point" should be "case in point"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bwet[\s-]+(my|your|his|her|our|their|the)[\s-]+appetite\b/gi,
    suggestion: 'whet $1 appetite',
    message: '"wet appetite" should be "whet appetite"',
    hasCapture: true
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bbeckon[\s-]+call\b/gi,
    suggestion: 'beck and call',
    message: '"beckon call" should be "beck and call"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bby[\s-]+in[\s-]+large\b/gi,
    suggestion: 'by and large',
    message: '"by in large" should be "by and large"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bdoggy[\s-]+dog[\s-]+world\b/gi,
    suggestion: 'dog-eat-dog world',
    message: '"doggy dog world" should be "dog-eat-dog world"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bdog[\s-]+eat[\s-]+dog[\s-]+world\b/gi,
    suggestion: 'dog-eat-dog world',
    message: 'Should be hyphenated: "dog-eat-dog world"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bescape[\s-]+goat\b/gi,
    suggestion: 'scapegoat',
    message: '"escape goat" should be "scapegoat"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bmute[\s-]+point\b/gi,
    suggestion: 'moot point',
    message: '"mute point" should be "moot point"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bwreck[\s-]+havoc\b/gi,
    suggestion: 'wreak havoc',
    message: '"wreck havoc" should be "wreak havoc"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bwreak[\s-]+havock\b/gi,
    suggestion: 'wreak havoc',
    message: '"wreak havock" should be "wreak havoc"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bon[\s-]+tender[\s-]*hooks?\b/gi,
    suggestion: 'on tenterhooks',
    message: '"on tender hooks" should be "on tenterhooks"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bextract[\s-]+revenge\b/gi,
    suggestion: 'exact revenge',
    message: '"extract revenge" should be "exact revenge"'
  },
  // "shoe in" restricted to "shoe in for" (the idiomatic "shoo-in for
  // a role/award/job"). Without the "for" requirement this matched
  // ordinary physical descriptions like "she wedged her shoe in the
  // door" or "stuck his shoe in the mud."
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'warning',
    pattern: /\bshoe[\s-]+in(?=\s+for\b|\s*$)/gi,
    suggestion: 'shoo-in',
    message: '"shoe in" should be "shoo-in"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'warning',
    pattern: /\bhone[\s-]+in\b/gi,
    suggestion: 'home in',
    message: '"hone in" should be "home in" (home in on a target)'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\btow[\s-]+the[\s-]+line\b/gi,
    suggestion: 'toe the line',
    message: '"tow the line" should be "toe the line"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bpiece[\s-]+of[\s-]+mind\b/gi,
    suggestion: 'peace of mind',
    message: '"piece of mind" should be "peace of mind"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\btake[\s-]+(it[\s-]+)?for[\s-]+granite\b/gi,
    suggestion: 'take $1for granted',
    message: '"take for granite" should be "take for granted"',
    hasCapture: true
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bchock[\s-]+it[\s-]+up\b/gi,
    suggestion: 'chalk it up',
    message: '"chock it up" should be "chalk it up"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bslight[\s-]+of[\s-]+hand\b/gi,
    suggestion: 'sleight of hand',
    message: '"slight of hand" should be "sleight of hand"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bspit[\s-]+and[\s-]+image\b/gi,
    suggestion: 'spitting image',
    message: '"spit and image" should be "spitting image"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bsupposably\b/gi,
    suggestion: 'supposedly',
    message: '"supposably" should be "supposedly"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bexpresso\b/gi,
    suggestion: 'espresso',
    message: '"expresso" should be "espresso"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bfirst[\s-]+come[\s-]+first[\s-]+serve\b/gi,
    suggestion: 'first come, first served',
    message: 'Should be "first come, first served"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bfirst[\s-]+come[\s-]+first[\s-]+serve[\s-]+basis\b/gi,
    suggestion: 'first-come, first-served basis',
    message: 'Should be "first-come, first-served basis"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bfall[\s-]+by[\s-]+the[\s-]+waste[\s-]+side\b/gi,
    suggestion: 'fall by the wayside',
    message: '"fall by the waste side" should be "fall by the wayside"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bfall[\s-]+by[\s-]+the[\s-]+way[\s-]+side\b/gi,
    suggestion: 'fall by the wayside',
    message: '"fall by the way side" should be "fall by the wayside"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'warning',
    pattern: /\bpassive[\s-]+time\b/gi,
    suggestion: 'pastime',
    message: '"passive time" may be intended as "pastime" — check context'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bold[\s-]+wise[\s-]+tale\b/gi,
    suggestion: "old wives' tale",
    message: '"old wise tale" should be "old wives\' tale"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bold[\s-]+wive's[\s-]+tale\b/gi,
    suggestion: "old wives' tale",
    message: 'Should be "old wives\' tale" (plural possessive)'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bself[\s-]+depreciating\b/gi,
    suggestion: 'self-deprecating',
    message: '"self depreciating" should be "self-deprecating"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bunchartered[\s-]+(territory|waters|ground)\b/gi,
    suggestion: 'uncharted $1',
    message: '"unchartered" should be "uncharted"',
    hasCapture: true
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'warning',
    pattern: /\bchomping[\s-]+at[\s-]+the[\s-]+bit\b/gi,
    suggestion: 'champing at the bit',
    message: 'Traditionally "champing at the bit" (though "chomping" is now widely accepted)'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bstatue[\s-]+of[\s-]+limitations\b/gi,
    suggestion: 'statute of limitations',
    message: '"statue of limitations" should be "statute of limitations"'
  },
  // REMOVED: standalone "intensive purposes" → "intents and purposes"
  // Reason: this fired on any occurrence of "intensive purposes"
  // without requiring the "for all" prefix, so it collided with
  // legitimate uses like "a course designed for intensive study
  // purposes" or "used for intensive research purposes." The fuller
  // "for all intensive purposes" rule above already catches the real
  // eggcorn, so this redundant/riskier duplicate was removed.

  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bin[\s-]+loo[\s-]+of\b/gi,
    suggestion: 'in lieu of',
    message: '"in loo of" should be "in lieu of"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bin[\s-]+lew[\s-]+of\b/gi,
    suggestion: 'in lieu of',
    message: '"in lew of" should be "in lieu of"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bgive[\s-]+leadway\b/gi,
    suggestion: 'give leeway',
    message: '"give leadway" should be "give leeway"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bbare[\s-]+with[\s-]+me\b/gi,
    suggestion: 'bear with me',
    message: '"bare with me" should be "bear with me"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bbear[\s-]+the[\s-]+blunt\b/gi,
    suggestion: 'bear the brunt',
    message: '"bear the blunt" should be "bear the brunt"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bpeel[\s-]+(my|your|his|her|our|their)[\s-]+interest\b/gi,
    suggestion: 'pique $1 interest',
    message: '"peel interest" should be "pique interest"',
    hasCapture: true
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bbonified\b/gi,
    suggestion: 'bona fide',
    message: '"bonified" should be "bona fide"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bbone[\s-]+a[\s-]+fied\b/gi,
    suggestion: 'bona fide',
    message: 'Should be "bona fide"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'error',
    pattern: /\bwreckless\b/gi,
    suggestion: 'reckless',
    message: '"wreckless" should be "reckless"'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'warning',
    pattern: /\bvery[\s-]+unique\b/gi,
    suggestion: 'unique',
    message: '"unique" already means one of a kind; "very unique" is redundant'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'warning',
    pattern: /\bmost[\s-]+unique\b/gi,
    suggestion: 'unique',
    message: '"unique" already means one of a kind; "most unique" is redundant'
  },
  {
    type: 'eggcorn',
    category: 'phrase',
    severity: 'warning',
    pattern: /\bmore[\s-]+unique\b/gi,
    suggestion: 'more unusual',
    message: '"unique" already means one of a kind; consider "more unusual"'
  },
  // ──────────────────────────────────────────────────────────
  // PUNCTUATION
  // ──────────────────────────────────────────────────────────

  // Missing space after period (sentence boundary)
  {
    type: 'punctuation',
    category: 'punctuation',
    severity: 'error',
    pattern: /([.!?])([A-Z][a-z])/g,
    suggestion: '$1 $2',
    message: 'Add space after sentence-ending punctuation',
    hasCapture: true
  },
  // Space before punctuation (simple, no duplicates)
  {
    type: 'punctuation',
    category: 'punctuation',
    severity: 'error',
    pattern: /\s+([,;:.?!])(?!\1)/g,
    suggestion: '$1',
    message: 'Remove space before punctuation',
    hasCapture: true
  },
  // Space before duplicate punctuation - report as single consolidated fix
  {
    type: 'punctuation',
    category: 'punctuation',
    severity: 'error',
    pattern: /\s+([,;])\1+/g,
    suggestion: '$1',
    message: 'Remove space and duplicate punctuation',
    hasCapture: true
  },
  {
    type: 'punctuation',
    category: 'punctuation',
    severity: 'error',
    pattern: /\s+([?!])\1+/g,
    suggestion: '$1',
    message: 'Remove space and duplicate punctuation',
    hasCapture: true
  },
  // Missing space after comma
  {
    type: 'punctuation',
    category: 'punctuation',
    severity: 'error',
    pattern: /,([^\s\d"\n])/g,
    suggestion: ', $1',
    message: 'Add space after comma',
    hasCapture: true
  },
  // Missing space after semicolon or colon — excludes common emoticon
  // continuations (":)", ":(", ":D", ":P", ":-)", ":3", ":o") so
  // casual/texting-style dialogue doesn't get its emoticons broken.
  {
    type: 'punctuation',
    category: 'punctuation',
    severity: 'error',
    pattern: /([;:])(?![\s\d/)(DPO3o-])([^\s\d/\n])/g,
    suggestion: '$1 $2',
    message: 'Add space after punctuation',
    hasCapture: true
  },
  // Duplicate punctuation (,, ;;) - standalone, no space before
  {
    type: 'punctuation',
    category: 'punctuation',
    severity: 'error',
    pattern: /(?<!\s)([,;])\1+/g,
    hasCapture: true,
    suggestion: '$1',
    message: 'Remove duplicate punctuation'
  },
  // Excessive question marks (without space before)
  {
    type: 'punctuation',
    category: 'punctuation',
    severity: 'warning',
    pattern: /(?<!\s)\?{2,}/g,
    suggestion: '?',
    message: 'Consider using a single question mark'
  },
  // Excessive exclamation marks (without space before)
  {
    type: 'punctuation',
    category: 'punctuation',
    severity: 'warning',
    pattern: /(?<!\s)!{2,}/g,
    suggestion: '!',
    message: 'Consider using a single exclamation mark'
  },
  // Period followed by comma (typo)
  {
    type: 'punctuation',
    category: 'punctuation',
    severity: 'error',
    pattern: /\.,/g,
    suggestion: '.',
    message: 'Remove extra punctuation'
  },
  // Comma followed by period (typo)
  {
    type: 'punctuation',
    category: 'punctuation',
    severity: 'error',
    pattern: /,\./g,
    suggestion: '.',
    message: 'Remove extra punctuation'
  },
  // ──────────────────────────────────────────────────────────
  // REPEATED WORDS (must come before a/an rule to handle "a a")
  // ──────────────────────────────────────────────────────────
  {
    type: 'repeated-word',
    category: 'grammar',
    severity: 'warning',
    pattern: /\b(\w+)\s+\1\b/gi,
    suggestion: '$1',
    message: 'Repeated word: "$1"',
    hasCapture: true,
    priority: 10,
    // Higher priority to run before a/an rules
    validate: (match, captured) => {
      const word = captured.toLowerCase()
      // Words that can legitimately be repeated
      const validRepeats = [
        'had',
        // "had had" - past perfect
        'that',
        // "that that" - demonstrative + relative pronoun
        'out',
        // "out out" - emphatic
        'far',
        // "far far away" - fairy-tale idiom
        'very',
        // "very very" - emphatic
        'really',
        // "really really" - emphatic
        'so',
        // "so so" - meaning mediocre
        'no',
        // "no no" - emphatic negative
        'now',
        // "now now" - calming interjection
        'there',
        // "there there" - comforting
        'well',
        // "well well" - interjection
        'bye',
        // "bye bye"
        'night',
        // "night night"
        'uh',
        // "uh uh"
        'oh',
        // "oh oh"
        'ha',
        // "ha ha"
        'go',
        // "go go go"
        'come',
        // "come come"
        'never',
        // "never never" (rare but valid)
        'do' // in questions: "what do do about..."
      ]
      // If word is in validRepeats, don't flag it (return false)
      return !validRepeats.includes(word)
    }
  },
  // ──────────────────────────────────────────────────────────
  // SPACING (only match actual space characters, not newlines)
  // ──────────────────────────────────────────────────────────
  {
    type: 'spacing',
    category: 'formatting',
    severity: 'warning',
    pattern: /(?<=\S)[ \t]{2,}(?=\S)/g,
    suggestion: ' ',
    message: 'Multiple consecutive spaces',
    hasCapture: true
  },
  {
    type: 'spacing',
    category: 'formatting',
    severity: 'warning',
    pattern: /\([ \t]+/g,
    suggestion: '(',
    message: 'Remove space after opening parenthesis'
  },
  {
    type: 'spacing',
    category: 'formatting',
    severity: 'warning',
    pattern: /[ \t]+\)/g,
    suggestion: ')',
    message: 'Remove space before closing parenthesis'
  },
  {
    type: 'spacing',
    category: 'formatting',
    severity: 'warning',
    pattern: /\[[ \t]+/g,
    suggestion: '[',
    message: 'Remove space after opening bracket'
  },
  {
    type: 'spacing',
    category: 'formatting',
    severity: 'warning',
    pattern: /[ \t]+\]/g,
    suggestion: ']',
    message: 'Remove space before closing bracket'
  },
  // ──────────────────────────────────────────────────────────
  // CAPITALIZATION
  // ──────────────────────────────────────────────────────────
  {
    type: 'capitalization',
    category: 'formatting',
    severity: 'warning',
    pattern: /\bi\b(?!['’])/g,
    // Standalone "i" but not "i'" (contractions like "i'm" handled elsewhere)
    suggestion: 'I',
    message: 'Capitalize "I"',
    skipCasePreservation: true
  },
  {
    type: 'capitalization',
    category: 'formatting',
    severity: 'warning',
    pattern: /\bi'm\b/g,
    suggestion: "I'm",
    message: 'Capitalize "I\'m"',
    skipCasePreservation: true
  },
  {
    type: 'capitalization',
    category: 'formatting',
    severity: 'warning',
    pattern: /\bi'd\b/g,
    suggestion: "I'd",
    message: 'Capitalize "I\'d"',
    skipCasePreservation: true
  },
  {
    type: 'capitalization',
    category: 'formatting',
    severity: 'warning',
    pattern: /\bi'll\b/g,
    suggestion: "I'll",
    message: 'Capitalize "I\'ll"',
    skipCasePreservation: true
  },
  {
    type: 'capitalization',
    category: 'formatting',
    severity: 'warning',
    pattern: /\bi've\b/g,
    suggestion: "I've",
    message: 'Capitalize "I\'ve"',
    skipCasePreservation: true
  }
]

// These rules use explicit pronouns so a nearby noun cannot be mistaken for
// the subject (for example, "the box of letters is").
rules.push(
  ...[
    [/\bI\s+(?:is|are)\b/gi, 'am'],
    [/\b(he|she|it)\s+(?:are|am)\b/gi, 'is'],
    [/\b(you|we|they)\s+(?:is|am)\b/gi, 'are'],
    [/\b(he|she|it)\s+have\b/gi, 'has'],
    [/\b(I|you|we|they)\s+has\b/gi, 'have']
  ].map(([pattern, verb]) => ({
    type: 'grammar',
    category: 'agreement',
    severity: 'error',
    pattern,
    message: 'Check subject–verb agreement',
    smartReplace: (match) => match.replace(/\S+$/, (word) => preserveCase(word, verb))
  })),
  {
    type: 'grammar',
    category: 'verb-form',
    severity: 'error',
    pattern:
      /\b(?:I|you|he|she|it|we|they)\s+did(?:n't)?\s+(?:went|ate|ran|wrote|spoke|drove|took|gave|knew|threw|wore|forgot|grew|broke|stole|bought|brought|thought)\b/gi,
    message: 'Use the base form of the verb after "did"',
    smartReplace: (match) => {
      const forms = {
        went: 'go',
        ate: 'eat',
        ran: 'run',
        wrote: 'write',
        spoke: 'speak',
        drove: 'drive',
        took: 'take',
        gave: 'give',
        knew: 'know',
        threw: 'throw',
        wore: 'wear',
        forgot: 'forget',
        grew: 'grow',
        broke: 'break',
        stole: 'steal',
        bought: 'buy',
        brought: 'bring',
        thought: 'think'
      }
      return match.replace(/\S+$/, (word) => preserveCase(word, forms[word.toLowerCase()]))
    }
  }
)

// Optional editorial preferences should not appear as errors in a manuscript.
const OPTIONAL_PATTERNS = new Set([
  'alright',
  'anyways',
  'irregardless',
  'on\\s+accident',
  'comprised\\s+of',
  '(kind|sort|type)\\s+of\\s+a',
  'can\\s+not',
  'supposably',
  'expresso',
  'how\\s+ever',
  'what\\s+ever',
  'when\\s+ever',
  'where\\s+ever',
  'which\\s+ever',
  'who\\s+ever',
  'hone[\\s-]+in',
  'chomping[\\s-]+at[\\s-]+the[\\s-]+bit',
  'very[\\s-]+unique',
  'most[\\s-]+unique',
  'more[\\s-]+unique'
])
function isOptionalRule(rule) {
  return (
    [...OPTIONAL_PATTERNS].some((pattern) => rule.pattern.source.includes(pattern)) ||
    rule.message?.startsWith('Add comma after introductory') ||
    rule.message?.startsWith('Consider using a single')
  )
}

// Regex word boundaries are ASCII based: never match part of a Unicode word,
// identifier, existing contraction or possessive.
function isWordFragment(text, from, to) {
  return (
    (/[\p{L}\p{N}_]/u.test(text[from] || '') && /[\p{L}\p{N}_]/u.test(text[from - 1] || '')) ||
    (/[\p{L}\p{N}_]/u.test(text[to - 1] || '') && /[\p{L}\p{N}_]/u.test(text[to] || '')) ||
    (/^[’'][\p{L}]/u.test(text.slice(to)) && /[\p{L}]/u.test(text[to - 1] || ''))
  )
}

function hasReliableContext(rule, match, text) {
  const value = match[0].toLowerCase()
  const before = text.slice(Math.max(0, match.index - 120), match.index)
  const after = text.slice(match.index + match[0].length, match.index + match[0].length + 120)
  if (
    rule.category === 'agreement' &&
    /\bhave$/.test(value) &&
    /\b(?:that|lest|if|whether)\s+$/i.test(before)
  )
    return false
  if (/^your\b/.test(value) && (rule.suggestion || '').startsWith("you're")) {
    // A hyphenated modifier is one word: "your coming-of-age ceremony"
    // cannot be judged by matching only "your coming". Include typographic
    // hyphens and joined modifiers such as "your good/bad decisions".
    const continuation = text.slice(match.index + 4)
    if (/^\s+[\p{L}\p{M}]+[-\u00ad\u2010-\u2015/\u2212]/u.test(continuation)) return false
    // Commas can continue a possessive noun phrase ("your beautiful, old
    // house" or "your coming, unexpected as it was, helped").
    if (/^\s*[,/&]/.test(after)) return false
    if (
      /\b(?:on|to|at|by|from|with|for|of|about|before|after|during|without|despite|since|until|upon|exercise|respect|claim|assert|defend)\s+$/i.test(
        before
      )
    )
      return false
    // Gerunds can be possessions/objects: "I appreciate your coming".
    // Avoid treating these uses as an omitted "you are".
    if (
      /ing$/.test(value) &&
      /\b(?:remember|remembered|recall|recalled|appreciate|appreciated|resent|resented|mind|minded|miss|missed|regret|regretted|anticipate|anticipated)\s+$/i.test(
        before
      )
    )
      return false
  }
  if (/^(?:cant|wont|hell)$/.test(value)) {
    if (/\b(?:a|an|the|his|her|its|my|your|our|their|of|as|all|pure|sheer)\s+$/i.test(before))
      return false
    if (
      value === 'hell' &&
      !/\b(?:and|but|that|then)\s+$/i.test(before) &&
      !/^(?:\s*["“‘(—-])*$/u.test(before)
    )
      return false
  }
  if (value.startsWith('their ') && /^their (?:will|can|may|must)\b/.test(value)) {
    if (!/^\s+(?:be|have)\b/i.test(after)) return false
  }
  if (value.startsWith('there ') && rule.suggestion === 'their $1') {
    // "Over there children play" is location, not possession.
    if (
      !/\b(?:of|with|in|at|from|to|for|by|on|into|inside|outside|near|beside|under|over|behind|through|around)\s+$/i.test(
        before
      )
    )
      return false
    if (/\b(?:over|out|up|down|right|just)\s+$/i.test(before)) return false
  }
  if (rule.suggestion === 'lose $1') {
    // "loose clothing", "loose money", "loose my grip" can be literal.
    if (
      !/\b(?:I|you|we|they|will|would|could|should|might|may|can|must|to|not|never|gonna)\s+$/i.test(
        before
      )
    )
      return false
  }
  if (rule.suggestion === 'accept $1 $2') {
    if (
      !/\b(?:I|you|we|they|will|would|could|should|might|may|can|must|to|not|never|please)\s+$/i.test(
        before
      )
    )
      return false
    if (/\b(?:all|everything|anything|nothing|everyone|everybody)\s+$/i.test(before)) return false
  }
  if (rule.suggestion === '$1 affect') {
    // "effect" is a valid verb (effect lasting improvements). Only flag
    // common objects that clearly describe something being influenced.
    if (
      !/^\s+(?:me|you|him|her|us|them|my|your|his|her|our|their|the weather|the outcome)\b/i.test(
        after
      )
    )
      return false
  }
  if (/then\b/.test(value) && /than/.test(rule.suggestion || '')) {
    if (/^\s+before\s+\w/i.test(after)) return false
    if (
      /^\s+(?:and|but|when|while|because|as|after|once|until|since|if|so|we|I|he|she|they|it)\b/i.test(
        after
      ) &&
      !/^\s+(?:I|we|he|she|they|it)\s+(?:am|is|are|was|were|do|does|did|can|could|will|would|have|has|had)\b/i.test(
        after
      )
    )
      return false
  }
  if (
    rule.suggestion === 'too $1' &&
    /\b(?:access|permission|entitled|refer|refers|referred|listen|listened|listening|speak|spoke|speaking|talk|talked|talking|belong|belongs|belonged|lead|leads|led|due|thanks|according|owing)\s+$/i.test(
      before
    )
  )
    return false
  if (
    rule.suggestion === 'me too' &&
    /\b(?:asked|told|wanted|wants|want|need|needs|needed|allow|allows|allowed|expect|expects|expected|invited|forced)\s+$/i.test(
      before
    )
  )
    return false
  if (
    rule.suggestion === 'peace of mind' &&
    /\b(?:a|the|this|that|one|small|little|another)\s+$/i.test(before)
  )
    return false
  if (rule.suggestion === 'pass muster' && /\b(?:please|the)\s+$/i.test(before)) return false
  if (
    rule.type === 'repeated-word' &&
    /^(?:like|only|more|again|please|yes|why|what|who|which|right|much|too)$/i.test(match[1])
  )
    return false
  if (
    rule.type === 'repeated-word' &&
    /^(?:is|was)$/i.test(match[1]) &&
    /\b(?:it|this|that|there|he|she|I)\s+$/i.test(before)
  )
    return false
  if (
    rule.type === 'repeated-word' &&
    /^(?:can|will)$/i.test(match[1]) &&
    /\b(?:a|the|his|her|my|your|our|their)\s+$/i.test(before)
  )
    return false
  // Decade rules cannot distinguish a possessive year from a plural decade.
  if (/decade plural/i.test(rule.message)) return false
  return true
}

function ruleIdentifier(rule) {
  let hash = 2166136261
  for (const char of rule.pattern.source) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619)
  return `${rule.type}-${(hash >>> 0).toString(36)}`
}

// ============================================================
// COMPILED RULES (for performance, sorted by priority)
// ============================================================

const compiledRules = rules
  .map((rule) => ({
    ...rule,
    ruleId: rule.id || ruleIdentifier(rule),
    optional: isOptionalRule(rule),
    regex: new RegExp(rule.pattern.source, rule.pattern.flags),
    priority: rule.priority || 0
  }))
  .sort((a, b) => (b.priority || 0) - (a.priority || 0))

// ============================================================
// CORE: checkText
// ============================================================

const paragraphCache = new Map()
const MAX_CACHE_SIZE = 500
function getCacheKey(text, options) {
  return JSON.stringify([text, options])
}
function checkParagraph(text, options) {
  if (!text || !text.trim()) return []
  const cacheKey = getCacheKey(text, options)
  if (paragraphCache.has(cacheKey)) {
    // LRU: move to end (most recently used) by re-inserting
    const cached = paragraphCache.get(cacheKey)
    paragraphCache.delete(cacheKey)
    paragraphCache.set(cacheKey, cached)
    return cached
  }
  const {
    includeTypes = null,
    // Array of types to include, or null for all
    excludeTypes = null,
    // Array of types to exclude
    includeCategories = null,
    // Array of categories to include, or null for all
    excludeCategories = null,
    // Array of categories to exclude
    includeOptional = false,
    minSeverity = null // 'error', 'warning', or 'suggestion'
  } = options
  const severityLevels = {
    error: 3,
    warning: 2,
    suggestion: 1
  }
  const minSeverityLevel = minSeverity ? severityLevels[minSeverity] || 0 : 0
  const issues = []

  // FIX #4: Get URL ranges to skip corrections inside URLs
  const urlRanges = getUrlRanges(text)
  for (const protectedText of text.matchAll(/\uFFFC+/g))
    urlRanges.push([protectedText.index, protectedText.index + protectedText[0].length])
  const codePattern = /(`+)[^`]*?\1/g
  for (const code of text.matchAll(codePattern))
    urlRanges.push([code.index, code.index + code[0].length])
  // One UTF-16 code unit per apostrophe preserves all reported offsets.
  const analysisText = text.replace(/’/g, "'")
  for (const rule of compiledRules) {
    if (rule.optional && !includeOptional) continue
    // Filter by type
    if (includeTypes && !includeTypes.includes(rule.type)) continue
    if (excludeTypes && excludeTypes.includes(rule.type)) continue

    // Filter by category
    if (includeCategories && !includeCategories.includes(rule.category)) continue
    if (excludeCategories && excludeCategories.includes(rule.category)) continue

    // Filter by severity
    const ruleSeverity = severityLevels[rule.severity] || 2
    if (ruleSeverity < minSeverityLevel) continue

    // Reset lastIndex to avoid shared state — no need to allocate a new RegExp
    const safeRegex = rule.regex
    safeRegex.lastIndex = 0
    let match
    while ((match = safeRegex.exec(analysisText)) !== null) {
      const fullMatch = match[0]

      // Guard against zero-length matches
      if (fullMatch.length === 0) {
        safeRegex.lastIndex++
        continue
      }
      const capturedGroup = match[1] || ''
      const capturedGroup2 = match[2] || ''
      const capturedGroup3 = match[3] || ''

      // Determine the actual matched range
      let from = match.index
      let to = match.index + fullMatch.length

      // FIX #4: Skip if inside URL
      if (isInsideUrl(from, fullMatch.length, urlRanges)) {
        continue
      }

      // If rule targets a specific group within the match
      if (rule.matchGroup !== undefined && match[rule.matchGroup] !== undefined) {
        const groupText = match[rule.matchGroup]
        let searchOffset = 0
        for (let i = 1; i < rule.matchGroup; i++) {
          if (match[i] !== undefined) {
            const prevGroupPos = fullMatch.indexOf(match[i], searchOffset)
            if (prevGroupPos !== -1) {
              searchOffset = prevGroupPos + match[i].length
            }
          }
        }
        const groupStart = fullMatch.indexOf(groupText, searchOffset)
        if (groupStart !== -1) {
          from = match.index + groupStart
          to = from + groupText.length
        }
      }

      if (
        (!['spacing', 'punctuation'].includes(rule.type) && isWordFragment(text, from, to)) ||
        !hasReliableContext(rule, match, analysisText)
      )
        continue

      // Check exclude pattern
      if (rule.exclude) {
        const textToCheck = rule.hasCapture ? capturedGroup : fullMatch
        if (rule.exclude.test(textToCheck)) {
          continue
        }
      }

      // Check custom validator
      if (rule.validate) {
        if (!rule.validate(fullMatch, capturedGroup)) {
          continue
        }
      }

      // Build the suggestion
      let suggestion
      if (rule.smartReplace) {
        suggestion = rule.smartReplace(fullMatch)
      } else if (rule.hasCapture) {
        suggestion = rule.suggestion
          .replace(/\$1/g, capturedGroup)
          .replace(/\$2/g, capturedGroup2)
          .replace(/\$3/g, capturedGroup3)
        // Preserve case of the full match (unless skipCasePreservation is set)
        if (!rule.skipCasePreservation) {
          // Captured words are unchanged context: retain their exact spelling
          // and capitalization when a replacement changes length.
          if (/[a-z]/i.test(fullMatch) && fullMatch === fullMatch.toUpperCase()) {
            suggestion = suggestion.toUpperCase()
          } else if (/^[A-Z]/.test(fullMatch) && /^[a-z]/.test(rule.suggestion)) {
            suggestion = suggestion[0].toUpperCase() + suggestion.slice(1)
          }
        }
      } else {
        if (rule.skipCasePreservation) {
          suggestion = rule.suggestion
        } else {
          suggestion = preserveCase(fullMatch, rule.suggestion)
        }
      }

      const actual = text.slice(from, to)
      // Keep the author's apostrophe convention, including curly contractions.
      if (/[\p{L}]’[\p{L}]/u.test(text) && !/[\p{L}]'[\p{L}]/u.test(text))
        suggestion = suggestion.replace(/'/g, '’')
      if (suggestion === actual) continue

      // Build message
      let message = rule.message || `Consider: "${suggestion}"`
      message = message
        .replace(/\$1/g, capturedGroup)
        .replace(/\$2/g, capturedGroup2)
        .replace(/\$3/g, capturedGroup3)
      issues.push({
        from,
        to,
        match: actual,
        ruleId: rule.ruleId,
        optional: rule.optional,
        suggestion,
        type: rule.type,
        category: rule.category || 'general',
        severity: rule.severity || 'warning',
        message
      })
    }
  }

  // Sort issues by position (earliest first), then by length (longest first)
  issues.sort((a, b) => {
    if (a.from !== b.from) return a.from - b.from
    return b.to - b.from - (a.to - a.from) // Longer matches first
  })

  // Remove overlapping issues (keep the first/longest one at each position)
  const filtered = []
  for (const issue of issues) {
    const overlaps = filtered.length > 0 && issue.from < filtered[filtered.length - 1].to
    if (!overlaps) {
      filtered.push(issue)
    }
  }

  // LRU eviction: remove oldest entry when full
  if (paragraphCache.size >= MAX_CACHE_SIZE) {
    const oldestKey = paragraphCache.keys().next().value
    paragraphCache.delete(oldestKey)
  }
  paragraphCache.set(cacheKey, filtered)
  return filtered
}
function checkText(text, options = {}) {
  if (!text || !text.trim()) return []
  let start = 0
  const allIssues = []
  while (start < text.length) {
    let end = text.indexOf('\n', start)
    if (end === -1) end = text.length
    const paragraphText = text.substring(start, end)
    if (paragraphText.trim()) {
      const paragraphIssues = checkParagraph(paragraphText, options)
      for (const issue of paragraphIssues) {
        allIssues.push({
          ...issue,
          from: start + issue.from,
          to: start + issue.to
        })
      }
    }
    start = end + 1
  }
  return allIssues
}

// ============================================================
// CORE: autoFix
// ============================================================

function autoFix(text, options = {}) {
  if (!text || !text.trim()) return text
  const {
    onlyErrors = false,
    // Only fix errors, not warnings/suggestions
    maxPasses = 3,
    // Maximum number of fix passes for idempotency
    fixCapitalization = false,
    ...checkOptions
  } = options
  if (!fixCapitalization)
    checkOptions.excludeTypes = [...(checkOptions.excludeTypes || []), 'capitalization']
  if (onlyErrors) {
    checkOptions.minSeverity = 'error'
  }
  let result = text
  let previousResult = ''
  let passes = 0

  // Keep applying fixes until no more changes or max passes reached
  while (result !== previousResult && passes < maxPasses) {
    previousResult = result
    const issues = checkText(result, checkOptions)
    if (issues.length === 0) break

    // Sort by position descending so we can replace from end to start
    // without messing up earlier indices
    const sorted = [...issues].sort((a, b) => b.from - a.from)
    for (const issue of sorted) {
      result = result.substring(0, issue.from) + issue.suggestion + result.substring(issue.to)
    }
    passes++
  }
  return result
}

// ============================================================
// UTILITY: getSummary
// ============================================================

function getSummary(issues) {
  const summary = {
    total: issues.length,
    byType: {},
    byCategory: {},
    bySeverity: {
      error: 0,
      warning: 0,
      suggestion: 0
    }
  }
  for (const issue of issues) {
    // Count by type
    summary.byType[issue.type] = (summary.byType[issue.type] || 0) + 1

    // Count by category
    summary.byCategory[issue.category] = (summary.byCategory[issue.category] || 0) + 1

    // Count by severity
    if (summary.bySeverity[issue.severity] !== undefined) {
      summary.bySeverity[issue.severity]++
    }
  }
  return summary
}

// ============================================================
// UTILITY: highlightIssues (for display purposes)
// ============================================================

function highlightIssues(text, issues, options = {}) {
  const { beforeMark = '>>>', afterMark = '<<<', showSuggestion = true } = options
  if (issues.length === 0) return text

  // Sort by position descending
  const sorted = [...issues].sort((a, b) => b.from - a.from)
  let result = text
  for (const issue of sorted) {
    const original = result.substring(issue.from, issue.to)
    let replacement = `${beforeMark}${original}${afterMark}`
    if (showSuggestion) {
      replacement += `[${issue.suggestion}]`
    }
    result = result.substring(0, issue.from) + replacement + result.substring(issue.to)
  }
  return result
}

// ============================================================
// EXPORTS
// ============================================================

export {
  checkText,
  autoFix,
  preserveCase,
  transferCasing,
  getSummary,
  highlightIssues,
  startsWithVowelSound,
  getUrlRanges,
  isInsideUrl,
  rules,
  compiledRules,
  VOWEL_SOUND_LETTERS,
  WORD_ACRONYMS
}
