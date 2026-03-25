// GrammarChecker.js

// ============================================================
// UTILITY: Case Preservation
// ============================================================

function preserveSingleWordCase(original, replacement) {
    if (!original || !replacement) return replacement;

    // ALL CAPS
    if (original === original.toUpperCase() && original.length > 1) {
        return replacement.toUpperCase();
    }

    // Title Case (first letter capital, rest lower)
    if (
        original[0] === original[0].toUpperCase() &&
        original.slice(1) === original.slice(1).toLowerCase()
    ) {
        return replacement[0].toUpperCase() + replacement.slice(1).toLowerCase();
    }

    // all lowercase
    if (original === original.toLowerCase()) {
        return replacement.toLowerCase();
    }

    // Mixed case — try to map character by character
    let result = '';
    for (let i = 0; i < replacement.length; i++) {
        if (i < original.length) {
            if (original[i] === original[i].toUpperCase()) {
                result += replacement[i].toUpperCase();
            } else {
                result += replacement[i].toLowerCase();
            }
        } else {
            result += replacement[i];
        }
    }
    return result;
}

function preserveCase(original, replacement) {
    if (!original || !replacement) return replacement;

    // ALL CAPS
    if (original === original.toUpperCase() && original.length > 1) {
        return replacement.toUpperCase();
    }

    // Title Case (first letter capital, rest lower)
    if (
        original[0] === original[0].toUpperCase() &&
        original.slice(1) === original.slice(1).toLowerCase()
    ) {
        return replacement[0].toUpperCase() + replacement.slice(1).toLowerCase();
    }

    // all lowercase
    if (original === original.toLowerCase()) {
        return replacement.toLowerCase();
    }

    // Mixed case — map character by character, remembering the last alphabetic case
    let result = '';
    let lastCase = 'lower';

    for (let i = 0; i < replacement.length; i++) {
        const refChar = i < original.length ? original[i] : null;

        // Only update the case reference if the character is a letter (has distinct cases)
        if (refChar && refChar.toUpperCase() !== refChar.toLowerCase()) {
            lastCase = refChar === refChar.toUpperCase() ? 'upper' : 'lower';
        }

        if (lastCase === 'upper') {
            result += replacement[i].toUpperCase();
        } else {
            result += replacement[i].toLowerCase();
        }
    }
    return result;
}

// ============================================================
// FIX #3: Character-by-character case transfer for extreme casing
// ============================================================

function transferCasing(source, target) {
    if (!source || !target) return target;

    let result = '';
    let lastCase = 'lower';

    for (let i = 0; i < target.length; i++) {
        if (i < source.length) {
            const sourceChar = source[i];
            // Check if it's a letter that has case
            if (sourceChar.toUpperCase() !== sourceChar.toLowerCase()) {
                lastCase = sourceChar === sourceChar.toUpperCase() ? 'upper' : 'lower';
            }
        }
        // Apply the determined case (uses lastCase for characters beyond source length)
        if (lastCase === 'upper') {
            result += target[i].toUpperCase();
        } else {
            result += target[i].toLowerCase();
        }
    }
    return result;
}

// ============================================================
// FIX #1: Acronym & Initialism Phonetic Detection
// ============================================================

// Letters whose names start with vowel sounds:
// A("ay"), E("ee"), F("eff"), H("aitch"), I("eye"),
// L("ell"), M("em"), N("en"), O("oh"), R("arr"),
// S("ess"), X("ecks")
const VOWEL_SOUND_LETTERS = new Set(
    ['A', 'E', 'F', 'H', 'I', 'L', 'M', 'N', 'O', 'R', 'S', 'X']
);

// Acronyms pronounced as words (not letter-by-letter)
// 'vowel' = starts with vowel sound, otherwise = consonant sound
const WORD_ACRONYMS = {
    'URL': 'consonant',     // "yoo-rl" → consonant
    'UFO': 'consonant',     // "yoo-fo" → consonant
    'UNESCO': 'consonant',  // "yoo-nesko"
    'UNICEF': 'consonant',  // "yoo-ni-sef"
    'UBER': 'consonant',    // "yoo-ber"
    'NASA': 'consonant',    // "na-sa"
    'NATO': 'consonant',    // "nay-to"
    'SCUBA': 'consonant',   // "skoo-ba"
    'GIF': 'consonant',     // "gif" or "jif"
    'PIN': 'consonant',     // "pin"
    'LASER': 'consonant',   // "lay-zer"
    'RADAR': 'consonant',   // "ray-dar"
    'AWOL': 'vowel',        // "ay-wol" → vowel sound
    'SQL': 'vowel',         // "ess-que-ell" → letter-by-letter, vowel
    'MRI': 'vowel',         // "em-ar-eye" → vowel
    'HTML': 'vowel',        // "aitch-tee-em-ell" → vowel
    'HTTP': 'vowel',        // "aitch-tee-tee-pee" → vowel
    'FBI': 'vowel',         // "eff-bee-eye" → vowel
    'FYI': 'vowel',         // "eff-why-eye" → vowel
    'SUV': 'vowel',         // "ess-you-vee" → vowel
    'SMS': 'vowel',         // "ess-em-ess" → vowel
    'SOS': 'vowel',         // "ess-oh-ess" → vowel
    'HIV': 'vowel',         // "aitch-eye-vee" → vowel
    'HMO': 'vowel',         // "aitch-em-oh" → vowel
    'LCD': 'vowel',         // "ell-see-dee" → vowel
    'LED': 'vowel',         // "ell-ee-dee" → vowel
    'LP': 'vowel',          // "ell-pee" → vowel
    'MBA': 'vowel',         // "em-bee-ay" → vowel
    'MP3': 'vowel',         // "em-pee-three" → vowel
    'MIA': 'vowel',         // "em-eye-ay" → vowel
    'NDA': 'vowel',         // "en-dee-ay" → vowel
    'NGO': 'vowel',         // "en-jee-oh" → vowel
    'NPR': 'vowel',         // "en-pee-arr" → vowel
    'RV': 'vowel',          // "arr-vee" → vowel
    'RNA': 'vowel',         // "arr-en-ay" → vowel
    'RSVP': 'vowel',        // "arr-ess-vee-pee" → vowel
    'XL': 'vowel',          // "ecks-ell" → vowel
    'XML': 'vowel',         // "ecks-em-ell" → vowel
    'XRAY': 'vowel',        // "ecks-ray" → vowel
};

function startsWithVowelSound(word) {
    if (!word) return false;

    const upper = word.toUpperCase();
    const clean = upper.replace(/^[^A-Z]+/, ''); // Remove leading non-letters
    if (!clean) return false;

    // Check word-acronym overrides first
    if (WORD_ACRONYMS.hasOwnProperty(clean)) {
        return WORD_ACRONYMS[clean] === 'vowel';
    }

    // If all-caps and short (likely letter-by-letter acronym), use phonetic letter sounds
    const isAllCaps = word === word.toUpperCase();
    const isShort = clean.length <= 5;
    const isAllLetters = /^[A-Z]+$/.test(clean);

    if (isAllCaps && isShort && isAllLetters) {
        return VOWEL_SOUND_LETTERS.has(clean[0]);
    }

    // Handle x-ray, x-axis, etc. (x pronounced as "ecks")
    if (clean[0] === 'X') {
        return true;
    }

    // For regular words, check specific patterns
    const lowerWord = word.toLowerCase();

    // Words starting with silent 'h' - these need 'an'
    const silentHWords = /^(heir|heiress|heirs|honest|honestly|honor|honour|honorable|honourable|honors|honours|hour|hours|hourly|herb|herbs|herbal|homage)$/i;
    if (silentHWords.test(word)) {
        return true;
    }

    // Words starting with vowel letter but consonant sound ('u' as "yoo", 'eu' as "yoo", 'o' as "w")
    const consonantSoundWords = /^(uni\w*|use[drs]?|usual\w*|usurp\w*|usuri\w*|unique|utility|utensil|european|eucalyptus|eulogy|euphoria|ewe|ewer|one|once|onesie|onetime|uranium|uran\w*|urinal|urology|useful|useless|user|union|united|unit|universe|universal|university)$/i;
    if (consonantSoundWords.test(word)) {
        return false;
    }

    // Default: check if first letter is a vowel
    return 'aeiou'.includes(lowerWord[0]);
}

// ============================================================
// FIX #4: URL Boundary Detection
// ============================================================

