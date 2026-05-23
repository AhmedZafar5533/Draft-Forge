/**
 * characterExtractor.js
 * Advanced character extraction pipeline using pattern-based detection,
 * statistical analysis, and contextual heuristics.
 * Designed to work with any naming convention without hardcoded comparisons.
 */

import nlp from 'compromise'
import {
  getProjectCharacters,
  upsertCharacter,
  clearMentionsForDoc,
  bulkInsertMentions
} from './database.js'

// ─── Configuration ──────────────────────────────────────────────────────────

const CONFIG = {
  minNameLength: 2,
  maxNameLength: 50,
  maxNameParts: 8,
  minConfidence: 0.4,
  minPatternScore: 0.35,
  frequencyBoostThreshold: 3,
  frequencyBoostAmount: 0.15,
  similarityThreshold: 0.85,
  lastNameSimilarityThreshold: 0.75,
  nicknameMinLength: 3,
  debug: false,

  weights: {
    patternScore: 0.25,
    contextScore: 0.25,
    frequencyScore: 0.2,
    positionScore: 0.15,
    nlpConfirmation: 0.15
  }
}

// ─── Pattern Registry ───────────────────────────────────────────────────────

class PatternRegistry {
  constructor() {
    this.patterns = new Map()
    this.literalSets = new Map()
    this._initializeDefaults()
  }

