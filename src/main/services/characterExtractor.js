/**
 * characterExtractor.js
 * Local, deterministic character extraction pipeline using compromise NLP.
 * No LLMs or network calls — runs entirely on the main process thread.
 *
 * Extraction strategy (three complementary signals):
 *   1. #Person tag  – catches common dictionary names ("John", "Mary")
 *   2. Possessive tag with uppercase stem – catches "Kal's", "Lyra's"
 *   3. TitleCase Noun/Adjective/ProperNoun tokens – catches "Eadric", "Lyra"
 *      — filtered against a large false-positive set and number-tag detection
 */

import nlp from 'compromise'
import {
  getProjectCharacters,
  upsertCharacter,
  clearMentionsForDoc,
  bulkInsertMentions
} from './database.js'

// ─── False-positive word filter ────────────────────────────────────────────
const FALSE_POSITIVES = new Set([
  // Days
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
  // Months
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
  // Narrative structure
  'chapter', 'part', 'prologue', 'epilogue', 'book', 'section', 'volume',
  // Directions
  'north', 'south', 'east', 'west', 'northern', 'southern', 'eastern', 'western',
  // Titles used standalone
  'god', 'lord', 'lady', 'king', 'queen', 'sir', 'majesty', 'prince', 'princess',
  // Pronouns
  'i', 'he', 'she', 'they', 'we', 'it',
  // Articles / conjunctions / prepositions
  'the', 'a', 'an', 'and', 'but', 'or', 'so', 'yet', 'for', 'nor',
  'in', 'on', 'at', 'of', 'to', 'by', 'up', 'as', 'if', 'is', 'be',
  'do', 'go', 'no', 'not', 'now', 'then', 'there', 'here', 'that', 'this',
  // Common adverbs / adjectives that can appear capitalised
  'true', 'false', 'new', 'old', 'once', 'still', 'just', 'very', 'quite',
  'rather', 'almost', 'again', 'also', 'only', 'even', 'such', 'much',
  // Number words that compromise doesn't always tag as Cardinal
  'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen',
  'eighteen', 'nineteen', 'twenty', 'thirty', 'forty', 'fifty', 'sixty',
  'seventy', 'eighty', 'ninety', 'hundred', 'thousand', 'million',
  'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth',
  'ninth', 'tenth', 'last', 'next'
])

// Tags that indicate a numeric / non-name token
const NUMBER_TAGS = new Set(['Value', 'TextValue', 'Cardinal', 'Ordinal', 'NumericValue'])

// Tags that indicate a valid noun-like token
const NOUN_TAGS = new Set(['Noun', 'ProperNoun', 'Adjective', 'Singular'])

/**
 * Returns true if the given term tag array includes any numeric tag.
 */
function isNumericTerm(tags) {
  return tags.some(t => NUMBER_TAGS.has(t))
}

/**
 * Strips possessives and trailing/leading punctuation from a raw token.
 * "Kal's" → "Kal",  "Lyra," → "Lyra"
 */
function normalizeName(raw) {
  return raw
    .replace(/'s\b/gi, '')
    .replace(/[''".,!?;:]+$/, '')
    .replace(/^[''"]+/, '')
    .trim()
}

/**
 * Resolve a short first-name to a canonical full name already in the DB.
 * "Lyra" → "Lyra Ashfen" if that character exists.
 */
function resolveToExisting(name, existingChars) {
  const nameLower = name.toLowerCase()
  const exact = existingChars.find(c => c.full_name.toLowerCase() === nameLower)
  if (exact) return exact.full_name
  const partial = existingChars.find(c =>
    c.full_name.toLowerCase().split(/\s+/).includes(nameLower)
  )
  return partial ? partial.full_name : null
}

/**
 * Extract candidate person names from a single sentence.
 */
function extractNamesFromSentence(sentenceText) {
  const sentDoc = nlp(sentenceText)
  const termsJson = sentDoc.json()[0]?.terms ?? []
  const names = new Set()

  // Signal 1: #Person (works for dictionary names)
  sentDoc.match('#Person').out('array').forEach(n => {
    const norm = normalizeName(n)
    if (norm.length >= 2 && !FALSE_POSITIVES.has(norm.toLowerCase())) names.add(norm)
  })

  // Signals 2 & 3: scan all tokens
  for (let i = 0; i < termsJson.length; i++) {
    const term = termsJson[i]
    const tags = term.tags ?? []
    const text = term.text ?? ''

    // Must start with uppercase
    if (!/^[A-Z]/.test(text)) continue

    const norm = normalizeName(text)
    const lower = norm.toLowerCase()
    if (norm.length < 2) continue
    if (FALSE_POSITIVES.has(lower)) continue
    if (isNumericTerm(tags)) continue  // Filter numbers: "Two", "First", …

    // Signal 2: Possessive with uppercase stem ("Kal's", "Lyra's")
    if (tags.includes('Possessive')) {
      names.add(norm)
      continue
    }

    // Signal 3: TitleCase Noun/Adjective/ProperNoun (any position)
    const isNounLike = tags.some(t => NOUN_TAGS.has(t))
    if (isNounLike) {
      names.add(norm)
    }
  }

  return [...names]
}

/**
 * Main extraction function.
 *
 * @param {string} text       – Raw plain text of the chapter.
 * @param {string} docId      – Unique document identifier.
 * @param {string} projectId  – Project identifier.
 * @returns {{ characters: string[], mentionCount: number }}
 */
export async function processChapterMentions(text, docId, projectId) {
  if (!text || !text.trim()) return { characters: [], mentionCount: 0 }

  const existingChars = getProjectCharacters(projectId)
  const sentences = nlp(text).sentences().json()

  const mentionRows = []
  const seenCanonical = {}
  let mentionIndex = 0

  for (const sentObj of sentences) {
    const sentText = sentObj.text?.trim()
    if (!sentText) continue

    const rawNames = extractNamesFromSentence(sentText)
    if (!rawNames.length) continue

    for (const name of rawNames) {
      const canonical = resolveToExisting(name, existingChars) ?? name

      let charId = seenCanonical[canonical]
      if (charId === undefined) {
        charId = upsertCharacter(projectId, canonical)
        seenCanonical[canonical] = charId
        if (!existingChars.find(c => c.full_name === canonical)) {
          existingChars.push({ id: charId, full_name: canonical })
        }
      }

      mentionRows.push({
        character_id: charId,
        doc_id: docId,
        snippet: sentText,
        mention_index: mentionIndex++
      })
    }
  }

  clearMentionsForDoc(docId)
  bulkInsertMentions(mentionRows)

  const characters = [...new Set(Object.keys(seenCanonical))]
  console.log(`[CharacterExtractor] docId="${docId}" → ${characters.length} character(s), ${mentionRows.length} mention(s)`)
  return { characters, mentionCount: mentionRows.length }
}