const URL_PATTERN = /https?:\/\/[^\s]+|www\.[^\s]+|ftp:\/\/[^\s]+|[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi;

function getUrlRanges(text) {
    const ranges = [];
    const regex = new RegExp(URL_PATTERN.source, URL_PATTERN.flags);
    let match;
    while ((match = regex.exec(text)) !== null) {
        ranges.push([match.index, match.index + match[0].length]);
    }
    return ranges;
}

function isInsideUrl(position, length, urlRanges) {
    const end = position + (length || 1);
    return urlRanges.some(([start, rangeEnd]) =>
        (position >= start && position < rangeEnd) ||
        (end > start && end <= rangeEnd) ||
        (position <= start && end >= rangeEnd)
    );
}

// ============================================================
// RULE DEFINITIONS
// ============================================================

const rules = [

    // ──────────────────────────────────────────────────────────
    // APOSTROPHES — Contractions
    // ──────────────────────────────────────────────────────────
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bdont\b/gi,
        suggestion: "don't",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bcant\b/gi,
        suggestion: "can't",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bwont\b/gi,
        suggestion: "won't",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bwouldnt\b/gi,
        suggestion: "wouldn't",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bshouldnt\b/gi,
        suggestion: "shouldn't",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bcouldnt\b/gi,
        suggestion: "couldn't",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bdidnt\b/gi,
        suggestion: "didn't",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bisnt\b/gi,
        suggestion: "isn't",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\barent\b/gi,
        suggestion: "aren't",
        message: "Missing apostrophe in contraction"
    },
    // ──────────────────────────────────────────────────────────
    // ELLIPSIS
    // ──────────────────────────────────────────────────────────
    {
        type: 'punctuation',
        category: 'punctuation',
        severity: 'error',
        pattern: /\.\.(?!\.)/g,
        suggestion: ".",
        message: "Double period — use single period or ellipsis (...)"
    },
    {
        type: 'punctuation',
        category: 'punctuation',
        severity: 'warning',
        pattern: /\.{4,}/g,
        suggestion: "...",
        message: "Use three dots for an ellipsis (...)"
    },
    {
        type: 'punctuation',
        category: 'punctuation',
        severity: 'warning',
        pattern: /\.\.\.([a-zA-Z])/g,
        suggestion: "... $1",
        message: "Add space after ellipsis",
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
        pattern: /--/g,
        suggestion: "—",
        message: "Use an em dash (—) instead of double hyphen"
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
        suggestion: " —",
        message: "Remove comma before em dash — they shouldn't be combined"
    },
    {
        type: 'punctuation',
        category: 'punctuation',
        severity: 'error',
        pattern: /—\s*,/g,
        suggestion: "— ",
        message: "Remove comma after em dash — they shouldn't be combined"
    },

    // Semicolon + comma (redundant)
    {
        type: 'punctuation',
        category: 'punctuation',
        severity: 'error',
        pattern: /;,|,;/g,
        suggestion: ";",
        message: "Remove redundant punctuation — don't combine comma and semicolon"
    },

    // Period + semicolon (redundant)
    {
        type: 'punctuation',
        category: 'punctuation',
        severity: 'error',
        pattern: /\.;|;\./g,
        suggestion: ".",
        message: "Remove redundant punctuation"
    },

    // Trailing comma before period
    {
        type: 'punctuation',
        category: 'punctuation',
        severity: 'error',
        pattern: /,\s*\./g,
        suggestion: ".",
        message: "Remove comma before period"
    },

    // Repeated commas
    {
        type: 'punctuation',
        category: 'punctuation',
        severity: 'error',
        pattern: /,\s*,/g,
        suggestion: ",",
        message: "Remove duplicate comma"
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
        pattern: /\b(don|won|can|couldn|wouldn|shouldn|isn|aren|wasn|weren|hasn|haven|hadn|doesn|didn|mustn|needn)\s+'(t)\b/gi,
        suggestion: "$1'$2",
        message: "Remove space before apostrophe in contraction",
        hasCapture: true
    },
    {
        type: 'punctuation',
        category: 'punctuation',
        severity: 'error',
        pattern: /\b(he|she|it|that|what|who|where|when|how|why|here|there)\s+'(s|d|ll)\b/gi,
        suggestion: "$1'$2",
        message: "Remove space before apostrophe in contraction",
        hasCapture: true
    },
    {
        type: 'punctuation',
        category: 'punctuation',
        severity: 'error',
        pattern: /\b(I|you|we|they)\s+'(m|re|ve|ll|d)\b/gi,
        suggestion: "$1'$2",
        message: "Remove space before apostrophe in contraction",
        hasCapture: true
    },
    {
        type: 'punctuation',
        category: 'punctuation',
        severity: 'error',
        pattern: /\b(let)\s+'(s)\b/gi,
        suggestion: "$1'$2",
        message: "Remove space before apostrophe in contraction",
        hasCapture: true
    },

    // ──────────────────────────────────────────────────────────
    // INTRODUCTORY COMMA
    // ──────────────────────────────────────────────────────────

    // Comma after common introductory adverbs at sentence start
    // Note: smartReplace anchors on the introductory word only to avoid
    // misfiring when a preceding sentence ending is captured by the lookahead.
    {
        type: 'punctuation',
        category: 'punctuation',
        severity: 'warning',
        pattern: /(?:^|[.!?]\s+)(However|Therefore|Furthermore|Moreover|Nevertheless|Nonetheless|Meanwhile|Otherwise|Consequently|Additionally|Unfortunately|Fortunately|Apparently|Obviously|Clearly|Certainly|Indeed|Instead|Likewise|Similarly|Accordingly|Finally|Ultimately|Ironically|Surprisingly|Honestly|Frankly|Personally|Generally|Typically|Basically|Essentially|Naturally|Hopefully|Sadly|Thankfully|Admittedly|Undoubtedly|Incidentally|Remarkably|Notably|Importantly|Significantly|Understandably|Predictably|Inevitably|Regrettably|Curiously|Strangely|Oddly|Technically|Theoretically|Realistically|Ideally|Arguably|Coincidentally)\s+([a-z])/gm,
        suggestion: null,
        message: "Add comma after introductory word",
        hasCapture: true,
        smartReplace: (match) => {
            // Anchor replace to the introductory word only — avoids misfiring
            // on the preceding sentence fragment captured by the lookahead
            return match.replace(
                /(However|Therefore|Furthermore|Moreover|Nevertheless|Nonetheless|Meanwhile|Otherwise|Consequently|Additionally|Unfortunately|Fortunately|Apparently|Obviously|Clearly|Certainly|Indeed|Instead|Likewise|Similarly|Accordingly|Finally|Ultimately|Ironically|Surprisingly|Honestly|Frankly|Personally|Generally|Typically|Basically|Essentially|Naturally|Hopefully|Sadly|Thankfully|Admittedly|Undoubtedly|Incidentally|Remarkably|Notably|Importantly|Significantly|Understandably|Predictably|Inevitably|Regrettably|Curiously|Strangely|Oddly|Technically|Theoretically|Realistically|Ideally|Arguably|Coincidentally)\s+([a-z])/,
                '$1, $2'
            );
        }
    },

    // Comma after Yes/No/interjections at sentence start
    {
        type: 'punctuation',
        category: 'punctuation',
        severity: 'warning',
        pattern: /(?:^|[.!?]\s+)(Yes|No|Yeah|Nah|Nope|Yep|Sure|Well|Ok|Okay)\s+([a-zA-Z])/gm,
        suggestion: null,
        message: "Add comma after introductory \"$1\"",
        hasCapture: true,
        smartReplace: (match) => {
            return match.replace(/(Yes|No|Yeah|Nah|Nope|Yep|Sure|Well|Ok|Okay)\s+/, '$1, ');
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
        suggestion: "$1s",
        message: "No apostrophe needed for decade plurals (e.g., \"90s\" not \"90's\")",
        hasCapture: true
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bwasnt\b/gi,
        suggestion: "wasn't",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bwerent\b/gi,
        suggestion: "weren't",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bhasnt\b/gi,
        suggestion: "hasn't",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bhavent\b/gi,
        suggestion: "haven't",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bhadnt\b/gi,
        suggestion: "hadn't",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bdoesnt\b/gi,
        suggestion: "doesn't",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\btheyre\b/gi,
        suggestion: "they're",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\byoure\b/gi,
        suggestion: "you're",
        message: "Missing apostrophe in contraction"
    },

    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bwe\s+were\b(?=\s+(?:going|not|never|just|still|already|also|always|about|supposed|told|asked|trying|looking|hoping|thinking|planning|wondering|waiting|coming|leaving|getting|doing|making|having|being|all|so|really|very|quite))/gi,
        suggestion: "we're",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bweve\b/gi,
        suggestion: "we've",
        message: "Missing apostrophe in contraction"
    },
    // Special handling for "ive" - always capitalize I
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bive\b/gi,
        suggestion: "I've",
        message: "Missing apostrophe in contraction",
        skipCasePreservation: true  // "I" should always be capitalized
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bhes\b(?=\s+(?:going|not|never|just|been|a|the|always|still|already|also|here|there|gone|coming|right|wrong|doing|trying|getting|making|leaving|running|being|having|so|very|really|quite|probably|definitely|certainly|actually|basically))/gi,
        suggestion: "he's",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bshes\b(?=\s+(?:going|not|never|just|been|a|the|always|still|already|also|here|there|gone|coming|right|wrong|doing|trying|getting|making|leaving|running|being|having|so|very|really|quite|probably|definitely|certainly|actually|basically))/gi,
        suggestion: "she's",
        message: "Missing apostrophe in contraction"
    },


    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\btheyd\b/gi,
        suggestion: "they'd",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'warning',
        pattern: /\bhed\b(?=\s+(?:be|have|had|go|do|say|make|take|know|think|see|want|leave|never|always|just|probably|only|already|really|definitely|certainly|better|rather|soon|finally|been|done|gone|said|known|thought|felt|seen|heard|told|asked|tried|left|found|wanted|needed|hoped|planned|decided|chosen|forgotten|lost|won|kept|made|taken|given|written|read|bought|sold|built|broken|hidden|shown|spoken|run|come|fallen|risen|grown|become|begun|brought|caught|fought|taught|sat|stood|lay|woken|worn|eaten|drunk|slept|dreamt|cried|smiled|laughed|walked|talked|stayed|waited|watched|worked|played|lived|died|loved|hated|feared|trusted|promised|refused|agreed|moved|changed|started|stopped|finished|continued|returned|arrived|called|believed|understood|remembered|learned|realized|wondered|worried|wished|imagined|expected|accepted|admitted|allowed|appeared|avoided|caused|considered|created|described|developed|discovered|discussed|enjoyed|entered|existed|experienced|explained|expressed|followed|formed|happened|helped|included|increased|indicated|involved|led|managed|mentioned|noticed|occurred|offered|opened|paid|picked|pointed|provided|received|recognized|reduced|referred|remained|required|showed|suggested|supported|turned|used))/gi,
        suggestion: "he'd",
        message: "Possibly meant \"he'd\" (he had/would)"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'warning',
        pattern: /\bshed\b(?=\s+(?:be|have|had|go|do|say|make|take|know|think|see|want|leave|never|always|just|probably|only|already|really|definitely|certainly|better|rather|soon|finally|been|done|gone|said|known|thought|felt|seen|heard|told|asked|tried|left|found|wanted|needed|hoped|planned|decided|chosen|forgotten|lost|won|kept|made|taken|given|written|read|bought|sold|built|broken|hidden|shown|spoken|run|come|fallen|risen|grown|become|begun|brought|caught|fought|taught|sat|stood|lay|woken|worn|eaten|drunk|slept|dreamt|cried|smiled|laughed|walked|talked|stayed|waited|watched|worked|played|lived|died|loved|hated|feared|trusted|promised|refused|agreed|moved|changed|started|stopped|finished|continued|returned|arrived|called|believed|understood|remembered|learned|realized|wondered|worried|wished|imagined|expected|accepted|admitted|allowed|appeared|avoided|caused|considered|created|described|developed|discovered|discussed|enjoyed|entered|existed|experienced|explained|expressed|followed|formed|happened|helped|included|increased|indicated|involved|led|managed|mentioned|noticed|occurred|offered|opened|paid|picked|pointed|provided|received|recognized|reduced|referred|remained|required|showed|suggested|supported|turned|used))/gi,
        suggestion: "she'd",
        message: "Possibly meant \"she'd\" (she had/would)"
    },

    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bthats\b/gi,
        suggestion: "that's",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bwhats\b/gi,
        suggestion: "what's",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bwhos\b/gi,
        suggestion: "who's",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bheres\b/gi,
        suggestion: "here's",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\btheres\b/gi,
        suggestion: "there's",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bwheres\b/gi,
        suggestion: "where's",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bwouldve\b/gi,
        suggestion: "would've",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bcouldve\b/gi,
        suggestion: "could've",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bshouldve\b/gi,
        suggestion: "should've",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bmustve\b/gi,
        suggestion: "must've",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bmightve\b/gi,
        suggestion: "might've",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bcouldntve\b/gi,
        suggestion: "couldn't've",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bwouldntve\b/gi,
        suggestion: "wouldn't've",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bshouldntve\b/gi,
        suggestion: "shouldn't've",
        message: "Missing apostrophe in contraction"
    },

    // Additional contractions - 'll forms
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bitll\b/gi,
        suggestion: "it'll",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\btheyll\b/gi,
        suggestion: "they'll",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\byoull\b/gi,
        suggestion: "you'll",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bwholl\b/gi,
        suggestion: "who'll",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bwhatll\b/gi,
        suggestion: "what'll",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bthatll\b/gi,
        suggestion: "that'll",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\btherell\b/gi,
        suggestion: "there'll",
        message: "Missing apostrophe in contraction"
    },

    // Context-sensitive 'll contractions (words that exist without apostrophe)
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'warning',
        pattern: /\bhell\b(?=\s+(?:be|have|do|get|never|just|probably|likely|always|definitely|certainly|soon|eventually|finally|also|need|want|try|come|go|see|know|think|make|take|find|give|tell|ask|use|seem|leave|call|keep|let|begin|show|hear|play|run|move|pay|meet|include|continue|set|learn|change|lead|understand|watch|follow|stop|create|speak|read|allow|add|spend|grow|open|walk|win|offer|remember|love|consider|appear|buy|wait|serve|die|send|expect|build|stay|fall|cut|reach|kill|remain|suggest|raise|pass|sell|require|report|decide|pull))/gi,
        suggestion: "he'll",
        message: "Possibly meant \"he'll\" (he will)"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'warning',
        pattern: /\bshell\b(?=\s+(?:be|have|do|get|never|just|probably|likely|always|definitely|certainly|soon|eventually|finally|also|need|want|try|come|go|see|know|think|make|take|find|give|tell|ask|use|seem|leave|call|keep|let|begin|show|hear|play|run|move|pay|meet|include|continue|set|learn|change|lead|understand|watch|follow|stop|create|speak|read|allow|add|spend|grow|open|walk|win|offer|remember|love|consider|appear|buy|wait|serve|die|send|expect|build|stay|fall|cut|reach|kill|remain|suggest|raise|pass|sell|require|report|decide|pull))/gi,
        suggestion: "she'll",
        message: "Possibly meant \"she'll\" (she will)"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'warning',
        pattern: /\bwell\b(?=\s+(?:be|have|do|get|see|never|just|all|need|probably|definitely|certainly|soon|eventually|finally|also))/gi,
        suggestion: "we'll",
        message: "Possibly meant \"we'll\" (we will)"
    },

    // Context-sensitive contractions (its/lets)
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'warning',
        pattern: /\bits\s+(a|an|the|raining|snowing|going|been|not|never|always|just|really|so|very|quite|about|getting|coming|time|possible|impossible|important|clear|obvious|true|false|hard|easy|fine|okay|ok|nice|good|bad|great|terrible|wonderful|awful|strange|funny|sad|cold|hot|warm|cool|dark|light|late|early|better|worse|best|worst|too|also|only|already|still|now|here|there|necessary|unlikely|likely|certain|uncertain|obvious|unclear|fair|unfair|safe|unsafe|legal|illegal|normal|unusual|expected|unexpected)\b/gi,
        suggestion: "it's $1",
        message: "Likely meant \"it's\" (it is/it has) instead of possessive \"its\"",
        hasCapture: true
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'warning',
        pattern: /\blets\s+(go|see|try|do|make|get|take|find|start|begin|talk|say|move|figure|work|play|eat|drink|look|think|wait|hope|plan|discuss|meet|celebrate|not|just|all|check|ask|consider|assume|suppose|pretend|imagine|focus|keep|continue|stop|avoid|call|grab|head|run|walk|dance|sing|watch|listen|read|write|build|create|explore|discover|review|examine|analyze|test|finish|complete|wrap|end)\b/gi,
        suggestion: "let's $1",
        message: "Likely meant \"let's\" (let us) instead of verb \"lets\"",
        hasCapture: true
    },

    // ──────────────────────────────────────────────────────────
    // COMMONLY MISSPELLED COMPOUND WORDS
    // ──────────────────────────────────────────────────────────
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\balot\b/gi,
        suggestion: "a lot",
        message: "\"alot\" should be \"a lot\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bnoone\b/gi,
        suggestion: "no one",
        message: "\"noone\" should be \"no one\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\beverytime\b/gi,
        suggestion: "every time",
        message: "\"everytime\" should be \"every time\""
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
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\byoud\b/gi,
        suggestion: "you'd",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bwhatd\b/gi,
        suggestion: "what'd",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bwhered\b/gi,
        suggestion: "where'd",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bhowd\b/gi,
        suggestion: "how'd",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bhows\b/gi,
        suggestion: "how's",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bwhens\b/gi,
        suggestion: "when's",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bwhyd\b/gi,
        suggestion: "why'd",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bwhys\b/gi,
        suggestion: "why's",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\beveryones\b/gi,
        suggestion: "everyone's",
        message: "Missing apostrophe"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bnobodys\b/gi,
        suggestion: "nobody's",
        message: "Missing apostrophe"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\beverybodys\b/gi,
        suggestion: "everybody's",
        message: "Missing apostrophe"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bsomebodys\b/gi,
        suggestion: "somebody's",
        message: "Missing apostrophe"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\banyones\b/gi,
        suggestion: "anyone's",
        message: "Missing apostrophe"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bmustnt\b/gi,
        suggestion: "mustn't",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\bneednt\b/gi,
        suggestion: "needn't",
        message: "Missing apostrophe in contraction"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'error',
        pattern: /\boclock\b/gi,
        suggestion: "o'clock",
        message: "Missing apostrophe in \"o'clock\""
    },

    // ──────────────────────────────────────────────────────────
    // COMMONLY MISSPELLED WORDS (non-words = zero false positives)
    // ──────────────────────────────────────────────────────────
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\baccomodate\b/gi,
        suggestion: "accommodate",
        message: "\"accomodate\" should be \"accommodate\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bacommodate\b/gi,
        suggestion: "accommodate",
        message: "\"acommodate\" should be \"accommodate\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\boccured\b/gi,
        suggestion: "occurred",
        message: "\"occured\" should be \"occurred\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\boccuring\b/gi,
        suggestion: "occurring",
        message: "\"occuring\" should be \"occurring\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\boccurence\b/gi,
        suggestion: "occurrence",
        message: "\"occurence\" should be \"occurrence\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\brecieve\b/gi,
        suggestion: "receive",
        message: "\"recieve\" should be \"receive\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\brecieved\b/gi,
        suggestion: "received",
        message: "\"recieved\" should be \"received\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\brecieving\b/gi,
        suggestion: "receiving",
        message: "\"recieving\" should be \"receiving\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bbeleive\b/gi,
        suggestion: "believe",
        message: "\"beleive\" should be \"believe\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bbeleived\b/gi,
        suggestion: "believed",
        message: "\"beleived\" should be \"believed\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bseperate\b/gi,
        suggestion: "separate",
        message: "\"seperate\" should be \"separate\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bseperately\b/gi,
        suggestion: "separately",
        message: "\"seperately\" should be \"separately\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bseperation\b/gi,
        suggestion: "separation",
        message: "\"seperation\" should be \"separation\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bdefinately\b/gi,
        suggestion: "definitely",
        message: "\"definately\" should be \"definitely\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bdefinetly\b/gi,
        suggestion: "definitely",
        message: "\"definetly\" should be \"definitely\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bdefinitly\b/gi,
        suggestion: "definitely",
        message: "\"definitly\" should be \"definitely\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bdefiantely\b/gi,
        suggestion: "definitely",
        message: "\"defiantely\" should be \"definitely\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bneccessary\b/gi,
        suggestion: "necessary",
        message: "\"neccessary\" should be \"necessary\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bneccesary\b/gi,
        suggestion: "necessary",
        message: "\"neccesary\" should be \"necessary\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bnecessery\b/gi,
        suggestion: "necessary",
        message: "\"necessery\" should be \"necessary\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\buntill\b/gi,
        suggestion: "until",
        message: "\"untill\" should be \"until\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\btommorrow\b/gi,
        suggestion: "tomorrow",
        message: "\"tommorrow\" should be \"tomorrow\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\btommorow\b/gi,
        suggestion: "tomorrow",
        message: "\"tommorow\" should be \"tomorrow\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\btomorow\b/gi,
        suggestion: "tomorrow",
        message: "\"tomorow\" should be \"tomorrow\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\btomarrow\b/gi,
        suggestion: "tomorrow",
        message: "\"tomarrow\" should be \"tomorrow\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bgoverment\b/gi,
        suggestion: "government",
        message: "\"goverment\" should be \"government\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bgovernement\b/gi,
        suggestion: "government",
        message: "\"governement\" should be \"government\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\benviroment\b/gi,
        suggestion: "environment",
        message: "\"enviroment\" should be \"environment\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bembarass\b/gi,
        suggestion: "embarrass",
        message: "\"embarass\" should be \"embarrass\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bembarrased\b/gi,
        suggestion: "embarrassed",
        message: "\"embarrased\" should be \"embarrassed\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bapparantly\b/gi,
        suggestion: "apparently",
        message: "\"apparantly\" should be \"apparently\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bimmediatly\b/gi,
        suggestion: "immediately",
        message: "\"immediatly\" should be \"immediately\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bconcious\b/gi,
        suggestion: "conscious",
        message: "\"concious\" should be \"conscious\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bconciousness\b/gi,
        suggestion: "consciousness",
        message: "\"conciousness\" should be \"consciousness\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bwierd\b/gi,
        suggestion: "weird",
        message: "\"wierd\" should be \"weird\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bforiegn\b/gi,
        suggestion: "foreign",
        message: "\"foriegn\" should be \"foreign\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bheigth\b/gi,
        suggestion: "height",
        message: "\"heigth\" should be \"height\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\blenght\b/gi,
        suggestion: "length",
        message: "\"lenght\" should be \"length\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bwidht\b/gi,
        suggestion: "width",
        message: "\"widht\" should be \"width\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bstregnth\b/gi,
        suggestion: "strength",
        message: "\"stregnth\" should be \"strength\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bstrenght\b/gi,
        suggestion: "strength",
        message: "\"strenght\" should be \"strength\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bprivelege\b/gi,
        suggestion: "privilege",
        message: "\"privelege\" should be \"privilege\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bprivledge\b/gi,
        suggestion: "privilege",
        message: "\"privledge\" should be \"privilege\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bexistance\b/gi,
        suggestion: "existence",
        message: "\"existance\" should be \"existence\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\boccassion\b/gi,
        suggestion: "occasion",
        message: "\"occassion\" should be \"occasion\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\boccasionaly\b/gi,
        suggestion: "occasionally",
        message: "\"occasionaly\" should be \"occasionally\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\boccassionally\b/gi,
        suggestion: "occasionally",
        message: "\"occassionally\" should be \"occasionally\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bposession\b/gi,
        suggestion: "possession",
        message: "\"posession\" should be \"possession\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bpossesion\b/gi,
        suggestion: "possession",
        message: "\"possesion\" should be \"possession\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\brediculous\b/gi,
        suggestion: "ridiculous",
        message: "\"rediculous\" should be \"ridiculous\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bridiculus\b/gi,
        suggestion: "ridiculous",
        message: "\"ridiculus\" should be \"ridiculous\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bexagerate\b/gi,
        suggestion: "exaggerate",
        message: "\"exagerate\" should be \"exaggerate\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bmaintainance\b/gi,
        suggestion: "maintenance",
        message: "\"maintainance\" should be \"maintenance\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bmaintenence\b/gi,
        suggestion: "maintenance",
        message: "\"maintenence\" should be \"maintenance\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bbeggining\b/gi,
        suggestion: "beginning",
        message: "\"beggining\" should be \"beginning\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bbegining\b/gi,
        suggestion: "beginning",
        message: "\"begining\" should be \"beginning\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\brefered\b/gi,
        suggestion: "referred",
        message: "\"refered\" should be \"referred\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\brefering\b/gi,
        suggestion: "referring",
        message: "\"refering\" should be \"referring\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\brefrence\b/gi,
        suggestion: "reference",
        message: "\"refrence\" should be \"reference\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bguarentee\b/gi,
        suggestion: "guarantee",
        message: "\"guarentee\" should be \"guarantee\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bgaruntee\b/gi,
        suggestion: "guarantee",
        message: "\"garuntee\" should be \"guarantee\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bgurantee\b/gi,
        suggestion: "guarantee",
        message: "\"gurantee\" should be \"guarantee\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bharrass\b/gi,
        suggestion: "harass",
        message: "\"harrass\" should be \"harass\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bharrassment\b/gi,
        suggestion: "harassment",
        message: "\"harrassment\" should be \"harassment\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bcommited\b/gi,
        suggestion: "committed",
        message: "\"commited\" should be \"committed\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bcommiting\b/gi,
        suggestion: "committing",
        message: "\"commiting\" should be \"committing\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bcommitee\b/gi,
        suggestion: "committee",
        message: "\"commitee\" should be \"committee\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bcomittee\b/gi,
        suggestion: "committee",
        message: "\"comittee\" should be \"committee\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\brecomend\b/gi,
        suggestion: "recommend",
        message: "\"recomend\" should be \"recommend\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\brecommand\b/gi,
        suggestion: "recommend",
        message: "\"recommand\" should be \"recommend\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bknowledgable\b/gi,
        suggestion: "knowledgeable",
        message: "\"knowledgable\" should be \"knowledgeable\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bnoticable\b/gi,
        suggestion: "noticeable",
        message: "\"noticable\" should be \"noticeable\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bmanagable\b/gi,
        suggestion: "manageable",
        message: "\"managable\" should be \"manageable\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\breplacable\b/gi,
        suggestion: "replaceable",
        message: "\"replacable\" should be \"replaceable\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bacheive\b/gi,
        suggestion: "achieve",
        message: "\"acheive\" should be \"achieve\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bacheivement\b/gi,
        suggestion: "achievement",
        message: "\"acheivement\" should be \"achievement\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bpronounciation\b/gi,
        suggestion: "pronunciation",
        message: "\"pronounciation\" should be \"pronunciation\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bmispell\b/gi,
        suggestion: "misspell",
        message: "\"mispell\" should be \"misspell\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bmispelled\b/gi,
        suggestion: "misspelled",
        message: "\"mispelled\" should be \"misspelled\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bdissapear\b/gi,
        suggestion: "disappear",
        message: "\"dissapear\" should be \"disappear\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bdisapear\b/gi,
        suggestion: "disappear",
        message: "\"disapear\" should be \"disappear\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bdissapoint\b/gi,
        suggestion: "disappoint",
        message: "\"dissapoint\" should be \"disappoint\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bdisapoint\b/gi,
        suggestion: "disappoint",
        message: "\"disapoint\" should be \"disappoint\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bpersue\b/gi,
        suggestion: "pursue",
        message: "\"persue\" should be \"pursue\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bplaywrite\b/gi,
        suggestion: "playwright",
        message: "\"playwrite\" should be \"playwright\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bpasttime\b/gi,
        suggestion: "pastime",
        message: "\"pasttime\" should be \"pastime\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bgorilla\s+warfare\b/gi,
        suggestion: "guerrilla warfare",
        message: "\"gorilla warfare\" should be \"guerrilla warfare\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bsupercede\b/gi,
        suggestion: "supersede",
        message: "\"supercede\" should be \"supersede\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bflorescent\b/gi,
        suggestion: "fluorescent",
        message: "\"florescent\" should be \"fluorescent\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bindependant\b/gi,
        suggestion: "independent",
        message: "\"independant\" should be \"independent\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bpersistant\b/gi,
        suggestion: "persistent",
        message: "\"persistant\" should be \"persistent\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bconsistant\b/gi,
        suggestion: "consistent",
        message: "\"consistant\" should be \"consistent\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\brelevent\b/gi,
        suggestion: "relevant",
        message: "\"relevent\" should be \"relevant\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\birrelevent\b/gi,
        suggestion: "irrelevant",
        message: "\"irrelevent\" should be \"irrelevant\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bconveniant\b/gi,
        suggestion: "convenient",
        message: "\"conveniant\" should be \"convenient\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\btemprature\b/gi,
        suggestion: "temperature",
        message: "\"temprature\" should be \"temperature\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\btempature\b/gi,
        suggestion: "temperature",
        message: "\"tempature\" should be \"temperature\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bcatagory\b/gi,
        suggestion: "category",
        message: "\"catagory\" should be \"category\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bcalender\b/gi,
        suggestion: "calendar",
        message: "\"calender\" should be \"calendar\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bliason\b/gi,
        suggestion: "liaison",
        message: "\"liason\" should be \"liaison\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bmillenium\b/gi,
        suggestion: "millennium",
        message: "\"millenium\" should be \"millennium\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\brythm\b/gi,
        suggestion: "rhythm",
        message: "\"rythm\" should be \"rhythm\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\brythym\b/gi,
        suggestion: "rhythm",
        message: "\"rythym\" should be \"rhythm\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\brhythym\b/gi,
        suggestion: "rhythm",
        message: "\"rhythym\" should be \"rhythm\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bbuisness\b/gi,
        suggestion: "business",
        message: "\"buisness\" should be \"business\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bbussiness\b/gi,
        suggestion: "business",
        message: "\"bussiness\" should be \"business\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\baltough\b/gi,
        suggestion: "although",
        message: "\"altough\" should be \"although\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bsuccesful\b/gi,
        suggestion: "successful",
        message: "\"succesful\" should be \"successful\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bsuccessfull\b/gi,
        suggestion: "successful",
        message: "\"successfull\" should be \"successful\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\btruely\b/gi,
        suggestion: "truly",
        message: "\"truely\" should be \"truly\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\barguement\b/gi,
        suggestion: "argument",
        message: "\"arguement\" should be \"argument\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bfourty\b/gi,
        suggestion: "forty",
        message: "\"fourty\" should be \"forty\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bnineth\b/gi,
        suggestion: "ninth",
        message: "\"nineth\" should be \"ninth\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\beigth\b/gi,
        suggestion: "eighth",
        message: "\"eigth\" should be \"eighth\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\btwelvth\b/gi,
        suggestion: "twelfth",
        message: "\"twelvth\" should be \"twelfth\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bFeburary\b/gi,
        suggestion: "February",
        message: "\"Feburary\" should be \"February\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bWensday\b/gi,
        suggestion: "Wednesday",
        message: "\"Wensday\" should be \"Wednesday\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bgenuinly\b/gi,
        suggestion: "genuinely",
        message: "\"genuinly\" should be \"genuinely\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bpreceed\b/gi,
        suggestion: "precede",
        message: "\"preceed\" should be \"precede\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\breluctent\b/gi,
        suggestion: "reluctant",
        message: "\"reluctent\" should be \"reluctant\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\brelevence\b/gi,
        suggestion: "relevance",
        message: "\"relevence\" should be \"relevance\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bconveniance\b/gi,
        suggestion: "convenience",
        message: "\"conveniance\" should be \"convenience\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\binterupted\b/gi,
        suggestion: "interrupted",
        message: "\"interupted\" should be \"interrupted\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\binteruption\b/gi,
        suggestion: "interruption",
        message: "\"interuption\" should be \"interruption\""
    },

    // ──────────────────────────────────────────────────────────
    // COMPOUND WORDS (split incorrectly)
    // ──────────────────────────────────────────────────────────
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bwhat\s+ever\b/gi,
        suggestion: "whatever",
        message: "\"what ever\" should be \"whatever\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bhow\s+ever\b/gi,
        suggestion: "however",
        message: "\"how ever\" should be \"however\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bwhen\s+ever\b/gi,
        suggestion: "whenever",
        message: "\"when ever\" should be \"whenever\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bwhere\s+ever\b/gi,
        suggestion: "wherever",
        message: "\"where ever\" should be \"wherever\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bwhich\s+ever\b/gi,
        suggestion: "whichever",
        message: "\"which ever\" should be \"whichever\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bwho\s+ever\b/gi,
        suggestion: "whoever",
        message: "\"who ever\" should be \"whoever\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bnow\s+a\s+days\b/gi,
        suggestion: "nowadays",
        message: "\"now a days\" should be \"nowadays\""
    },

    // ──────────────────────────────────────────────────────────
    // WORD CONFUSION (additional high-confidence)
    // ──────────────────────────────────────────────────────────
    {
        type: 'word-confusion',
        category: 'grammar',
        severity: 'error',
        pattern: /\birregardless\b/gi,
        suggestion: "regardless",
        message: "\"irregardless\" should be \"regardless\""
    },
    {
        type: 'word-confusion',
        category: 'grammar',
        severity: 'error',
        pattern: /\bsuppose\s+to\b/gi,
        suggestion: "supposed to",
        message: "\"suppose to\" should be \"supposed to\""
    },
    {
        type: 'word-confusion',
        category: 'grammar',
        severity: 'error',
        pattern: /\buse\s+to\s+(be|go|have|do|get|make|come|take|think|know|say|like|love|hate|want|need|live|work|play|eat|sleep|run|walk|drive|read|write|watch|listen|sit|stand|feel|believe|remember)\b/gi,
        suggestion: "used to $1",
        message: "\"use to\" should be \"used to\"",
        hasCapture: true
    },
    {
        type: 'word-confusion',
        category: 'grammar',
        severity: 'warning',
        pattern: /\bon\s+accident\b/gi,
        suggestion: "by accident",
        message: "\"on accident\" should be \"by accident\""
    },
    {
        type: 'word-confusion',
        category: 'grammar',
        severity: 'warning',
        pattern: /\b(should|could|would)a\b/gi,
        suggestion: "$1've",
        message: "\"$1a\" should be \"$1've\"",
        hasCapture: true
    },
    {
        type: 'word-confusion',
        category: 'grammar',
        severity: 'warning',
        pattern: /\bcomprised\s+of\b/gi,
        suggestion: "composed of",
        message: "\"comprised of\" is disputed; prefer \"composed of\" or \"comprises\""
    },

    // ──────────────────────────────────────────────────────────
    // DOUBLE NEGATIVES
    // ──────────────────────────────────────────────────────────
    {
        type: 'grammar',
        category: 'grammar',
        severity: 'warning',
        pattern: /\bcan'?t\s+hardly\b/gi,
        suggestion: "can hardly",
        message: "Double negative: \"can't hardly\" should be \"can hardly\""
    },
    {
        type: 'grammar',
        category: 'grammar',
        severity: 'warning',
        pattern: /\bcan'?t\s+barely\b/gi,
        suggestion: "can barely",
        message: "Double negative: \"can't barely\" should be \"can barely\""
    },
    {
        type: 'grammar',
        category: 'grammar',
        severity: 'warning',
        pattern: /\bcouldn'?t\s+hardly\b/gi,
        suggestion: "could hardly",
        message: "Double negative: \"couldn't hardly\" should be \"could hardly\""
    },
    {
        type: 'grammar',
        category: 'grammar',
        severity: 'warning',
        pattern: /\bcouldn'?t\s+barely\b/gi,
        suggestion: "could barely",
        message: "Double negative: \"couldn't barely\" should be \"could barely\""
    },
    {
        type: 'grammar',
        category: 'grammar',
        severity: 'warning',
        pattern: /\bdon'?t\s+hardly\b/gi,
        suggestion: "hardly",
        message: "Double negative: remove one negative"
    },
    {
        type: 'grammar',
        category: 'grammar',
        severity: 'warning',
        pattern: /\bdoesn'?t\s+hardly\b/gi,
        suggestion: "hardly",
        message: "Double negative: remove one negative"
    },
    {
        type: 'grammar',
        category: 'grammar',
        severity: 'warning',
        pattern: /\bwon'?t\s+hardly\b/gi,
        suggestion: "will hardly",
        message: "Double negative: \"won't hardly\" should be \"will hardly\""
    },

    // ──────────────────────────────────────────────────────────
    // ADDITIONAL EGGCORNS
    // ──────────────────────────────────────────────────────────
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bwithout[\s\-]+further[\s\-]+adieu\b/gi,
        suggestion: "without further ado",
        message: "\"without further adieu\" should be \"without further ado\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bmake[\s\-]+due\b/gi,
        suggestion: "make do",
        message: "\"make due\" should be \"make do\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bvisa[\s\-]+versa\b/gi,
        suggestion: "vice versa",
        message: "\"visa versa\" should be \"vice versa\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bvica[\s\-]+versa\b/gi,
        suggestion: "vice versa",
        message: "\"vica versa\" should be \"vice versa\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bvice[\s\-]+a[\s\-]+versa\b/gi,
        suggestion: "vice versa",
        message: "\"vice a versa\" should be \"vice versa\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bhere[\s\-]+here\b/gi,
        suggestion: "hear, hear",
        message: "\"here here\" should be \"hear, hear\" (expressing agreement)"
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bchest[\s\-]+of[\s\-]+draws\b/gi,
        suggestion: "chest of drawers",
        message: "\"chest of draws\" should be \"chest of drawers\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bpass[\s\-]+mustard\b/gi,
        suggestion: "pass muster",
        message: "\"pass mustard\" should be \"pass muster\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bdamp[\s\-]+squid\b/gi,
        suggestion: "damp squib",
        message: "\"damp squid\" should be \"damp squib\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bthrough[\s\-]+the[\s\-]+ringer\b/gi,
        suggestion: "through the wringer",
        message: "\"through the ringer\" should be \"through the wringer\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bold[\s\-]+timers[\s\-]+disease\b/gi,
        suggestion: "Alzheimer's disease",
        message: "\"old timers disease\" should be \"Alzheimer's disease\"",
        skipCasePreservation: true
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bbought[\s\-]+of[\s\-]+(depression|anger|illness|flu|sickness|anxiety|panic|laughter|coughing|nausea|rage)\b/gi,
        suggestion: "bout of $1",
        message: "\"bought of\" should be \"bout of\"",
        hasCapture: true
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bfeeble[\s\-]+position\b/gi,
        suggestion: "fetal position",
        message: "\"feeble position\" should be \"fetal position\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bwhet[\s\-]+your[\s\-]+whistle\b/gi,
        suggestion: "wet your whistle",
        message: "\"whet your whistle\" should be \"wet your whistle\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bjust[\s\-]+desserts\b/gi,
        suggestion: "just deserts",
        message: "\"just desserts\" should be \"just deserts\" (deserts = what is deserved)"
    },

    // ──────────────────────────────────────────────────────────
    // REDUNDANT ACRONYMS (RAS syndrome)
    // ──────────────────────────────────────────────────────────
    {
        type: 'redundancy',
        category: 'style',
        severity: 'warning',
        pattern: /\bATM\s+machine\b/gi,
        suggestion: "ATM",
        message: "\"ATM machine\" is redundant (ATM = Automated Teller Machine)"
    },
    {
        type: 'redundancy',
        category: 'style',
        severity: 'warning',
        pattern: /\bPIN\s+number\b/gi,
        suggestion: "PIN",
        message: "\"PIN number\" is redundant (PIN = Personal Identification Number)"
    },
    {
        type: 'redundancy',
        category: 'style',
        severity: 'warning',
        pattern: /\bHIV\s+virus\b/gi,
        suggestion: "HIV",
        message: "\"HIV virus\" is redundant (HIV = Human Immunodeficiency Virus)"
    },
    {
        type: 'redundancy',
        category: 'style',
        severity: 'warning',
        pattern: /\bLCD\s+display\b/gi,
        suggestion: "LCD",
        message: "\"LCD display\" is redundant (LCD = Liquid Crystal Display)"
    },
    {
        type: 'redundancy',
        category: 'style',
        severity: 'warning',
        pattern: /\bGPS\s+system\b/gi,
        suggestion: "GPS",
        message: "\"GPS system\" is redundant (GPS = Global Positioning System)"
    },
    {
        type: 'redundancy',
        category: 'style',
        severity: 'warning',
        pattern: /\bISBN\s+number\b/gi,
        suggestion: "ISBN",
        message: "\"ISBN number\" is redundant (ISBN = International Standard Book Number)"
    },
    {
        type: 'redundancy',
        category: 'style',
        severity: 'warning',
        pattern: /\bVIN\s+number\b/gi,
        suggestion: "VIN",
        message: "\"VIN number\" is redundant (VIN = Vehicle Identification Number)"
    },

    // ──────────────────────────────────────────────────────────
    // GROCER'S APOSTROPHE (plural acronyms / decades)
    // ──────────────────────────────────────────────────────────
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'warning',
        pattern: /\b(\d{4})'s\b/g,
        suggestion: "$1s",
        message: "No apostrophe needed for decade plurals",
        hasCapture: true
    },

    // ──────────────────────────────────────────────────────────
    // SENTENCE START CAPITALIZATION
    // ──────────────────────────────────────────────────────────
    {
        type: 'capitalization',
        category: 'formatting',
        severity: 'warning',
        pattern: /([.!?]\s+)([a-z])/g,
        suggestion: null,
        message: "Capitalize the first word of a sentence",
        hasCapture: true,
        smartReplace: (match) => {
            return match.slice(0, -1) + match.slice(-1).toUpperCase();
        }
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\beachother\b/gi,
        suggestion: "each other",
        message: "\"eachother\" should be \"each other\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\baswell\b/gi,
        suggestion: "as well",
        message: "\"aswell\" should be \"as well\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\binfact\b/gi,
        suggestion: "in fact",
        message: "\"infact\" should be \"in fact\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bincase\b/gi,
        suggestion: "in case",
        message: "\"incase\" should be \"in case\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'warning',
        pattern: /\balright\b/gi,
        suggestion: "all right",
        message: "Consider \"all right\" (more formal)"
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bawhile\b(?=\s+(ago|back|later))/gi,
        suggestion: "a while",
        message: "\"awhile\" should be \"a while\" before \"$1\"",
        hasCapture: false
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bnevermind\b/gi,
        suggestion: "never mind",
        message: "\"nevermind\" should be \"never mind\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bapart\b(?=\s+of)/gi,
        suggestion: "a part",
        message: "\"apart of\" should be \"a part of\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bcanot\b/gi,
        suggestion: "cannot",
        message: "\"canot\" should be \"cannot\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bcan\s+not\b/gi,
        suggestion: "cannot",
        message: "\"can not\" should be \"cannot\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\binbetween\b/gi,
        suggestion: "in between",
        message: "\"inbetween\" should be \"in between\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bontop\b/gi,
        suggestion: "on top",
        message: "\"ontop\" should be \"on top\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\binfront\b/gi,
        suggestion: "in front",
        message: "\"infront\" should be \"in front\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\batleast\b/gi,
        suggestion: "at least",
        message: "\"atleast\" should be \"at least\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\bofcourse\b/gi,
        suggestion: "of course",
        message: "\"ofcourse\" should be \"of course\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\binfavor\b/gi,
        suggestion: "in favor",
        message: "\"infavor\" should be \"in favor\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\balongtime\b/gi,
        suggestion: "a long time",
        message: "\"alongtime\" should be \"a long time\""
    },
    {
        type: 'spelling',
        category: 'spelling',
        severity: 'error',
        pattern: /\banyways\b/gi,
        suggestion: "anyway",
        message: "\"anyways\" should be \"anyway\""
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
        suggestion: "$1 have",
        message: "\"$1 of\" should be \"$1 have\"",
        hasCapture: true,
        smartReplace: (match) => {
            const lower = match.toLowerCase();
            // Handle contractions: "shouldn't of" → "shouldn't have"
            if (lower.includes("n't") || lower.includes("n't") || lower.includes("nt ")) {
                const base = match.replace(/\s+of$/i, '');
                const ofMatch = match.match(/\s+(of)$/i);
                const ofWord = ofMatch ? ofMatch[1] : "of";
                return base + ' ' + transferCasing(ofWord, "have");
            }
            // Simple case: "should of" → "should have"
            const ofMatch = match.match(/\s+(of)$/i);
            if (ofMatch) {
                const ofWord = ofMatch[1];
                const haveWord = transferCasing(ofWord, "have");
                return match.replace(/\s+of$/i, ' ' + haveWord);
            }
            return match.replace(/\s+of$/i, ' have');
        }
    },

    // supposed/used to of → to have
    {
        type: 'word-confusion',
        category: 'grammar',
        severity: 'error',
        pattern: /\b(supposed|used)\s+to\s+of\b/gi,
        suggestion: "$1 to have",
        message: "\"$1 to of\" should be \"$1 to have\"",
        hasCapture: true
    },

    // kind/sort/type of a → of (unnecessary article)
    {
        type: 'word-confusion',
        category: 'grammar',
        severity: 'warning',
        pattern: /\b(kind|sort|type)\s+of\s+a\b/gi,
        suggestion: "$1 of",
        message: "\"$1 of a\" — the \"a\" is often unnecessary",
        hasCapture: true
    },

    // more/better/rather/other/larger/smaller/faster etc. then → than
    {
        type: 'word-confusion',
        category: 'grammar',
        severity: 'error',
        pattern: /\b(more|better|rather|other|less|larger|smaller|bigger|faster|slower|higher|lower|greater|fewer|worse|longer|shorter|older|newer|easier|harder|further|farther|sooner|later|smarter|dumber|richer|poorer|stronger|weaker|taller|younger|nicer|meaner|happier|sadder|angrier|calmer|louder|quieter|brighter|darker|heavier|lighter|thicker|thinner|wider|narrower|deeper|shallower|cleaner|dirtier|safer|riskier|healthier|sicker)\s+then\b/gi,
        suggestion: "$1 than",
        message: "Use \"than\" for comparisons, not \"then\"",
        hasCapture: true
    },

    // different then → different than/from
    {
        type: 'word-confusion',
        category: 'grammar',
        severity: 'error',
        pattern: /\bdifferent\s+then\b/gi,
        suggestion: "different than",
        message: "\"different then\" should be \"different than\" or \"different from\""
    },

    // to much/many/few/little/fast/slow etc. → too
    {
        type: 'word-confusion',
        category: 'grammar',
        severity: 'error',
        pattern: /\bto\s+(much|many|few|little|fast|slow|big|small|hard|easy|late|early|soon|often|far|long|short|high|low|hot|cold|loud|quiet|bright|dark|heavy|light|old|young|strong|weak|busy|tired|quick|close|large|thin|thick|deep|wide|narrow|tall|soft|tough|bad|good|great|nice|expensive|cheap|dangerous|risky|aggressive|ambitious|severe|strict|lenient|vague|specific|general|basic|advanced|simple|complex|obvious|subtle|common|rare|frequent|seldom|important|trivial|skilled|proud|afraid|frightened|scared|nervous|embedded|clinical|different|similar|familiar|distant|attached|involved|sensitive|stubborn|rigid|cautious|careful|careless|reckless|abstract|proud|fragile|harsh|blunt|direct|indirect|formal|informal|personal|professional|political|practical|technical|emotional|rational|logical|physical|mental|social|cultural|historical|traditional|modern|conservative|liberal|radical|extreme|moderate|intense|mild|gentle|rough|smooth|sharp|dull|flat|steep|loose|tight|dense|sparse|clear|vague|pure|mixed|raw|refined|crude|polished|fresh|stale|warm|cool|dry|wet|clean|dirty|safe|dangerous|open|closed|full|empty|rich|poor|free|restricted|public|private|local|global|new|old|recent|ancient)\b/gi,
        suggestion: "too $1",
        message: "\"to\" should be \"too\" (meaning excessively)",
        hasCapture: true
    },

    // me to → me too (common mistake)
    {
        type: 'word-confusion',
        category: 'grammar',
        severity: 'warning',
        pattern: /\bme\s+to\b(?!\s+(?:go|do|be|get|have|make|take|see|come|give|find|know|think|want|tell|ask|use|try|leave|call|keep|let|put|seem|help|show|hear|play|run|move|live|believe|bring|happen|write|provide|sit|stand|lose|pay|meet|include|continue|set|learn|change|lead|understand|watch|follow|stop|create|speak|read|allow|add|spend|grow|open|walk|win|offer|remember|love|consider|appear|buy|wait|serve|send|expect|build|stay|fall|cut|reach|remain|suggest|raise|pass|sell|require|report|decide|pull|hold))/gi,
        suggestion: "me too",
        message: "Possibly meant \"me too\" (also)"
    },

    // ──────────────────────────────────────────────────────────
    // FIX #1: A/AN with Acronym Phonetic Detection
    // ──────────────────────────────────────────────────────────

    // General a → an rule using phonetic detection
    {
        type: 'word-confusion',
        category: 'grammar',
        severity: 'error',
        pattern: /\ba\s+([a-zA-Z][a-zA-Z0-9\-]*)\b/gi,
        suggestion: "an $1",
        message: "Use \"an\" before words starting with a vowel sound",
        hasCapture: true,
        validate: (match, captured) => {
            // Only suggest change if the word starts with a vowel sound
            return startsWithVowelSound(captured);
        }
    },

    // General an → a rule using phonetic detection
    {
        type: 'word-confusion',
        category: 'grammar',
        severity: 'error',
        pattern: /\ban\s+([a-zA-Z][a-zA-Z0-9\-]*)\b/gi,
        suggestion: "a $1",
        message: "Use \"a\" before words starting with a consonant sound",
        hasCapture: true,
        validate: (match, captured) => {
            // Only suggest change if the word does NOT start with a vowel sound
            return !startsWithVowelSound(captured);
        }
    },

    // their is/are/was/were → there
    {
        type: 'word-confusion',
        category: 'grammar',
        severity: 'error',
        pattern: /\btheir\s+(is|are|was|were|will|would|could|should|has|have|had|might|must|can|may|shall|isn't|aren't|wasn't|weren't|won't|wouldn't|couldn't|shouldn't|hasn't|haven't|hadn't)\b/gi,
        suggestion: "there $1",
        message: "\"their\" (possessive) should be \"there\" (location/existence)",
        hasCapture: true
    },

    // verb of motion + their → there
    {
        type: 'word-confusion',
        category: 'grammar',
        severity: 'error',
        pattern: /\b(go|goes|going|went|gone|come|comes|coming|came|get|gets|getting|got|gotten|walk|walks|walking|walked|run|runs|running|ran|drive|drives|driving|drove|driven|fly|flies|flying|flew|flown|travel|travels|traveling|travelled|move|moves|moving|moved|head|heads|heading|headed|return|returns|returning|returned)\s+their\b(?!\s+\w)/gi,
        suggestion: "$1 there",
        message: "\"their\" (possessive) should be \"there\" (location)",
        hasCapture: true
    },

    // there + noun (possessive context) → their
    {
        type: 'word-confusion',
        category: 'grammar',
        severity: 'warning',
        pattern: /\bthere\s+(house|car|dog|cat|pet|family|parents|children|kids|son|daughter|brother|sister|mother|father|mom|dad|friend|friends|team|group|company|school|work|job|money|stuff|things|belongings|property|land|opinion|idea|ideas|thoughts|feelings|problem|problems|fault|mistake|decision|choice|responsibility|duty|turn|chance|way|method|approach|style|behavior|attitude|personality)\b/gi,
        suggestion: "their $1",
        message: "Possibly meant \"their\" (possessive) instead of \"there\"",
        hasCapture: true
    },

    // your + adjective indicating "you're"
    {
        type: 'word-confusion',
        category: 'grammar',
        severity: 'error',
        pattern: /\byour\s+(welcome|right|wrong|correct|incorrect|mistaken|sure|crazy|amazing|beautiful|wonderful|awesome|great|good|bad|terrible|horrible|nice|smart|stupid|dumb|funny|silly|weird|strange|odd|late|early|ready|done|finished|fired|hired|invited|lost|found|going|coming|being|doing|making|getting|trying|leaving|running|kidding|joking|telling|saying|looking|killing|acting|talking|lying|blowing|not|so|very|too|really|truly|absolutely|definitely|probably|certainly|obviously|clearly|seriously|literally|actually|basically|honestly|hopefully)\b/gi,
        suggestion: "you're $1",
        message: "\"your\" (possessive) should be \"you're\" (you are)",
        hasCapture: true
    },

    // loose when meaning lose
    {
        type: 'word-confusion',
        category: 'grammar',
        severity: 'warning',
        pattern: /\bloose\s+(my|your|his|her|its|our|their|the|a|some|all|any|no|this|that|these|those|weight|money|time|patience|interest|hope|faith|trust|control|grip|focus|sight|track|touch|mind|way|job|game|match|race|battle|war|election|bet|wager)\b/gi,
        suggestion: "lose $1",
        message: "\"loose\" (not tight) vs \"lose\" (misplace/fail to win)",
        hasCapture: true
    },

    // effect when meaning affect (verb)
    {
        type: 'word-confusion',
        category: 'grammar',
        severity: 'warning',
        pattern: /\b(will|would|could|should|may|might|can|does|did|doesn't|didn't|won't|wouldn't|couldn't|shouldn't|to|not)\s+effect\b/gi,
        suggestion: "$1 affect",
        message: "\"affect\" (verb) vs \"effect\" (noun/result)",
        hasCapture: true
    },

    // accept vs except confusion
    {
        type: 'word-confusion',
        category: 'grammar',
        severity: 'warning',
        pattern: /\bexcept\s+(the|this|that|my|your|his|her|our|their|an?)\s+(offer|invitation|proposal|gift|award|prize|challenge|responsibility|position|job|apology|terms|conditions|defeat|fate|reality|truth|fact|answer|solution|explanation|help|assistance|advice)\b/gi,
        suggestion: "accept $1 $2",
        message: "\"except\" (exclude) vs \"accept\" (receive/agree)",
        hasCapture: true
    },

    // ──────────────────────────────────────────────────────────
    // FIX #2: EGGCORNS — Updated to handle hyphens
    // ──────────────────────────────────────────────────────────
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bsneak[\s\-]+peak\b/gi,
        suggestion: "sneak peek",
        message: "\"sneak peak\" should be \"sneak peek\" (a peek is a look)"
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bbaited[\s\-]+breath\b/gi,
        suggestion: "bated breath",
        message: "\"baited breath\" should be \"bated breath\" (bated means restrained)"
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bnip[\s\-]+it[\s\-]+in[\s\-]+the[\s\-]+butt\b/gi,
        suggestion: "nip it in the bud",
        message: "\"nip it in the butt\" should be \"nip it in the bud\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bper[\s\-]+say\b/gi,
        suggestion: "per se",
        message: "\"per say\" should be \"per se\" (Latin: by itself)"
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bfor[\s\-]+all[\s\-]+intensive[\s\-]+purposes\b/gi,
        suggestion: "for all intents and purposes",
        message: "\"for all intensive purposes\" should be \"for all intents and purposes\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bcould[\s\-]+care[\s\-]+less\b/gi,
        suggestion: "couldn't care less",
        message: "\"could care less\" should be \"couldn't care less\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bone[\s\-]+in[\s\-]+the[\s\-]+same\b/gi,
        suggestion: "one and the same",
        message: "\"one in the same\" should be \"one and the same\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bdeep[\s\-]+seeded\b/gi,
        suggestion: "deep-seated",
        message: "\"deep seeded\" should be \"deep-seated\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bfree[\s\-]+reign\b/gi,
        suggestion: "free rein",
        message: "\"free reign\" should be \"free rein\" (rein as in horse reins)"
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bpeaked[\s\-]+(my|your|his|her|our|their)[\s\-]+interest\b/gi,
        suggestion: "piqued $1 interest",
        message: "\"peaked interest\" should be \"piqued interest\"",
        hasCapture: true
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bcase[\s\-]+and[\s\-]+point\b/gi,
        suggestion: "case in point",
        message: "\"case and point\" should be \"case in point\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bwet[\s\-]+(my|your|his|her|our|their|the)[\s\-]+appetite\b/gi,
        suggestion: "whet $1 appetite",
        message: "\"wet appetite\" should be \"whet appetite\"",
        hasCapture: true
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bbeckon[\s\-]+call\b/gi,
        suggestion: "beck and call",
        message: "\"beckon call\" should be \"beck and call\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bby[\s\-]+in[\s\-]+large\b/gi,
        suggestion: "by and large",
        message: "\"by in large\" should be \"by and large\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bdoggy[\s\-]+dog[\s\-]+world\b/gi,
        suggestion: "dog-eat-dog world",
        message: "\"doggy dog world\" should be \"dog-eat-dog world\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bdog[\s\-]+eat[\s\-]+dog[\s\-]+world\b/gi,
        suggestion: "dog-eat-dog world",
        message: "Should be hyphenated: \"dog-eat-dog world\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bescape[\s\-]+goat\b/gi,
        suggestion: "scapegoat",
        message: "\"escape goat\" should be \"scapegoat\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bmute[\s\-]+point\b/gi,
        suggestion: "moot point",
        message: "\"mute point\" should be \"moot point\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bwreck[\s\-]+havoc\b/gi,
        suggestion: "wreak havoc",
        message: "\"wreck havoc\" should be \"wreak havoc\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bwreak[\s\-]+havock\b/gi,
        suggestion: "wreak havoc",
        message: "\"wreak havock\" should be \"wreak havoc\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bon[\s\-]+tender[\s\-]*hooks?\b/gi,
        suggestion: "on tenterhooks",
        message: "\"on tender hooks\" should be \"on tenterhooks\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bextract[\s\-]+revenge\b/gi,
        suggestion: "exact revenge",
        message: "\"extract revenge\" should be \"exact revenge\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bshoe[\s\-]+in\b/gi,
        suggestion: "shoo-in",
        message: "\"shoe in\" should be \"shoo-in\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'warning',
        pattern: /\bhone[\s\-]+in\b/gi,
        suggestion: "home in",
        message: "\"hone in\" should be \"home in\" (home in on a target)"
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\btow[\s\-]+the[\s\-]+line\b/gi,
        suggestion: "toe the line",
        message: "\"tow the line\" should be \"toe the line\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bpiece[\s\-]+of[\s\-]+mind\b/gi,
        suggestion: "peace of mind",
        message: "\"piece of mind\" should be \"peace of mind\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\btake[\s\-]+(it[\s\-]+)?for[\s\-]+granite\b/gi,
        suggestion: "take $1for granted",
        message: "\"take for granite\" should be \"take for granted\"",
        hasCapture: true
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bchock[\s\-]+it[\s\-]+up\b/gi,
        suggestion: "chalk it up",
        message: "\"chock it up\" should be \"chalk it up\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bslight[\s\-]+of[\s\-]+hand\b/gi,
        suggestion: "sleight of hand",
        message: "\"slight of hand\" should be \"sleight of hand\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bspit[\s\-]+and[\s\-]+image\b/gi,
        suggestion: "spitting image",
        message: "\"spit and image\" should be \"spitting image\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bsupposably\b/gi,
        suggestion: "supposedly",
        message: "\"supposably\" should be \"supposedly\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bexpresso\b/gi,
        suggestion: "espresso",
        message: "\"expresso\" should be \"espresso\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bfirst[\s\-]+come[\s\-]+first[\s\-]+serve\b/gi,
        suggestion: "first come, first served",
        message: "Should be \"first come, first served\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bfirst[\s\-]+come[\s\-]+first[\s\-]+serve[\s\-]+basis\b/gi,
        suggestion: "first-come, first-served basis",
        message: "Should be \"first-come, first-served basis\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bfall[\s\-]+by[\s\-]+the[\s\-]+waste[\s\-]+side\b/gi,
        suggestion: "fall by the wayside",
        message: "\"fall by the waste side\" should be \"fall by the wayside\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bfall[\s\-]+by[\s\-]+the[\s\-]+way[\s\-]+side\b/gi,
        suggestion: "fall by the wayside",
        message: "\"fall by the way side\" should be \"fall by the wayside\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bpassive[\s\-]+time\b/gi,
        suggestion: "pastime",
        message: "\"passive time\" should be \"pastime\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bold[\s\-]+wise[\s\-]+tale\b/gi,
        suggestion: "old wives' tale",
        message: "\"old wise tale\" should be \"old wives' tale\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bold[\s\-]+wive's[\s\-]+tale\b/gi,
        suggestion: "old wives' tale",
        message: "Should be \"old wives' tale\" (plural possessive)"
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bself[\s\-]+depreciating\b/gi,
        suggestion: "self-deprecating",
        message: "\"self depreciating\" should be \"self-deprecating\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bunchartered[\s\-]+(territory|waters|ground)\b/gi,
        suggestion: "uncharted $1",
        message: "\"unchartered\" should be \"uncharted\"",
        hasCapture: true
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'warning',
        pattern: /\bchomping[\s\-]+at[\s\-]+the[\s\-]+bit\b/gi,
        suggestion: "champing at the bit",
        message: "Traditionally \"champing at the bit\" (though \"chomping\" is now widely accepted)"
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bstatue[\s\-]+of[\s\-]+limitations\b/gi,
        suggestion: "statute of limitations",
        message: "\"statue of limitations\" should be \"statute of limitations\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bintensive[\s\-]+purposes\b/gi,
        suggestion: "intents and purposes",
        message: "\"intensive purposes\" should be \"intents and purposes\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bin[\s\-]+loo[\s\-]+of\b/gi,
        suggestion: "in lieu of",
        message: "\"in loo of\" should be \"in lieu of\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bin[\s\-]+lew[\s\-]+of\b/gi,
        suggestion: "in lieu of",
        message: "\"in lew of\" should be \"in lieu of\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bgive[\s\-]+leadway\b/gi,
        suggestion: "give leeway",
        message: "\"give leadway\" should be \"give leeway\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bbare[\s\-]+with[\s\-]+me\b/gi,
        suggestion: "bear with me",
        message: "\"bare with me\" should be \"bear with me\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bbear[\s\-]+the[\s\-]+blunt\b/gi,
        suggestion: "bear the brunt",
        message: "\"bear the blunt\" should be \"bear the brunt\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bpeel[\s\-]+(my|your|his|her|our|their)[\s\-]+interest\b/gi,
        suggestion: "pique $1 interest",
        message: "\"peel interest\" should be \"pique interest\"",
        hasCapture: true
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bbonified\b/gi,
        suggestion: "bona fide",
        message: "\"bonified\" should be \"bona fide\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bbone[\s\-]+a[\s\-]+fied\b/gi,
        suggestion: "bona fide",
        message: "Should be \"bona fide\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'error',
        pattern: /\bwreckless\b/gi,
        suggestion: "reckless",
        message: "\"wreckless\" should be \"reckless\""
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'warning',
        pattern: /\bvery[\s\-]+unique\b/gi,
        suggestion: "unique",
        message: "\"unique\" already means one of a kind; \"very unique\" is redundant"
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'warning',
        pattern: /\bmost[\s\-]+unique\b/gi,
        suggestion: "unique",
        message: "\"unique\" already means one of a kind; \"most unique\" is redundant"
    },
    {
        type: 'eggcorn',
        category: 'phrase',
        severity: 'warning',
        pattern: /\bmore[\s\-]+unique\b/gi,
        suggestion: "more unusual",
        message: "\"unique\" already means one of a kind; consider \"more unusual\""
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
        suggestion: "$1 $2",
        message: "Add space after sentence-ending punctuation",
        hasCapture: true
    },

    // Space before punctuation (simple, no duplicates)
    {
        type: 'punctuation',
        category: 'punctuation',
        severity: 'error',
        pattern: /\s+([,;:.?!])(?!\1)/g,
        suggestion: "$1",
        message: "Remove space before punctuation",
        hasCapture: true
    },

    // Space before duplicate punctuation - report as single consolidated fix
    {
        type: 'punctuation',
        category: 'punctuation',
        severity: 'error',
        pattern: /\s+([,;])\1+/g,
        suggestion: "$1",
        message: "Remove space and duplicate punctuation",
        hasCapture: true
    },
    {
        type: 'punctuation',
        category: 'punctuation',
        severity: 'error',
        pattern: /\s+([?!])\1+/g,
        suggestion: "$1",
        message: "Remove space and duplicate punctuation",
        hasCapture: true
    },

    // Missing space after comma
    {
        type: 'punctuation',
        category: 'punctuation',
        severity: 'error',
        pattern: /,([^\s\d"\n])/g,
        suggestion: ", $1",
        message: "Add space after comma",
        hasCapture: true
    },

    // Missing space after semicolon or colon
    {
        type: 'punctuation',
        category: 'punctuation',
        severity: 'error',
        pattern: /([;:])([^\s\d/\n])/g,
        suggestion: "$1 $2",
        message: "Add space after punctuation",
        hasCapture: true
    },

    // Duplicate punctuation (,, ;;) - standalone, no space before
    {
        type: 'punctuation',
        category: 'punctuation',
        severity: 'error',
        pattern: /(?<!\s)([,;])\1+/g,
        suggestion: "$1",
        message: "Remove duplicate punctuation",
        hasCapture: true
    },

    // Excessive question marks (without space before)
    {
        type: 'punctuation',
        category: 'punctuation',
        severity: 'warning',
        pattern: /(?<!\s)\?{2,}/g,
        suggestion: "?",
        message: "Consider using a single question mark"
    },

    // Excessive exclamation marks (without space before)
    {
        type: 'punctuation',
        category: 'punctuation',
        severity: 'warning',
        pattern: /(?<!\s)!{2,}/g,
        suggestion: "!",
        message: "Consider using a single exclamation mark"
    },

    // Period followed by comma (typo)
    {
        type: 'punctuation',
        category: 'punctuation',
        severity: 'error',
        pattern: /\.,/g,
        suggestion: ".",
        message: "Remove extra punctuation"
    },

    // Comma followed by period (typo)
    {
        type: 'punctuation',
        category: 'punctuation',
        severity: 'error',
        pattern: /,\./g,
        suggestion: ".",
        message: "Remove extra punctuation"
    },

    // ──────────────────────────────────────────────────────────
    // REPEATED WORDS (must come before a/an rule to handle "a a")
    // ──────────────────────────────────────────────────────────
    {
        type: 'repeated-word',
        category: 'grammar',
        severity: 'warning',
        pattern: /\b(\w+)\s+\1\b/gi,
        suggestion: "$1",
        message: "Repeated word: \"$1\"",
        hasCapture: true,
        priority: 10, // Higher priority to run before a/an rules
        validate: (match, captured) => {
            const word = captured.toLowerCase();
            // Words that can legitimately be repeated
            const validRepeats = [
                'had',      // "had had" - past perfect
                'that',     // "that that" - demonstrative + relative pronoun
                'out',      // "out out" - emphatic
                'very',     // "very very" - emphatic
                'really',   // "really really" - emphatic
                'so',       // "so so" - meaning mediocre
                'no',       // "no no" - emphatic negative
                'now',      // "now now" - calming interjection
                'there',    // "there there" - comforting
                'well',     // "well well" - interjection
                'bye',      // "bye bye"
                'night',    // "night night"
                'uh',       // "uh uh"
                'oh',       // "oh oh"
                'ha',       // "ha ha"
                'go',       // "go go go"
                'come',     // "come come"
                'never',    // "never never" (rare but valid)
                'do',       // in questions: "what do do about..."
            ];
            // If word is in validRepeats, don't flag it (return false)
            return !validRepeats.includes(word);
        }
    },

    // ──────────────────────────────────────────────────────────
    // SPACING (only match actual space characters, not newlines)
    // ──────────────────────────────────────────────────────────
    {
        type: 'spacing',
        category: 'formatting',
        severity: 'warning',
        pattern: /([^ \t\n])[ \t]{2,}([^ \t\n])/g,
        suggestion: "$1 $2",
        message: "Multiple consecutive spaces",
        hasCapture: true
    },
    {
        type: 'spacing',
        category: 'formatting',
        severity: 'warning',
        pattern: /\([ \t]+/g,
        suggestion: "(",
        message: "Remove space after opening parenthesis"
    },
    {
        type: 'spacing',
        category: 'formatting',
        severity: 'warning',
        pattern: /[ \t]+\)/g,
        suggestion: ")",
        message: "Remove space before closing parenthesis"
    },
    {
        type: 'spacing',
        category: 'formatting',
        severity: 'warning',
        pattern: /\[[ \t]+/g,
        suggestion: "[",
        message: "Remove space after opening bracket"
    },
    {
        type: 'spacing',
        category: 'formatting',
        severity: 'warning',
        pattern: /[ \t]+\]/g,
        suggestion: "]",
        message: "Remove space before closing bracket"
    },

    // ──────────────────────────────────────────────────────────
    // CAPITALIZATION
    // ──────────────────────────────────────────────────────────
    {
        type: 'capitalization',
        category: 'formatting',
        severity: 'warning',
        pattern: /\bi\b(?!')/g,  // Standalone "i" but not "i'" (contractions like "i'm" handled elsewhere)
        suggestion: "I",
        message: "Capitalize \"I\"",
        skipCasePreservation: true
    },
    {
        type: 'capitalization',
        category: 'formatting',
        severity: 'warning',
        pattern: /\bi'm\b/g,
        suggestion: "I'm",
        message: "Capitalize \"I'm\"",
        skipCasePreservation: true
    },
    {
        type: 'capitalization',
        category: 'formatting',
        severity: 'warning',
        pattern: /\bi'd\b/g,
        suggestion: "I'd",
        message: "Capitalize \"I'd\"",
        skipCasePreservation: true
    },
    {
        type: 'capitalization',
        category: 'formatting',
        severity: 'warning',
        pattern: /\bi'll\b/g,
        suggestion: "I'll",
        message: "Capitalize \"I'll\"",
        skipCasePreservation: true
    },
    {
        type: 'capitalization',
        category: 'formatting',
        severity: 'warning',
        pattern: /\bi've\b/g,
        suggestion: "I've",
        message: "Capitalize \"I've\"",
        skipCasePreservation: true
    },
];

// ============================================================
// COMPILED RULES (for performance, sorted by priority)
// ============================================================

const compiledRules = rules
    .map(rule => ({
        ...rule,
        regex: new RegExp(rule.pattern.source, rule.pattern.flags),
        priority: rule.priority || 0
    }))
    .sort((a, b) => (b.priority || 0) - (a.priority || 0));

// ============================================================
// CORE: checkText
// ============================================================

const paragraphCache = new Map();
const MAX_CACHE_SIZE = 500;

function getCacheKey(text, options) {
    if (!options || Object.keys(options).length === 0) return text;
    return text + '|' + JSON.stringify(options);
}

function checkParagraph(text, options) {
    if (!text || !text.trim()) return [];

    const cacheKey = getCacheKey(text, options);
    if (paragraphCache.has(cacheKey)) {
        // LRU: move to end (most recently used) by re-inserting
        const cached = paragraphCache.get(cacheKey);
        paragraphCache.delete(cacheKey);
        paragraphCache.set(cacheKey, cached);
        return cached;
    }

    const {
        includeTypes = null,      // Array of types to include, or null for all
        excludeTypes = null,      // Array of types to exclude
        includeCategories = null, // Array of categories to include, or null for all
        excludeCategories = null, // Array of categories to exclude
        minSeverity = null,       // 'error', 'warning', or 'suggestion'
    } = options;

    const severityLevels = { 'error': 3, 'warning': 2, 'suggestion': 1 };
    const minSeverityLevel = minSeverity ? severityLevels[minSeverity] || 0 : 0;

    const issues = [];

    // FIX #4: Get URL ranges to skip corrections inside URLs
    const urlRanges = getUrlRanges(text);

    for (const rule of compiledRules) {
        // Filter by type
        if (includeTypes && !includeTypes.includes(rule.type)) continue;
        if (excludeTypes && excludeTypes.includes(rule.type)) continue;

        // Filter by category
        if (includeCategories && !includeCategories.includes(rule.category)) continue;
        if (excludeCategories && excludeCategories.includes(rule.category)) continue;

        // Filter by severity
        const ruleSeverity = severityLevels[rule.severity] || 2;
        if (ruleSeverity < minSeverityLevel) continue;

        // Reset lastIndex to avoid shared state — no need to allocate a new RegExp
        const safeRegex = rule.regex;
        safeRegex.lastIndex = 0;

        let match;
        while ((match = safeRegex.exec(text)) !== null) {
            const fullMatch = match[0];

            // Guard against zero-length matches
            if (fullMatch.length === 0) {
                safeRegex.lastIndex++;
                continue;
            }

            const capturedGroup = match[1] || '';
            const capturedGroup2 = match[2] || '';
            const capturedGroup3 = match[3] || '';

            // Determine the actual matched range
            let from = match.index;
            let to = match.index + fullMatch.length;

            // FIX #4: Skip if inside URL
            if (isInsideUrl(from, fullMatch.length, urlRanges)) {
                continue;
            }

            // If rule targets a specific group within the match
            if (rule.matchGroup !== undefined && match[rule.matchGroup] !== undefined) {
                const groupText = match[rule.matchGroup];
                let searchOffset = 0;
                for (let i = 1; i < rule.matchGroup; i++) {
                    if (match[i] !== undefined) {
                        const prevGroupPos = fullMatch.indexOf(match[i], searchOffset);
                        if (prevGroupPos !== -1) {
                            searchOffset = prevGroupPos + match[i].length;
                        }
                    }
                }
                const groupStart = fullMatch.indexOf(groupText, searchOffset);
                if (groupStart !== -1) {
                    from = match.index + groupStart;
                    to = from + groupText.length;
                }
            }

            // Check exclude pattern
            if (rule.exclude) {
                const textToCheck = rule.hasCapture ? capturedGroup : fullMatch;
                if (rule.exclude.test(textToCheck)) {
                    continue;
                }
            }

            // Check custom validator
            if (rule.validate) {
                if (!rule.validate(fullMatch, capturedGroup)) {
                    continue;
                }
            }

            // Build the suggestion
            let suggestion;
            if (rule.smartReplace) {
                suggestion = rule.smartReplace(fullMatch);
            } else if (rule.hasCapture) {
                suggestion = rule.suggestion
                    .replace(/\$1/g, capturedGroup)
                    .replace(/\$2/g, capturedGroup2)
                    .replace(/\$3/g, capturedGroup3);
                // Preserve case of the full match (unless skipCasePreservation is set)
                if (!rule.skipCasePreservation) {
                    suggestion = preserveCase(fullMatch, suggestion);
                }
            } else {
                if (rule.skipCasePreservation) {
                    suggestion = rule.suggestion;
                } else {
                    suggestion = preserveCase(fullMatch, rule.suggestion);
                }
            }

            // Build message
            let message = rule.message || `Consider: "${suggestion}"`;
            message = message
                .replace(/\$1/g, capturedGroup)
                .replace(/\$2/g, capturedGroup2)
                .replace(/\$3/g, capturedGroup3);

            issues.push({
                from,
                to,
                match: fullMatch,
                suggestion,
                type: rule.type,
                category: rule.category || 'general',
                severity: rule.severity || 'warning',
                message
            });
        }
    }

    // Sort issues by position (earliest first), then by length (longest first)
    issues.sort((a, b) => {
        if (a.from !== b.from) return a.from - b.from;
        return (b.to - b.from) - (a.to - a.from);  // Longer matches first
    });

    // Remove overlapping issues (keep the first/longest one at each position)
    const filtered = [];
    for (const issue of issues) {
        const overlaps = filtered.some(
            existing =>
                (issue.from >= existing.from && issue.from < existing.to) ||
                (issue.to > existing.from && issue.to <= existing.to) ||
                (issue.from <= existing.from && issue.to >= existing.to)
        );
        if (!overlaps) {
            filtered.push(issue);
        }
    }

    // LRU eviction: remove oldest entry when full
    if (paragraphCache.size >= MAX_CACHE_SIZE) {
        const oldestKey = paragraphCache.keys().next().value;
        paragraphCache.delete(oldestKey);
    }
    paragraphCache.set(cacheKey, filtered);
    return filtered;
}

function checkText(text, options = {}) {
    if (!text || !text.trim()) return [];

    let start = 0;
    const allIssues = [];

    while (start < text.length) {
        let end = text.indexOf('\n', start);
        if (end === -1) end = text.length;

        const paragraphText = text.substring(start, end);
        if (paragraphText.trim()) {
            const paragraphIssues = checkParagraph(paragraphText, options);
            for (const issue of paragraphIssues) {
                allIssues.push({
                    ...issue,
                    from: start + issue.from,
                    to: start + issue.to
                });
            }
        }
        start = end + 1;
    }

    return allIssues;
}

// ============================================================
// CORE: autoFix
// ============================================================

function autoFix(text, options = {}) {
    if (!text || !text.trim()) return text;

    const {
        onlyErrors = false,  // Only fix errors, not warnings/suggestions
        maxPasses = 3,       // Maximum number of fix passes for idempotency
        ...checkOptions
    } = options;

    if (onlyErrors) {
        checkOptions.minSeverity = 'error';
    }

    let result = text;
    let previousResult = '';
    let passes = 0;

    // Keep applying fixes until no more changes or max passes reached
    while (result !== previousResult && passes < maxPasses) {
        previousResult = result;
        const issues = checkText(result, checkOptions);

        if (issues.length === 0) break;

        // Sort by position descending so we can replace from end to start
        // without messing up earlier indices
        const sorted = [...issues].sort((a, b) => b.from - a.from);

        for (const issue of sorted) {
            result =
                result.substring(0, issue.from) +
                issue.suggestion +
                result.substring(issue.to);
        }

        passes++;
    }

    return result;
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
    };

    for (const issue of issues) {
        // Count by type
        summary.byType[issue.type] = (summary.byType[issue.type] || 0) + 1;

        // Count by category
        summary.byCategory[issue.category] = (summary.byCategory[issue.category] || 0) + 1;

        // Count by severity
        if (summary.bySeverity[issue.severity] !== undefined) {
            summary.bySeverity[issue.severity]++;
        }
    }

    return summary;
}

// ============================================================
// UTILITY: highlightIssues (for display purposes)
// ============================================================

function highlightIssues(text, issues, options = {}) {
    const {
        beforeMark = '>>>',
        afterMark = '<<<',
        showSuggestion = true
    } = options;

    if (issues.length === 0) return text;

    // Sort by position descending
    const sorted = [...issues].sort((a, b) => b.from - a.from);

    let result = text;
    for (const issue of sorted) {
        const original = result.substring(issue.from, issue.to);
        let replacement = `${beforeMark}${original}${afterMark}`;
        if (showSuggestion) {
            replacement += `[${issue.suggestion}]`;
        }
        result =
            result.substring(0, issue.from) +
            replacement +
            result.substring(issue.to);
    }

    return result;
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
};