  _initializeDefaults() {
    // Title patterns
    this.register('title', [
      /^(?:lord|lady|king|queen|prince|princess|duke|duchess|baron|baroness|count|countess|earl|marquis|emperor|empress)$/i,
      /^(?:captain|general|commander|admiral|colonel|lieutenant|marshal|sergeant|corporal|private|major)$/i,
      /^(?:ser|sir|dame|knight|master|maester|grand\s*master)$/i,
      /^(?:father|mother|brother|sister|elder|saint|reverend|bishop|priest|priestess)$/i,
      /^(?:doctor|professor|mage|wizard|sorcerer|sage|magister)$/i,
      /^(?:chief|thane|jarl|khan|chieftain|warlord|overlord)$/i,
      /^(?:mr|mrs|ms|miss|dr|prof)\.?$/i,
      /^(?:grand|high|arch|vice|deputy|assistant)$/i
    ])

    this.literalSets.set(
      'titles',
      new Set([
        'lord',
        'lady',
        'king',
        'queen',
        'prince',
        'princess',
        'duke',
        'duchess',
        'baron',
        'baroness',
        'count',
        'countess',
        'earl',
        'marquis',
        'marquess',
        'archduke',
        'grand duke',
        'high king',
        'emperor',
        'empress',
        'tsar',
        'tsarina',
        'pharaoh',
        'sultan',
        'sultana',
        'caliph',
        'emir',
        'raja',
        'rani',
        'shogun',
        'captain',
        'general',
        'sergeant',
        'commander',
        'admiral',
        'marshal',
        'lieutenant',
        'colonel',
        'major',
        'corporal',
        'private',
        'warden',
        'constable',
        'knight',
        'ser',
        'sir',
        'dame',
        'paladin',
        'champion',
        'ranger',
        'battlemaster',
        'warmaster',
        'swordmaster',
        'warlord',
        'chieftain',
        'father',
        'mother',
        'brother',
        'sister',
        'septon',
        'septa',
        'maester',
        'archmaester',
        'high priest',
        'priestess',
        'oracle',
        'prophet',
        'saint',
        'reverend',
        'bishop',
        'archbishop',
        'cardinal',
        'pope',
        'high priestess',
        'shaman',
        'druid',
        'archdruid',
        'cleric',
        'deacon',
        'abbot',
        'abbess',
        'doctor',
        'professor',
        'master',
        'apprentice',
        'scholar',
        'sage',
        'mage',
        'archmage',
        'wizard',
        'sorcerer',
        'sorceress',
        'magister',
        'enchanter',
        'enchantress',
        'necromancer',
        'conjurer',
        'alchemist',
        'arcanist',
        'battlemage',
        'spellweaver',
        'lorekeeper',
        'keeper',
        'agent',
        'elder',
        'chief',
        'thane',
        'jarl',
        'khan',
        'khal',
        'khaleesi',
        'hand',
        'regent',
        'steward',
        'castellan',
        'seneschal',
        'herald',
        'ambassador',
        'envoy',
        'overseer',
        'headmaster',
        'headmistress',
        'grandmaster',
        'guildmaster',
        'trader',
        'merchant prince',
        'grand',
        'high',
        'arch',
        'vice',
        'deputy',
        'assistant',
        'grand master',
        'grand maester'
      ])
    )

    // False positive patterns — comprehensive
    this.register('falsePositive', [
      // Days
      /^(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)$/i,
      // Months
      /^(?:january|february|march|april|may|june|july|august|september|october|november|december)$/i,
      // Seasons
      /^(?:spring|summer|autumn|fall|winter)$/i,
      // Time words
      /^(?:dawn|dusk|midnight|noon|morning|evening|afternoon|night|today|tomorrow|yesterday)$/i,
      // Structure words
      /^(?:chapter|part|book|section|volume|prologue|epilogue|appendix|index|preface)$/i,
      // Directions
      /^(?:north|south|east|west)(?:ern|erly|ward)?$/i,
      /^(?:northeast|northwest|southeast|southwest)(?:ern|erly)?$/i,
      // Pronouns
      /^(?:i|me|my|mine|myself|you|your|yours|yourself|he|him|his|himself|she|her|hers|herself)$/i,
      /^(?:it|its|itself|we|us|our|ours|ourselves|they|them|their|theirs|themselves)$/i,
      // Interrogatives / demonstratives
      /^(?:this|that|these|those|who|what|which|whom|whose|where|when|why|how)$/i,
      // Articles / conjunctions / basic prepositions
      /^(?:the|a|an|and|but|or|nor|so|yet|for|if|then|else|not)$/i,
      // Numbers
      /^(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)$/i,
      /^(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)$/i,
      /^(?:hundred|thousand|million|billion|dozen|half)$/i,
      // Adverbs / transition words
      /^(?:suddenly|however|meanwhile|perhaps|eventually|finally|actually|really)$/i,
      /^(?:sometimes|always|never|often|rarely|usually|certainly|probably|possibly)$/i,
      /^(?:unfortunately|fortunately|obviously|basically|simply|merely)$/i,
      /^(?:furthermore|therefore|moreover|nevertheless|otherwise|instead|indeed|already)$/i,
      /^(?:apparently|consequently|additionally|similarly|likewise|accordingly|regardless)$/i,
      /^(?:still|just|also|too|very|quite|rather|fairly|pretty|almost|nearly|hardly|barely)$/i,
      // Prepositions
      /^(?:in|on|at|by|to|from|with|without|about|above|below|under|over)$/i,
      /^(?:inside|outside|beneath|behind|beyond|between|among|through|across)$/i,
      // Indefinite pronouns / common nouns that start sentences
      /^(?:something|everything|nothing|someone|everyone|nobody|anything|anybody|everybody|somewhere|everywhere|nowhere)$/i,
      /^(?:each|every|either|neither|both|few|many|much|several|some|any|all|most|none)$/i,
      // Generic nouns that are never character names
      /^(?:god|goddess|gods|man|woman|boy|girl|child|children|people|person|folk|folks)$/i,
      // Common sentence-start words that aren't names
      /^(?:there|here|such|only|even|well|now|back|away|down|up|out|off|over|again)$/i,
      /^(?:once|after|before|while|until|since|though|although|because|unless|whether)$/i,
      /^(?:within|during|upon|into|onto|toward|towards|along|against|around|beside|besides)$/i,
      // Common verbs that can appear capitalized at sentence start
      /^(?:see|saw|been|being|having|going|coming|making|taking|giving|getting|looking)$/i,
      /^(?:follow|following|followed|report|reporting|reported|thank|thanking|thanked)$/i,
      /^(?:let|like|need|want|keep|find|give|tell|call|try|ask|use|seem|help|show|turn)$/i,
      // Common adjectives / descriptors at sentence start
      /^(?:good|great|old|new|big|small|long|short|young|little|large|dark|bright|cold|hot|warm)$/i,
      /^(?:other|another|next|last|only|own|same|different|certain|real|true|full|right|wrong)$/i,
      // War, battle, etc. — common nouns
      /^(?:war|battle|fight|peace|death|life|time|day|night|world|land|sea|sky|storm|fire|ice|water|stone|iron|steel|gold|silver|blood|bone|flesh|shadow|light|dark|darkness)$/i,
      // Building / place types
      /^(?:castle|tower|wall|gate|door|hall|room|house|home|city|town|village|kingdom|realm|empire|forest|mountain|river|lake|valley|cliff|cliffs|hill|island|bridge|road|path|garden|temple|church|inn|tavern)$/i,
      // Abstract / action nouns that appear sentence-initially
      /^(?:power|hope|fear|love|hate|anger|joy|pain|truth|honor|glory|duty|fate|chance|rest|rise|fall|end|way|thing|place|point|part|side|hand|head|eye|face|voice|word|name)$/i,
      // More sentence-initial words
      /^(?:gathering|riders|already|thank|report)$/i
    ])

    // Contraction patterns — to filter out false fantasy names
    this.register('contraction', [
      /^(?:i|you|he|she|it|we|they|who|what|that|there|here|where|how|why|when|let|don|didn|won|wouldn|couldn|shouldn|isn|aren|wasn|weren|hasn|haven|hadn|can|could|would|should|shall|will|must|might|may|do|does|did|am|is|are|was|were|has|have|had)'(?:s|t|ll|re|ve|d|m)$/i,
      /^(?:i|you|he|she|it|we|they|who|what|that|there|here|where|how|why|when|let|don|didn|won|wouldn|couldn|shouldn|isn|aren|wasn|weren|hasn|haven|hadn|can|could|would|should|shall|will|must|might|may|do|does|did|am|is|are|was|were|has|have|had)[''](?:s|t|ll|re|ve|d|m)$/i
    ])

    // Connector patterns
    this.register('connector', [
      /^(?:of|the|von|van|de|del|della|di|da|du|des|la|le|les)$/i,
      /^(?:al|el|ibn|bin|bint|ben|bat|bar|abu)$/i,
      /^(?:ap|ab|mac|mc|nic|ni|n[ií]|o|ua|ui|fitz)$/i,
      /^(?:son|daughter|child|born|house|clan|tribe)$/i
    ])

    // Indicator verb patterns — comprehensive
    this.register('indicatorVerb', [
      // Speech verbs
      /^(?:say|says|said|saying)$/i,
      /^(?:ask|asks|asked|asking)$/i,
      /^(?:reply|replies|replied|replying)$/i,
      /^(?:answer|answers|answered|answering)$/i,
      /^(?:whisper|whispers|whispered|whispering)$/i,
      /^(?:shout|shouts|shouted|shouting)$/i,
      /^(?:call|calls|called|calling)$/i,
      /^(?:mutter|mutters|muttered|muttering)$/i,
      /^(?:murmur|murmurs|murmured|murmuring)$/i,
      /^(?:declare|declares|declared|declaring)$/i,
      /^(?:exclaim|exclaims|exclaimed|exclaiming)$/i,
      /^(?:demand|demands|demanded|demanding)$/i,
      /^(?:insist|insists|insisted|insisting)$/i,
      /^(?:suggest|suggests|suggested|suggesting)$/i,
      /^(?:explain|explains|explained|explaining)$/i,
      /^(?:state|states|stated|stating)$/i,
      /^(?:command|commands|commanded|commanding)$/i,
      /^(?:beg|begs|begged|begging)$/i,
      /^(?:agree|agrees|agreed|agreeing)$/i,
      /^(?:cry|cries|cried|crying)$/i,
      /^(?:yell|yells|yelled|yelling)$/i,
      /^(?:scream|screams|screamed|screaming)$/i,
      /^(?:snap|snaps|snapped|snapping)$/i,
      /^(?:growl|growls|growled|growling)$/i,
      /^(?:hiss|hisses|hissed|hissing)$/i,
      /^(?:sigh|sighs|sighed|sighing)$/i,
      /^(?:groan|groans|groaned|groaning)$/i,
      /^(?:moan|moans|moaned|moaning)$/i,
      /^(?:plead|pleads|pleaded|pleading)$/i,
      /^(?:urge|urges|urged|urging)$/i,
      /^(?:warn|warns|warned|warning)$/i,
      /^(?:add|adds|added|adding)$/i,
      /^(?:continue|continues|continued|continuing)$/i,
      /^(?:begin|begins|began|beginning|begun)$/i,
      /^(?:interrupt|interrupts|interrupted|interrupting)$/i,
      /^(?:announce|announces|announced|announcing)$/i,
      /^(?:protest|protests|protested|protesting)$/i,
      /^(?:object|objects|objected|objecting)$/i,
      /^(?:observe|observes|observed|observing)$/i,
      /^(?:remark|remarks|remarked|remarking)$/i,
      /^(?:note|notes|noted|noting)$/i,
      /^(?:comment|comments|commented|commenting)$/i,
      /^(?:respond|responds|responded|responding)$/i,
      /^(?:counter|counters|countered|countering)$/i,
      /^(?:concede|concedes|conceded|conceding)$/i,
      /^(?:admit|admits|admitted|admitting)$/i,
      /^(?:confess|confesses|confessed|confessing)$/i,
      /^(?:promise|promises|promised|promising)$/i,
      /^(?:swear|swears|swore|swearing|sworn)$/i,
      /^(?:vow|vows|vowed|vowing)$/i,
      /^(?:breathe|breathes|breathed|breathing)$/i,
      /^(?:mouth|mouths|mouthed|mouthing)$/i,
      /^(?:chant|chants|chanted|chanting)$/i,
      /^(?:recite|recites|recited|reciting)$/i,
      /^(?:read|reads|reading)$/i,
      /^(?:sing|sings|sang|singing|sung)$/i,
      // Action/motion verbs
      /^(?:look|looks|looked|looking)$/i,
      /^(?:turn|turns|turned|turning)$/i,
      /^(?:walk|walks|walked|walking)$/i,
      /^(?:run|runs|ran|running)$/i,
      /^(?:stand|stands|stood|standing)$/i,
      /^(?:sit|sits|sat|sitting)$/i,
      /^(?:rise|rises|rose|rising|risen)$/i,
      /^(?:move|moves|moved|moving)$/i,
      /^(?:step|steps|stepped|stepping)$/i,
      /^(?:enter|enters|entered|entering)$/i,
      /^(?:leave|leaves|left|leaving)$/i,
      /^(?:smile|smiles|smiled|smiling)$/i,
      /^(?:frown|frowns|frowned|frowning)$/i,
      /^(?:laugh|laughs|laughed|laughing)$/i,
      /^(?:nod|nods|nodded|nodding)$/i,
      /^(?:shake|shakes|shook|shaking|shaken)$/i,
      /^(?:shrug|shrugs|shrugged|shrugging)$/i,
      /^(?:reach|reaches|reached|reaching)$/i,
      /^(?:grab|grabs|grabbed|grabbing)$/i,
      /^(?:hold|holds|held|holding)$/i,
      /^(?:think|thinks|thought|thinking)$/i,
      /^(?:know|knows|knew|knowing|known)$/i,
      /^(?:realize|realizes|realized|realizing)$/i,
      /^(?:feel|feels|felt|feeling)$/i,
      /^(?:see|sees|saw|seeing|seen)$/i,
      /^(?:hear|hears|heard|hearing)$/i,
      /^(?:watch|watches|watched|watching)$/i,
      /^(?:notice|notices|noticed|noticing)$/i,
      // Additional action verbs
      /^(?:draw|draws|drew|drawing|drawn)$/i,
      /^(?:stumble|stumbles|stumbled|stumbling)$/i,
      /^(?:fall|falls|fell|falling|fallen)$/i,
      /^(?:jump|jumps|jumped|jumping)$/i,
      /^(?:leap|leaps|leapt|leaping|leaped)$/i,
      /^(?:climb|climbs|climbed|climbing)$/i,
      /^(?:crouch|crouches|crouched|crouching)$/i,
      /^(?:kneel|kneels|knelt|kneeling)$/i,
      /^(?:bow|bows|bowed|bowing)$/i,
      /^(?:wave|waves|waved|waving)$/i,
      /^(?:point|points|pointed|pointing)$/i,
      /^(?:push|pushes|pushed|pushing)$/i,
      /^(?:pull|pulls|pulled|pulling)$/i,
      /^(?:lift|lifts|lifted|lifting)$/i,
      /^(?:drop|drops|dropped|dropping)$/i,
      /^(?:throw|throws|threw|throwing|thrown)$/i,
      /^(?:catch|catches|caught|catching)$/i,
      /^(?:kick|kicks|kicked|kicking)$/i,
      /^(?:strike|strikes|struck|striking|stricken)$/i,
      /^(?:swing|swings|swung|swinging)$/i,
      /^(?:dodge|dodges|dodged|dodging)$/i,
      /^(?:block|blocks|blocked|blocking)$/i,
      /^(?:charge|charges|charged|charging)$/i,
      /^(?:rush|rushes|rushed|rushing)$/i,
      /^(?:dash|dashes|dashed|dashing)$/i,
      /^(?:sprint|sprints|sprinted|sprinting)$/i,
      /^(?:halt|halts|halted|halting)$/i,
      /^(?:stop|stops|stopped|stopping)$/i,
      /^(?:pause|pauses|paused|pausing)$/i,
      /^(?:wait|waits|waited|waiting)$/i,
      /^(?:stare|stares|stared|staring)$/i,
      /^(?:gaze|gazes|gazed|gazing)$/i,
      /^(?:glance|glances|glanced|glancing)$/i,
      /^(?:peer|peers|peered|peering)$/i,
      /^(?:blink|blinks|blinked|blinking)$/i,
      /^(?:wince|winces|winced|wincing)$/i,
      /^(?:flinch|flinches|flinched|flinching)$/i,
      /^(?:gasp|gasps|gasped|gasping)$/i,
      /^(?:scowl|scowls|scowled|scowling)$/i,
      /^(?:grin|grins|grinned|grinning)$/i,
      /^(?:chuckle|chuckles|chuckled|chuckling)$/i,
      /^(?:snort|snorts|snorted|snorting)$/i,
      /^(?:weep|weeps|wept|weeping)$/i,
      /^(?:sob|sobs|sobbed|sobbing)$/i,
      /^(?:tremble|trembles|trembled|trembling)$/i,
      /^(?:shiver|shivers|shivered|shivering)$/i,
      /^(?:clench|clenches|clenched|clenching)$/i,
      /^(?:grip|grips|gripped|gripping)$/i,
      /^(?:embrace|embraces|embraced|embracing)$/i,
      /^(?:kiss|kisses|kissed|kissing)$/i,
      /^(?:touch|touches|touched|touching)$/i,
      /^(?:stroke|strokes|stroked|stroking)$/i,
      /^(?:place|places|placed|placing)$/i,
      /^(?:set|sets|setting)$/i,
      /^(?:lay|lays|laid|laying)$/i,
      /^(?:open|opens|opened|opening)$/i,
      /^(?:close|closes|closed|closing)$/i,
      /^(?:shut|shuts|shutting)$/i,
      /^(?:mount|mounts|mounted|mounting)$/i,
      /^(?:dismount|dismounts|dismounted|dismounting)$/i,
      /^(?:ride|rides|rode|riding|ridden)$/i,
      /^(?:cross|crosses|crossed|crossing)$/i,
      /^(?:follow|follows|followed|following)$/i,
      /^(?:lead|leads|led|leading)$/i,
      /^(?:approach|approaches|approached|approaching)$/i,
      /^(?:retreat|retreats|retreated|retreating)$/i,
      /^(?:advance|advances|advanced|advancing)$/i,
      /^(?:arrive|arrives|arrived|arriving)$/i,
      /^(?:depart|departs|departed|departing)$/i,
      /^(?:return|returns|returned|returning)$/i,
      /^(?:appear|appears|appeared|appearing)$/i,
      /^(?:disappear|disappears|disappeared|disappearing)$/i,
      /^(?:emerge|emerges|emerged|emerging)$/i,
      /^(?:vanish|vanishes|vanished|vanishing)$/i,
      /^(?:consider|considers|considered|considering)$/i,
      /^(?:wonder|wonders|wondered|wondering)$/i,
      /^(?:remember|remembers|remembered|remembering)$/i,
      /^(?:recall|recalls|recalled|recalling)$/i,
      /^(?:forget|forgets|forgot|forgetting|forgotten)$/i,
      /^(?:decide|decides|decided|deciding)$/i,
      /^(?:choose|chooses|chose|choosing|chosen)$/i,
      /^(?:study|studies|studied|studying)$/i,
      /^(?:examine|examines|examined|examining)$/i,
      /^(?:inspect|inspects|inspected|inspecting)$/i,
      /^(?:survey|surveys|surveyed|surveying)$/i
    ])

    // Name structure patterns
    this.register('nameStructure', [
      /^[A-Z][a-zàáâäãåæçèéêëìíîïñòóôöõøùúûüýÿ]{1,25}$/,
      /^[A-Z]'[A-Z][a-z]+$/,
      /^[A-Z][a-z]*'[a-zA-Z]+$/,
      /^[A-Z][a-z]+-[A-Z][a-z]+$/,
      /^(?:Mac|Mc|O')[A-Z][a-z]+$/,
      /^[A-ZÀÁÂÄÃÅÆÇÈÉÊËÌÍÎÏÑÒÓÔÖÕØÙÚÛÜÝŸ][a-zàáâäãåæçèéêëìíîïñòóôöõøùúûüýÿ]+$/
    ])
  }

  register(category, patterns) {
    if (!this.patterns.has(category)) {
      this.patterns.set(category, [])
    }
    this.patterns.get(category).push(...patterns)
  }

  matches(category, word) {
    if (!word) return false
    const patterns = this.patterns.get(category) || []
    return patterns.some((p) => p.test(word))
  }

  getPatterns(category) {
    return this.patterns.get(category) || []
  }

  getLiteralSet(name) {
    return this.literalSets.get(name) || new Set()
  }

  addPatterns(category, ...patterns) {
    this.register(category, patterns)
  }

  addLiterals(setName, ...literals) {
    if (!this.literalSets.has(setName)) {
      this.literalSets.set(setName, new Set())
    }
    literals.forEach((l) => this.literalSets.get(setName).add(l.toLowerCase()))
  }
}

const patternRegistry = new PatternRegistry()

// ─── Backwards Compatibility ────────────────────────────────────────────────

const ALL_TITLES = patternRegistry.getLiteralSet('titles')

function isTitle(word) {
  if (!word) return false
  return ALL_TITLES.has(word.toLowerCase()) || patternRegistry.matches('title', word)
}

// ─── Statistical Analyzers ──────────────────────────────────────────────────

class NamePatternAnalyzer {
  static analyze(str) {
    if (!str || str.length < CONFIG.minNameLength) {
      return { isValid: false, score: 0, features: {} }
    }

    const features = this._extractFeatures(str)
    const score = this._calculateScore(features)

    return {
      isValid: score >= CONFIG.minPatternScore && features.startsWithCapital,
      score: Math.max(0, Math.min(1, score)),
      features
    }
  }

