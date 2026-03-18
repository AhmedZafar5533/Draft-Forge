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
        severity: 'warning',
        pattern: /\bshed\b(?=\s+(?:never|always|been|done|gone|said|known|thought|felt|seen|heard|told|asked|tried|left|found|wanted|needed|hoped|planned|decided|chosen|forgotten|lost|won|kept|made|taken|given|written|read|bought|sold|built|broken|hidden|shown|spoken|run|come|gone|fallen|risen|grown|become|begun|brought|caught|fought|taught|sat|stood|lay|woken|worn|eaten|drunk|slept|dreamt|cried|smiled|laughed|walked|talked|stayed|waited|watched|worked|played|lived|died|loved|hated|feared|trusted|promised|refused|agreed|moved|changed|started|stopped|finished|continued|returned|arrived|left|called|asked|told|said|thought|felt|known|seen|heard|believed|understood|remembered|forgotten|learned|realized|wondered|worried|hoped|wished|imagined|expected|accepted|admitted|allowed|appeared|avoided|caused|considered|created|described|developed|discovered|discussed|enjoyed|entered|existed|experienced|explained|expressed|followed|formed|happened|helped|included|increased|indicated|involved|led|managed|mentioned|noticed|occurred|offered|opened|paid|picked|pointed|provided|received|recognized|reduced|referred|remained|required|showed|suggested|supported|turned|used|waited|walked))/gi,
        suggestion: "she'd",
        message: "Possibly meant \"she'd\" (she had/would)"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'warning',
        pattern: /\bhed\b(?=\s+(?:never|always|been|done|gone|said|known|thought|felt|seen|heard|told|asked|tried|left|found|wanted|needed|hoped|planned|decided|chosen|forgotten|lost|won|kept|made|taken|given|written|read|bought|sold|built|broken|hidden|shown|spoken|run|come|gone|fallen|risen|grown|become|begun|brought|caught|fought|taught|sat|stood|lay|woken|worn|eaten|drunk|slept|dreamt|cried|smiled|laughed|walked|talked|stayed|waited|watched|worked|played|lived|died|loved|hated|feared|trusted|promised|refused|agreed|moved|changed|started|stopped|finished|continued|returned|arrived|left|called|asked|told|said|thought|felt|known|seen|heard|believed|understood|remembered|forgotten|learned|realized|wondered|worried|hoped|wished|imagined|expected|accepted|admitted|allowed|appeared|avoided|caused|considered|created|described|developed|discovered|discussed|enjoyed|entered|existed|experienced|explained|expressed|followed|formed|happened|helped|included|increased|indicated|involved|led|managed|mentioned|noticed|occurred|offered|opened|paid|picked|pointed|provided|received|recognized|reduced|referred|remained|required|showed|suggested|supported|turned|used|waited|walked))/gi,
        suggestion: "he'd",
        message: "Possibly meant \"he'd\" (he had/would)"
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
        pattern: /\bhed\b(?=\s+(?:be|have|had|go|do|say|make|take|know|think|see|want|leave|never|always|just|probably|only|already|really|definitely|certainly|better|rather|soon|finally))\b/gi,
        suggestion: "he'd",
        message: "Likely meant \"he'd\" (he had/he would)"
    },
    {
        type: 'apostrophe',
        category: 'punctuation',
        severity: 'warning',
        pattern: /\bshed\b(?=\s+(?:be|have|had|go|do|say|make|take|know|think|see|want|leave|never|always|just|probably|only|already|really|definitely|certainly|better|rather|soon|finally))\b/gi,
        suggestion: "she'd",
        message: "Likely meant \"she'd\" (she had/she would)"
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

function checkText(text, options = {}) {
    if (!text || !text.trim()) return [];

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

        // Clone the regex to avoid shared state mutation
        const safeRegex = new RegExp(rule.regex.source, rule.regex.flags);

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

    return filtered;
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