  static _extractFeatures(str) {
    return {
      startsWithCapital: /^[A-ZÀÁÂÄÃÅÆÇÈÉÊËÌÍÎÏÑÒÓÔÖÕØÙÚÛÜÝŸ]/.test(str),
      hasLowercase: /[a-zàáâäãåæçèéêëìíîïñòóôöõøùúûüýÿ]/.test(str),
      hasUppercase: /[A-ZÀÁÂÄÃÅÆÇÈÉÊËÌÍÎÏÑÒÓÔÖÕØÙÚÛÜÝŸ]/.test(str),
      hasApostrophe: /['''`]/.test(str),
      hasHyphen: /-/.test(str),
      hasAccents: /[àáâäãåæçèéêëìíîïñòóôöõøùúûüýÿÀÁÂÄÃÅÆÇÈÉÊËÌÍÎÏÑÒÓÔÖÕØÙÚÛÜÝŸ]/.test(str),
      isPrefixedName: /^(?:Mac|Mc|O'|D'|De|Van|Von|Al|El)[A-ZÀÁÂÄÃÅÆÇÈÉÊËÌÍÎÏÑÒÓÔÖÕØÙÚÛÜÝŸ]/.test(
        str
      ),
      hasInternalCaps: /^[A-Z][a-z]+[A-Z]/.test(str),
      isAllCaps: /^[A-ZÀÁÂÄÃÅÆÇÈÉÊËÌÍÎÏÑÒÓÔÖÕØÙÚÛÜÝŸ]+$/.test(str) && str.length > 2,
      hasNumbers: /\d/.test(str),
      hasInvalidChars:
        /[^a-zA-ZàáâäãåæçèéêëìíîïñòóôöõøùúûüýÿÀÁÂÄÃÅÆÇÈÉÊËÌÍÎÏÑÒÓÔÖÕØÙÚÛÜÝŸ'''`\-\s]/.test(str),
      length: str.length,
      syllables: this._estimateSyllables(str),
      consonantVowelRatio: this._getConsonantVowelRatio(str),
      matchesNamePattern: patternRegistry.getPatterns('nameStructure').some((p) => p.test(str))
    }
  }

  static _calculateScore(features) {
    let score = 0.5

    if (features.startsWithCapital) score += 0.15
    if (features.hasLowercase && features.startsWithCapital) score += 0.1
    if (features.isPrefixedName) score += 0.2
    if (features.hasApostrophe && features.startsWithCapital) score += 0.1
    if (features.hasHyphen && !features.isAllCaps) score += 0.05
    if (features.hasAccents) score += 0.05
    if (features.matchesNamePattern) score += 0.15

    if (features.syllables >= 1 && features.syllables <= 5) score += 0.1
    if (features.syllables > 6) score -= 0.1

    if (features.consonantVowelRatio >= 0.5 && features.consonantVowelRatio <= 2.5) {
      score += 0.1
    } else if (features.consonantVowelRatio > 4 || features.consonantVowelRatio < 0.25) {
      score -= 0.2
    }

    if (!features.startsWithCapital) score -= 0.4
    if (features.isAllCaps) score -= 0.25
    if (features.hasNumbers) score -= 0.5
    if (features.hasInvalidChars) score -= 0.4
    if (features.length < CONFIG.minNameLength) score -= 0.5
    if (features.length > 25) score -= 0.15

    return score
  }

  static _estimateSyllables(word) {
    if (!word) return 0
    word = word.toLowerCase().replace(/[^a-zàáâäãåæçèéêëìíîïñòóôöõøùúûüýÿ]/g, '')
    const vowelGroups = word.match(/[aeiouyàáâäãåæèéêëìíîïòóôöõøùúûüýÿ]+/g) || []
    let count = vowelGroups.length
    if (word.endsWith('e') && count > 1) count--
    if (/(?:le|les|ed)$/.test(word) && count > 1) count--
    return Math.max(1, count)
  }

  static _getConsonantVowelRatio(word) {
    if (!word) return 0
    const clean = word.toLowerCase().replace(/[^a-zàáâäãåæçèéêëìíîïñòóôöõøùúûüýÿ]/g, '')
    const vowels = (clean.match(/[aeiouyàáâäãåæèéêëìíîïòóôöõøùúûüýÿ]/g) || []).length
    const consonants = clean.length - vowels
    return vowels === 0 ? consonants : consonants / vowels
  }
}

// ─── Context Analyzer ───────────────────────────────────────────────────────

class ContextAnalyzer {
  constructor(text) {
    this.text = text
    this.doc = nlp(text)
    this.sentences = this.doc.sentences().json()
    this.wordFrequency = this._buildWordFrequency()
    this.capitalizedWords = this._findCapitalizedWords()
    this.dialogueRegions = this._findDialogueRegions()
  }

  _buildWordFrequency() {
    const freq = new Map()
    const words = this.text.match(/\b[A-Za-zàáâäãåæçèéêëìíîïñòóôöõøùúûüýÿ]+\b/g) || []
    for (const word of words) {
      const lower = word.toLowerCase()
      freq.set(lower, (freq.get(lower) || 0) + 1)
    }
    return freq
  }

  _findCapitalizedWords() {
    const caps = new Map()
    const regex =
      /\b([A-ZÀÁÂÄÃÅÆÇÈÉÊËÌÍÎÏÑÒÓÔÖÕØÙÚÛÜÝŸ][a-zàáâäãåæçèéêëìíîïñòóôöõøùúûüýÿ'''`\-]*[a-zàáâäãåæçèéêëìíîïñòóôöõøùúûüýÿ]?)\b/g

    let match
    while ((match = regex.exec(this.text)) !== null) {
      const word = match[1]
      const pos = match.index
      const before = this.text.slice(Math.max(0, pos - 5), pos)
      const isSentenceStart = /^$|[.!?]["'""'']?\s*$/.test(before.trim())

      if (!caps.has(word)) {
        caps.set(word, {
          count: 0,
          nonStartCount: 0,
          positions: [],
          contexts: []
        })
      }

      const data = caps.get(word)
      data.count++
      if (!isSentenceStart) data.nonStartCount++
      data.positions.push(pos)
      data.contexts.push(this._extractContext(pos, word.length))
    }

    return caps
  }

  _findDialogueRegions() {
    const regions = []
    const regex = /["'""][^""'"]+["'""]|[«»][^«»]+[«»]/g
    let match
    while ((match = regex.exec(this.text)) !== null) {
      regions.push({ start: match.index, end: match.index + match[0].length })
    }
    return regions
  }

  _extractContext(position, wordLength) {
    const windowSize = 50
    const start = Math.max(0, position - windowSize)
    const end = Math.min(this.text.length, position + wordLength + windowSize)
    return this.text.slice(start, end)
  }

  isInDialogue(position) {
    return this.dialogueRegions.some((r) => position >= r.start && position <= r.end)
  }

  getContextScore(name, position) {
    let score = 0
    const context = this._extractContext(position, name.length)
    const words = context.split(/\s+/).map((w) => w.replace(/[^\w'''`-]/g, ''))

    const hasIndicatorVerb = words.some((w) => patternRegistry.matches('indicatorVerb', w))
    if (hasIndicatorVerb) score += 0.2

    if (new RegExp(`${this._escapeRegex(name)}['']s\\b`, 'i').test(context)) {
      score += 0.15
    }

    if (this.isInDialogue(position)) {
      score += 0.1
    }

    const beforeName = context.slice(0, Math.max(0, context.indexOf(name)))
    const wordsBeforeName = beforeName.trim().split(/\s+/)
    const lastWordBefore = wordsBeforeName[wordsBeforeName.length - 1]?.replace(/[^\w]/g, '')
    if (lastWordBefore && isTitle(lastWordBefore)) {
      score += 0.25
    }

    if (
      /[,!]\s*$/.test(beforeName) ||
      /^[,.]/.test(context.slice(context.indexOf(name) + name.length))
    ) {
      score += 0.1
    }

    return Math.min(0.5, score)
  }

  getFrequencyBoost(name) {
    const capData = this.capitalizedWords.get(name)
    if (!capData) return 0

    if (capData.nonStartCount >= CONFIG.frequencyBoostThreshold) {
      return CONFIG.frequencyBoostAmount
    }

    if (capData.count >= CONFIG.frequencyBoostThreshold * 2) {
      return CONFIG.frequencyBoostAmount * 0.6
    }

    return 0
  }

  isConsistentlyCapitalized(word) {
    const capData = this.capitalizedWords.get(word)
    if (!capData) return false
    const lowerFreq = this.wordFrequency.get(word.toLowerCase()) || 0
    return capData.nonStartCount > 0 && capData.nonStartCount > lowerFreq * 0.3
  }

  _escapeRegex(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  }
}

// ─── String Utilities ───────────────────────────────────────────────────────

function normalizeName(raw) {
  if (!raw) return ''
  return String(raw)
    .replace(/[""]/g, '"')
    .replace(/['']/g, "'")
    .replace(/^[\s("'""''—–\-]+/, '')
    .replace(/[\s)"""''.,!?;:—–\-]+$/, '')
    .replace(/['']s$/i, '')
    .trim()
}

function editDistance(a, b) {
  if (!a || !b) return Math.max(a?.length || 0, b?.length || 0)

  const la = a.length
  const lb = b.length

  const row = Array(la + 1)
  for (let i = 0; i <= la; i++) row[i] = i

  for (let j = 1; j <= lb; j++) {
    let prev = row[0]
    row[0] = j
    for (let i = 1; i <= la; i++) {
      const cost = a[i - 1].toLowerCase() === b[j - 1].toLowerCase() ? 0 : 1
      const temp = row[i]
      row[i] = Math.min(row[i - 1] + 1, row[i] + 1, prev + cost)
      prev = temp
    }
  }

  return row[la]
}

function stringSimilarity(a, b) {
  if (!a || !b) return 0
  if (a.toLowerCase() === b.toLowerCase()) return 1
  const maxLen = Math.max(a.length, b.length)
  if (maxLen === 0) return 1
  return 1 - editDistance(a, b) / maxLen
}

function isCapitalized(word) {
  return /^[A-ZÀÁÂÄÃÅÆÇÈÉÊËÌÍÎÏÑÒÓÔÖÕØÙÚÛÜÝŸ]/.test(word)
}

function isConnector(word) {
  if (!word) return false
  return patternRegistry.matches('connector', word)
}

function isContraction(word) {
  if (!word) return false
  return patternRegistry.matches('contraction', word)
}

function isFalsePositive(word) {
  if (!word) return true
  const lower = word.toLowerCase()
  return patternRegistry.matches('falsePositive', lower) || isTitle(lower)
}

function getFirstName(fullName) {
  const parts = fullName.split(/\s+/)
  for (const part of parts) {
    if (!isTitle(part) && isCapitalized(part) && !isConnector(part)) {
      return part
    }
  }
  return parts[0]
}

function getLastName(fullName) {
  const parts = fullName.split(/\s+/)
  if (parts.length < 2) return null
  for (let i = parts.length - 1; i >= 0; i--) {
    if (!isConnector(parts[i]) && isCapitalized(parts[i]) && !isTitle(parts[i])) {
      return parts[i]
    }
  }
  return null
}

function couldBeNicknameOf(short, long) {
  if (!short || !long) return false
  if (short.length < CONFIG.nicknameMinLength) return false

  const shortLower = short.toLowerCase()
  const longLower = long.toLowerCase()

  if (longLower.startsWith(shortLower) && short.length >= 3) return true

  let commonPrefix = 0
  for (let i = 0; i < Math.min(shortLower.length, longLower.length); i++) {
    if (shortLower[i] === longLower[i]) commonPrefix++
    else break
  }
  if (commonPrefix >= 3 && commonPrefix >= shortLower.length * 0.7) return true

  return false
}

// ─── Extracted Name Class ───────────────────────────────────────────────────

class ExtractedName {
  constructor(fullName, options = {}) {
    this.fullName = normalizeName(fullName)
    this.title = options.title || null
    this.firstName = options.firstName || this._extractFirstName()
    this.lastName = options.lastName || null
    this.epithet = options.epithet || null
    this.type = options.type || 'unknown'
    this.confidence = options.confidence || 0.5
    this.position = options.position ?? null
    this.context = options.context || null
    this.mentionCount = options.mentionCount ?? 1

    const analysis = NamePatternAnalyzer.analyze(this.fullName)
    this.patternScore = options.patternScore ?? analysis.score
    this.features = analysis.features
  }

  _extractFirstName() {
    return getFirstName(this.fullName)
  }

  get canonicalName() {
    const parts = []
    if (this.title) parts.push(this.title)
    parts.push(this.fullName)
    if (this.epithet && !this.fullName.includes(this.epithet)) {
      parts.push(this.epithet)
    }
    return parts.join(' ')
  }

  get normalizedKey() {
    return (this.firstName || this.fullName).toLowerCase().replace(/['''`\-]/g, '')
  }

  matches(other, threshold = CONFIG.similarityThreshold) {
    if (!other) return false
    const otherName = other instanceof ExtractedName ? other.fullName : String(other)
    const otherLower = otherName.toLowerCase()
    const thisLower = this.fullName.toLowerCase()

    if (thisLower === otherLower) return true

    const thisFirst = this.firstName?.toLowerCase()
    const otherFirst = getFirstName(otherName).toLowerCase()
    if (thisFirst && otherFirst && thisFirst === otherFirst && thisFirst.length > 2) {
      return true
    }

    if (stringSimilarity(thisLower, otherLower) >= threshold) return true

    if (thisLower.includes(otherLower) || otherLower.includes(thisLower)) {
      const lenRatio =
        Math.min(thisLower.length, otherLower.length) /
        Math.max(thisLower.length, otherLower.length)
      if (lenRatio > 0.5) return true
    }

    return false
  }

  computeFinalConfidence(contextScore = 0, frequencyBoost = 0) {
    const w = CONFIG.weights
    const base = this.confidence

    const finalScore =
      base * (1 - w.contextScore - w.frequencyScore) +
      contextScore * w.contextScore +
      frequencyBoost * w.frequencyScore +
      this.patternScore * w.patternScore

    this.confidence = Math.min(1, Math.max(0, finalScore))
    return this.confidence
  }
}

// ─── Lazy Analyzer Cache ────────────────────────────────────────────────────

let _cachedAnalyzer = null
let _cachedText = null

function getOrCreateAnalyzer(text) {
  if (_cachedText === text && _cachedAnalyzer) {
    return _cachedAnalyzer
  }
  _cachedAnalyzer = new ContextAnalyzer(text)
  _cachedText = text
  return _cachedAnalyzer
}

// ─── Extraction Functions ───────────────────────────────────────────────────

function extractTitledNames(text, analyzer = null) {
  const results = []
  analyzer = analyzer || getOrCreateAnalyzer(text)

  const regex =
    /\b([A-ZÀÁÂÄÃÅÆÇÈÉÊËÌÍÎÏÑÒÓÔÖÕØÙÚÛÜÝŸ][a-zàáâäãåæçèéêëìíîïñòóôöõøùúûüýÿ]+)(?:\s+([A-ZÀÁÂÄÃÅÆÇÈÉÊËÌÍÎÏÑÒÓÔÖÕØÙÚÛÜÝŸ][a-zàáâäãåæçèéêëìíîïñòóôöõøùúûüýÿ'''`\-]*)){1,4}/g

  let match
  while ((match = regex.exec(text)) !== null) {
    const fullMatch = match[0]
    const words = fullMatch.split(/\s+/)

    if (!isTitle(words[0])) continue

    const title = words[0]
    const nameParts = words
      .slice(1)
      .filter((w) => !isFalsePositive(w) && !isConnector(w.toLowerCase()))

    if (nameParts.length === 0) continue

    const nameStr = nameParts.join(' ')
    const analysis = NamePatternAnalyzer.analyze(nameParts[0])

    if (!analysis.isValid) continue

    const contextScore = analyzer.getContextScore(nameStr, match.index)
    const freqBoost = analyzer.getFrequencyBoost(nameParts[0])

    const extracted = new ExtractedName(nameStr, {
      title,
      firstName: nameParts[0],
      lastName: nameParts.length > 1 ? nameParts[nameParts.length - 1] : null,
      type: 'titled',
      confidence: 0.85,
      position: match.index,
      patternScore: analysis.score
    })

    extracted.computeFinalConfidence(contextScore, freqBoost)
    results.push(extracted)
  }

  return results
}

function extractMultiWordNames(text, analyzer = null) {
  const results = []
  analyzer = analyzer || getOrCreateAnalyzer(text)

  const twoWordRegex =
    /\b([A-ZÀÁÂÄÃÅÆÇÈÉÊËÌÍÎÏÑÒÓÔÖÕØÙÚÛÜÝŸ][a-zàáâäãåæçèéêëìíîïñòóôöõøùúûüýÿ'''`\-]+)\s+([A-ZÀÁÂÄÃÅÆÇÈÉÊËÌÍÎÏÑÒÓÔÖÕØÙÚÛÜÝŸ][a-zàáâäãåæçèéêëìíîïñòóôöõøùúûüýÿ'''`\-]+)\b/g

  let match
  while ((match = twoWordRegex.exec(text)) !== null) {
    const [, first, second] = match

    // Priority 2: reject punctuation-contaminated tokens
    if (/[?!",;:()\[\]]/.test(first) || /[?!",;:()\[\]]/.test(second)) continue

    if (isTitle(first)) continue
    if (isFalsePositive(first)) continue
    if (isFalsePositive(second)) continue
    if (isConnector(first)) continue

    if (
      /^(?:just|as|like|than|but|and|or|so|if|when|while|after|before|until|since|because|although|though|where|how|also|even|too|very|quite|rather|still|yet)$/i.test(
        first
      )
    ) {
      continue
    }

    const analysis1 = NamePatternAnalyzer.analyze(first)
    const analysis2 = NamePatternAnalyzer.analyze(second)

    if (!analysis1.isValid && !analysis2.isValid) continue

    const avgScore = (analysis1.score + analysis2.score) / 2
    const fullName = `${first} ${second}`

    const contextScore = analyzer.getContextScore(fullName, match.index)
    const freqBoost = Math.max(
      analyzer.getFrequencyBoost(first),
      analyzer.getFrequencyBoost(second)
    )

    const extracted = new ExtractedName(fullName, {
      firstName: first,
      lastName: second,
      type: 'multi-word',
      confidence: 0.75,
      position: match.index,
      patternScore: avgScore
    })

    extracted.computeFinalConfidence(contextScore, freqBoost)
    results.push(extracted)
  }

  const connectorRegex =
    /\b([A-ZÀÁÂÄÃÅÆÇÈÉÊËÌÍÎÏÑÒÓÔÖÕØÙÚÛÜÝŸ][a-zàáâäãåæçèéêëìíîïñòóôöõøùúûüýÿ]+)(?:\s+(?:of|von|van|de|son\s+of|daughter\s+of|the)\s+)+(?:the\s+)?([A-ZÀÁÂÄÃÅÆÇÈÉÊËÌÍÎÏÑÒÓÔÖÕØÙÚÛÜÝŸ][a-zàáâäãåæçèéêëìíîïñòóôöõøùúûüýÿ]+)\b/gi

  while ((match = connectorRegex.exec(text)) !== null) {
    const fullMatch = match[0]
    const firstName = match[1]

    if (isFalsePositive(firstName)) continue

    const analysis = NamePatternAnalyzer.analyze(firstName)
    if (!analysis.isValid) continue

    const contextScore = analyzer.getContextScore(fullMatch, match.index)
    const freqBoost = analyzer.getFrequencyBoost(firstName)

    const extracted = new ExtractedName(fullMatch, {
      firstName,
      type: 'connector-name',
      confidence: 0.8,
      position: match.index,
      patternScore: analysis.score
    })

    extracted.computeFinalConfidence(contextScore, freqBoost)
    results.push(extracted)
  }

  return results
}

function extractFantasyStyledNames(text, analyzer = null) {
  const results = []
  analyzer = analyzer || getOrCreateAnalyzer(text)

  const patterns = [
    {
      regex:
        /\b([A-ZÀÁÂÄÃÅÆÇÈÉÊËÌÍÎÏÑÒÓÔÖÕØÙÚÛÜÝŸ]['''`][A-ZÀÁÂÄÃÅÆÇÈÉÊËÌÍÎÏÑÒÓÔÖÕØÙÚÛÜÝŸ][a-zàáâäãåæçèéêëìíîïñòóôöõøùúûüýÿ]+)\b/g,
      type: 'apostrophe-prefix'
    },
    {
      regex:
        /\b([A-ZÀÁÂÄÃÅÆÇÈÉÊËÌÍÎÏÑÒÓÔÖÕØÙÚÛÜÝŸ][a-zàáâäãåæçèéêëìíîïñòóôöõøùúûüýÿ]+['''`][a-zA-ZàáâäãåæçèéêëìíîïñòóôöõøùúûüýÿÀÁÂÄÃÅÆÇÈÉÊËÌÍÎÏÑÒÓÔÖÕØÙÚÛÜÝŸ]+)\b/g,
      type: 'apostrophe-internal'
    },
    {
      regex:
        /\b([A-ZÀÁÂÄÃÅÆÇÈÉÊËÌÍÎÏÑÒÓÔÖÕØÙÚÛÜÝŸ][a-zàáâäãåæçèéêëìíîïñòóôöõøùúûüýÿ]+-[A-ZÀÁÂÄÃÅÆÇÈÉÊËÌÍÎÏÑÒÓÔÖÕØÙÚÛÜÝŸ][a-zàáâäãåæçèéêëìíîïñòóôöõøùúûüýÿ]+)\b/g,
      type: 'hyphenated'
    },
    {
      regex:
        /\b((?:Mac|Mc)[A-ZÀÁÂÄÃÅÆÇÈÉÊËÌÍÎÏÑÒÓÔÖÕØÙÚÛÜÝŸ][a-zàáâäãåæçèéêëìíîïñòóôöõøùúûüýÿ]+)\b/g,
      type: 'celtic'
    },
    {
      regex:
        /\b([A-ZÀÁÂÄÃÅÆÇÈÉÊËÌÍÎÏÑÒÓÔÖÕØÙÚÛÜÝŸ][a-zàáâäãåæçèéêëìíîïñòóôöõøùúûüýÿ]+)\s+([A-ZÀÁÂÄÃÅÆÇÈÉÊËÌÍÎÏÑÒÓÔÖÕØÙÚÛÜÝŸ][a-zàáâäãåæçèéêëìíîïñòóôöõøùúûüýÿ]*['''`][A-ZÀÁÂÄÃÅÆÇÈÉÊËÌÍÎÏÑÒÓÔÖÕØÙÚÛÜÝŸ][a-zàáâäãåæçèéêëìíîïñòóôöõøùúûüýÿ]+)\b/g,
      type: 'fantasy-full'
    }
  ]

  for (const { regex, type } of patterns) {
    let match
    regex.lastIndex = 0

    while ((match = regex.exec(text)) !== null) {
      const fullMatch = match[0]
      const mainPart = match[1]

      if (isContraction(fullMatch)) continue
      if (isContraction(mainPart)) continue

      const baseWord = mainPart.split(/['''`]/)[0]
      if (baseWord && isFalsePositive(baseWord)) continue

      if (isFalsePositive(mainPart)) continue

      const analysis = NamePatternAnalyzer.analyze(fullMatch)
      const contextScore = analyzer.getContextScore(fullMatch, match.index)
      const freqBoost = analyzer.getFrequencyBoost(mainPart)

      const extracted = new ExtractedName(fullMatch, {
        firstName: mainPart,
        type: `fantasy-${type}`,
        confidence: 0.85,
        position: match.index,
        patternScore: analysis.score
      })

      extracted.computeFinalConfidence(contextScore, freqBoost)
      results.push(extracted)
    }
  }

  return results
}

function extractEpithetNames(text, analyzer = null) {
  const results = []
  analyzer = analyzer || getOrCreateAnalyzer(text)

  const epithetRegex =
    /\b([A-ZÀÁÂÄÃÅÆÇÈÉÊËÌÍÎÏÑÒÓÔÖÕØÙÚÛÜÝŸ][a-zàáâäãåæçèéêëìíîïñòóôöõøùúûüýÿ]+)\s+(the\s+[A-ZÀÁÂÄÃÅÆÇÈÉÊËÌÍÎÏÑÒÓÔÖÕØÙÚÛÜÝŸ][a-zàáâäãåæçèéêëìíîïñòóôöõøùúûüýÿ]+(?:\s+(?:of|from)\s+(?:the\s+)?[A-ZÀÁÂÄÃÅÆÇÈÉÊËÌÍÎÏÑÒÓÔÖÕØÙÚÛÜÝŸ][a-zàáâäãåæçèéêëìíîïñòóôöõøùúûüýÿ]+)?)\b/g

  let match
  while ((match = epithetRegex.exec(text)) !== null) {
    const name = match[1]
    const epithet = match[2]

    if (isFalsePositive(name)) continue

    const analysis = NamePatternAnalyzer.analyze(name)
    if (!analysis.isValid) continue

    const contextScore = analyzer.getContextScore(name, match.index)
    const freqBoost = analyzer.getFrequencyBoost(name)

    const extracted = new ExtractedName(name, {
      firstName: name,
      epithet,
      type: 'epithet',
      confidence: 0.85,
      position: match.index,
      patternScore: analysis.score
    })

    extracted.computeFinalConfidence(contextScore, freqBoost)
    results.push(extracted)
  }

  const nicknamedRegex =
    /\b([A-ZÀÁÂÄÃÅÆÇÈÉÊËÌÍÎÏÑÒÓÔÖÕØÙÚÛÜÝŸ][a-zàáâäãåæçèéêëìíîïñòóôöõøùúûüýÿ]+)(?:[,\s]+(?:called|known\s+as|nicknamed|dubbed)\s+(?:the\s+)?([A-ZÀÁÂÄÃÅÆÇÈÉÊËÌÍÎÏÑÒÓÔÖÕØÙÚÛÜÝŸ][a-zàáâäãåæçèéêëìíîïñòóôöõøùúûüýÿ]+))/gi

  while ((match = nicknamedRegex.exec(text)) !== null) {
    const name = match[1]
    const nickname = match[2]

    if (isFalsePositive(name)) continue

    const analysis = NamePatternAnalyzer.analyze(name)
    if (!analysis.isValid) continue

    const extracted = new ExtractedName(name, {
      firstName: name,
      epithet: nickname,
      type: 'nicknamed',
      confidence: 0.9,
      position: match.index,
      patternScore: analysis.score
    })

    results.push(extracted)
  }

  return results
}

function extractContextualNames(text, analyzer = null) {
  const results = []
  analyzer = analyzer || getOrCreateAnalyzer(text)

  // NLP-detected persons
  const doc = nlp(text)
  const persons = doc.people().out('array')

  for (const person of persons) {
    const norm = normalizeName(person)
    if (norm.length < CONFIG.minNameLength) continue

    const firstName = norm.split(/\s+/)[0]
    if (isFalsePositive(firstName)) continue

    // Filter NLP results that contain punctuation artifacts
    if (/[?!"',;:]/.test(norm)) continue

    const analysis = NamePatternAnalyzer.analyze(firstName)
    if (!analysis.isValid) continue

    const pos = text.indexOf(person)
    const contextScore = pos >= 0 ? analyzer.getContextScore(norm, pos) : 0
    const freqBoost = analyzer.getFrequencyBoost(firstName)

    const extracted = new ExtractedName(norm, {
      type: 'nlp-detected',
      confidence: 0.7,
      position: pos >= 0 ? pos : null,
      patternScore: analysis.score
    })

    extracted.computeFinalConfidence(contextScore, freqBoost)
    results.push(extracted)
  }

  // Priority 2: Speech attribution using compromise POS fallback
  // Pattern 1: "quote" Name verb
  const postQuoteRegex =
    /["'""][^""'"]{1,200}["'""]\s*,?\s*([A-ZÀÁÂÄÃÅÆÇÈÉÊËÌÍÎÏÑÒÓÔÖÕØÙÚÛÜÝŸ][a-zàáâäãåæçèéêëìíîïñòóôöõøùúûüýÿ'''`\-]+)/g
  let m
  while ((m = postQuoteRegex.exec(text)) !== null) {
    const name = m[1]
    if (isFalsePositive(name) || isTitle(name)) continue

    const afterName = text.slice(m.index + m[0].length, m.index + m[0].length + 25)
    const firstWord = afterName.trim().split(/\s+/)[0]?.replace(/[^\w]/g, '')
    if (!firstWord) continue

    const isVerb =
      nlp(firstWord).verbs().length > 0 || patternRegistry.matches('indicatorVerb', firstWord)
    if (!isVerb) continue

    const analysis = NamePatternAnalyzer.analyze(name)
    if (!analysis.isValid) continue

    const extracted = new ExtractedName(name, {
      type: 'dialogue-attribution',
      confidence: 0.88,
      position: m.index,
      patternScore: analysis.score
    })

    results.push(extracted)
  }

  // Pattern 2: Name verb "quote"
  const preQuoteRegex =
    /\b([A-ZÀÁÂÄÃÅÆÇÈÉÊËÌÍÎÏÑÒÓÔÖÕØÙÚÛÜÝŸ][a-zàáâäãåæçèéêëìíîïñòóôöõøùúûüýÿ'''`\-]+)\s+(\w+)\s*,?\s*["'""][^""'"]{1,200}["'""]/g
  while ((m = preQuoteRegex.exec(text)) !== null) {
    const name = m[1]
    const verb = m[2]
    if (isFalsePositive(name) || isTitle(name)) continue

    const isVerb = nlp(verb).verbs().length > 0 || patternRegistry.matches('indicatorVerb', verb)
    if (!isVerb) continue

    const analysis = NamePatternAnalyzer.analyze(name)
    if (!analysis.isValid) continue

    const extracted = new ExtractedName(name, {
      type: 'dialogue-attribution',
      confidence: 0.88,
      position: m.index,
      patternScore: analysis.score
    })

    results.push(extracted)
  }

  // Verb-context extraction: Name + indicator verb (with compromise POS fallback)
  for (const [word, data] of analyzer.capitalizedWords) {
    if (isFalsePositive(word)) continue
    if (isTitle(word)) continue

    const analysis = NamePatternAnalyzer.analyze(word)
    if (!analysis.isValid) continue

    let hasVerbContext = false
    for (const pos of data.positions) {
      const afterText = text.slice(pos + word.length, pos + word.length + 30)
      const nextWord = afterText.trim().split(/\s+/)[0]?.replace(/[^\w]/g, '')

      if (nextWord && patternRegistry.matches('indicatorVerb', nextWord)) {
        hasVerbContext = true
        break
      }
      // Fallback: ask compromise if the word is a verb
      if (nextWord && nlp(nextWord).verbs().length > 0) {
        hasVerbContext = true
        break
      }
    }

    if (hasVerbContext) {
      const contextScore = 0.2
      const freqBoost = analyzer.getFrequencyBoost(word)

      const extracted = new ExtractedName(word, {
        type: 'verb-context',
        confidence: 0.75,
        position: data.positions[0],
        patternScore: analysis.score
      })

      extracted.computeFinalConfidence(contextScore, freqBoost)
      results.push(extracted)
    }
  }

  // Possessive patterns
  const possessiveRegex =
    /\b([A-ZÀÁÂÄÃÅÆÇÈÉÊËÌÍÎÏÑÒÓÔÖÕØÙÚÛÜÝŸ][a-zàáâäãåæçèéêëìíîïñòóôöõøùúûüýÿ'''`\-]+)['''`]s\s+(?!said|asked)/g

  let match
  while ((match = possessiveRegex.exec(text)) !== null) {
    const name = match[1]

    if (isFalsePositive(name)) continue
    if (isTitle(name)) continue

    const analysis = NamePatternAnalyzer.analyze(name)
    if (!analysis.isValid) continue

    const freqBoost = analyzer.getFrequencyBoost(name)

    const extracted = new ExtractedName(name, {
      type: 'possessive',
      confidence: 0.72,
      position: match.index,
      patternScore: analysis.score
    })

    extracted.computeFinalConfidence(0.1, freqBoost)
    results.push(extracted)
  }

  return results
}

function extractStandaloneNames(text, analyzer = null) {
  const results = []
  analyzer = analyzer || getOrCreateAnalyzer(text)

  for (const [word, data] of analyzer.capitalizedWords) {
    if (isFalsePositive(word)) continue
    if (isTitle(word)) continue
    if (isConnector(word)) continue

    // Priority 1: words only ever at sentence start are not character names
    if (data.nonStartCount === 0 && data.count <= 2) continue

    const analysis = NamePatternAnalyzer.analyze(word)
    if (!analysis.isValid || analysis.score < 0.4) continue

    const isConsistent = analyzer.isConsistentlyCapitalized(word)
    const freqBoost = analyzer.getFrequencyBoost(word)
    const nonStartRatio = data.count > 0 ? data.nonStartCount / data.count : 0

    let confidence = 0.35 + analysis.score * 0.25

    if (nonStartRatio > 0.3) confidence += 0.15
    else if (nonStartRatio > 0) confidence += 0.08

    if (isConsistent) confidence += 0.1
    confidence += freqBoost

    if (confidence < CONFIG.minConfidence) continue

    let avgContextScore = 0
    for (const pos of data.positions.slice(0, 5)) {
      avgContextScore += analyzer.getContextScore(word, pos)
    }
    avgContextScore /= Math.min(data.positions.length, 5)

    const extracted = new ExtractedName(word, {
      type: 'standalone',
      confidence: Math.min(0.8, confidence),
      position: data.positions[0],
      patternScore: analysis.score
    })

    extracted.computeFinalConfidence(avgContextScore, freqBoost)

    if (extracted.confidence >= CONFIG.minConfidence) {
      results.push(extracted)
    }
  }

  return results
}

// ─── Name Resolution ────────────────────────────────────────────────────────

function mergeExtractedNames(names) {
  const merged = new Map()

  const sorted = [...names].sort((a, b) => {
    const confDiff = b.confidence - a.confidence
    if (Math.abs(confDiff) > 0.05) return confDiff
    return b.fullName.length - a.fullName.length
  })

  for (const name of sorted) {
    const key = name.normalizedKey

    if (!merged.has(key)) {
      merged.set(key, name)
    } else {
      const existing = merged.get(key)

      if (name.confidence > existing.confidence + 0.1) {
        name.mentionCount = (existing.mentionCount || 1) + (name.mentionCount || 1)
        merged.set(key, name)
      } else if (Math.abs(name.confidence - existing.confidence) <= 0.1) {
        existing.mentionCount = (existing.mentionCount || 1) + (name.mentionCount || 1)
        if (name.fullName.length > existing.fullName.length) {
          name.mentionCount = existing.mentionCount
          merged.set(key, name)
        }
        if (name.title && !existing.title) {
          existing.title = name.title
        }
        if (name.epithet && !existing.epithet) {
          existing.epithet = name.epithet
        }
      } else {
        existing.mentionCount = (existing.mentionCount || 1) + (name.mentionCount || 1)
      }
    }
  }

  return Array.from(merged.values())
}

function clusterRelatedNames(names) {
  const clusters = new Map()

  for (const name of names) {
    let bestClusterKey = null
    let bestSimilarity = 0

    for (const [key, cluster] of clusters) {
      let maxSim = 0

      const simFull = stringSimilarity(name.fullName, cluster.canonical.fullName)
      maxSim = Math.max(maxSim, simFull)

      if (name.firstName && cluster.canonical.firstName) {
        const simFirst = stringSimilarity(
          name.firstName.toLowerCase(),
          cluster.canonical.firstName.toLowerCase()
        )
        if (simFirst === 1 && name.firstName.length > 2) {
          maxSim = Math.max(maxSim, 0.95)
        } else {
          maxSim = Math.max(maxSim, simFirst)
        }
      }

      // Last name match: single word matches last name of canonical
      if (name.fullName.split(/\s+/).length === 1) {
        const canonLastName = getLastName(cluster.canonical.fullName)
        if (canonLastName) {
          const simLast = stringSimilarity(name.fullName.toLowerCase(), canonLastName.toLowerCase())
          if (simLast >= 0.9) {
            maxSim = Math.max(maxSim, 0.92)
          }
        }
      }

      if (cluster.canonical.fullName.split(/\s+/).length === 1) {
        const nameLastName = getLastName(name.fullName)
        if (nameLastName) {
          const simLast = stringSimilarity(
            cluster.canonical.fullName.toLowerCase(),
            nameLastName.toLowerCase()
          )
          if (simLast >= 0.9) {
            maxSim = Math.max(maxSim, 0.92)
          }
        }
      }

      // Nickname matching
      if (name.fullName.split(/\s+/).length === 1 && cluster.canonical.firstName) {
        if (couldBeNicknameOf(name.fullName, cluster.canonical.firstName)) {
          maxSim = Math.max(maxSim, 0.9)
        }
      }
      if (cluster.canonical.fullName.split(/\s+/).length === 1 && name.firstName) {
        if (couldBeNicknameOf(cluster.canonical.fullName, name.firstName)) {
          maxSim = Math.max(maxSim, 0.9)
        }
      }

      // Alias matching
      for (const alias of cluster.aliases) {
        const simAlias = stringSimilarity(name.fullName, alias.fullName)
        maxSim = Math.max(maxSim, simAlias)

        if (name.fullName.split(/\s+/).length === 1) {
          const aliasLast = getLastName(alias.fullName)
          if (
            aliasLast &&
            stringSimilarity(name.fullName.toLowerCase(), aliasLast.toLowerCase()) >= 0.9
          ) {
            maxSim = Math.max(maxSim, 0.92)
          }
        }
      }

      if (maxSim > CONFIG.similarityThreshold && maxSim > bestSimilarity) {
        bestClusterKey = key
        bestSimilarity = maxSim
      }
    }

    if (bestClusterKey) {
      const cluster = clusters.get(bestClusterKey)

      const shouldReplace =
        name.fullName.length > cluster.canonical.fullName.length ||
        (name.title && !cluster.canonical.title) ||
        name.confidence > cluster.canonical.confidence + 0.15

      if (shouldReplace) {
        cluster.aliases.add(cluster.canonical)
        cluster.canonical = name
        clusters.delete(bestClusterKey)
        clusters.set(name.fullName, cluster)
      } else {
        cluster.aliases.add(name)
      }

      // Priority 1: accumulate mentionCount properly
      cluster.canonical.mentionCount =
        (cluster.canonical.mentionCount ?? 1) + (name.mentionCount ?? 1)
    } else {
      clusters.set(name.fullName, {
        canonical: name,
        aliases: new Set()
      })
    }
  }

  return clusters
}

function resolveToExisting(extractedName, existingChars) {
  const nameLower = extractedName.fullName.toLowerCase()
  const firstLower = extractedName.firstName?.toLowerCase()

  const exact = existingChars.find((c) => c.full_name.toLowerCase() === nameLower)
  if (exact) return exact.full_name

  if (firstLower && firstLower.length > 2) {
    const firstMatch = existingChars.find((c) => {
      const existingFirst = getFirstName(c.full_name).toLowerCase()
      return existingFirst === firstLower
    })
    if (firstMatch) return firstMatch.full_name
  }

  // Last name match
  if (extractedName.fullName.split(/\s+/).length === 1) {
    const lastNameMatch = existingChars.find((c) => {
      const existingLast = getLastName(c.full_name)
      return existingLast && existingLast.toLowerCase() === nameLower && nameLower.length > 2
    })
    if (lastNameMatch) return lastNameMatch.full_name
  }

  // Nickname match
  if (
    extractedName.fullName.split(/\s+/).length === 1 &&
    nameLower.length >= CONFIG.nicknameMinLength
  ) {
    const nicknameMatch = existingChars.find((c) => {
      const existingFirst = getFirstName(c.full_name)
      return couldBeNicknameOf(extractedName.fullName, existingFirst)
    })
    if (nicknameMatch) return nicknameMatch.full_name
  }

  for (const char of existingChars) {
    if (stringSimilarity(nameLower, char.full_name.toLowerCase()) > 0.85) {
      return char.full_name
    }
  }

  const moreComplete = existingChars.find((c) => {
    const existingLower = c.full_name.toLowerCase()
    return nameLower.includes(existingLower) && extractedName.fullName.length > c.full_name.length
  })
  if (moreComplete) return extractedName.fullName

  return null
}

// ─── Main Pipeline ──────────────────────────────────────────────────────────

export function extractAllNames(text) {
  if (!text?.trim()) return []

  const analyzer = new ContextAnalyzer(text)

  const allNames = [
    ...extractTitledNames(text, analyzer),
    ...extractMultiWordNames(text, analyzer),
    ...extractFantasyStyledNames(text, analyzer),
    ...extractEpithetNames(text, analyzer),
    ...extractContextualNames(text, analyzer),
    ...extractStandaloneNames(text, analyzer)
  ]

  const filtered = allNames.filter((n) => n.confidence >= CONFIG.minConfidence)

  return mergeExtractedNames(filtered)
}

export function extractCharacters(text) {
  if (!text?.trim()) return []

  const analyzer = new ContextAnalyzer(text)
  const allNames = []

  for (const sentObj of analyzer.sentences) {
    const sentText = sentObj.text?.trim()
    if (!sentText) continue

    const names = extractAllNames(sentText)
    allNames.push(...names)
  }

  const clusters = clusterRelatedNames(allNames)

  return Array.from(clusters.values()).map((cluster) => ({
    name: cluster.canonical.fullName,
    title: cluster.canonical.title,
    epithet: cluster.canonical.epithet,
    type: cluster.canonical.type,
    confidence: cluster.canonical.confidence,
    patternScore: cluster.canonical.patternScore,
    features: cluster.canonical.features,
    aliases: Array.from(cluster.aliases).map((a) => a.fullName),
    // Priority 1: use accumulated mentionCount from clustering
    mentionCount: cluster.canonical.mentionCount ?? 1 + cluster.aliases.size
  }))
}

// ─── Database Integration ───────────────────────────────────────────────────

export async function processChapterMentions(text, docId, projectId) {
  if (!text?.trim()) {
    return { characters: [], mentionCount: 0 }
  }

  const existingChars = getProjectCharacters(projectId)
  const analyzer = new ContextAnalyzer(text)

  const mentionRows = []
  const seenCanonical = {}
  let mentionIndex = 0

  for (const sentObj of analyzer.sentences) {
    const sentText = sentObj.text?.trim()
    if (!sentText) continue

    const extractedNames = extractAllNames(sentText)
    if (!extractedNames.length) continue

    for (const nameObj of extractedNames) {
      let canonical = resolveToExisting(nameObj, existingChars) || nameObj.fullName

      let charId = seenCanonical[canonical]
      if (charId === undefined) {
        charId = upsertCharacter(projectId, canonical)
        seenCanonical[canonical] = charId

        if (!existingChars.find((c) => c.full_name === canonical)) {
          existingChars.push({ id: charId, full_name: canonical })
        }
      }

      mentionRows.push({
        character_id: charId,
        doc_id: docId,
        snippet: sentText,
        mention_index: mentionIndex++,
        extracted_name: nameObj.fullName,
        extraction_type: nameObj.type,
        confidence: nameObj.confidence,
        pattern_score: nameObj.patternScore
      })
    }
  }

  clearMentionsForDoc(docId)
  bulkInsertMentions(mentionRows)

  const characters = [...new Set(Object.keys(seenCanonical))]

  if (CONFIG.debug) {
    console.log(
      `[CharacterExtractor] docId="${docId}" → ${characters.length} chars, ${mentionRows.length} mentions`
    )
  }

  return { characters, mentionCount: mentionRows.length }
}

// ─── Exports ────────────────────────────────────────────────────────────────

export {
  extractTitledNames,
  extractMultiWordNames,
  extractFantasyStyledNames,
  extractEpithetNames,
  ExtractedName,
  normalizeName,
  isTitle,
  ALL_TITLES
}
