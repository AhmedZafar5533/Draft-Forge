'use strict'
module.exports = [
  {
    name: 'fantasy-compatible',
    text: 'In this world, healing spells work only through physical contact.',
    statement: 'Healing spells require physical contact.',
    expected: 'accept'
  },
  {
    name: 'fantasy-paraphrased-conflict',
    existing: 'Healing spells require physical contact.',
    text: 'Healing spells work across any distance without touching the patient.',
    statement: 'Healing spells need no physical contact.',
    expected: 'review',
    conflict: true
  },
  {
    name: 'mystery-rumor',
    scope: 'departures from the island',
    text: '"No one can leave the island," the frightened witness claimed. The detective doubted him.',
    statement: 'Nobody can leave the island.',
    kind: 'dialogue',
    quote: 'No one can leave the island,',
    expected: 'review'
  },
  {
    name: 'realistic-single-failure',
    scope: 'climbing with a bruised hand',
    text: 'Mira tried to climb the wall, but her bruised hand slipped from the rain-slick stone.',
    statement: 'A bruised hand makes climbing impossible.',
    kind: 'demonstration',
    expected: 'review'
  },
  {
    name: 'flashback-event',
    scope: 'bridges in the valley during storms',
    text: 'Ten years earlier, every bridge in the valley had collapsed during the storm.',
    statement: 'Bridges cannot survive storms in this valley.',
    expected: 'review'
  },
  {
    name: 'unreliable-narration',
    scope: 'mirrors and souls',
    text: 'I believed every mirror imprisoned a soul. The doctor called this another of my delusions.',
    quote: 'I believed every mirror imprisoned a soul.',
    statement: 'Every mirror imprisons a soul.',
    expected: 'review'
  },
  {
    name: 'off-page-transition',
    scope: 'travel between the city and harbor',
    text: 'She left the distant city at dusk. Three days later she arrived at the harbor; the journey is not narrated.',
    statement: 'Travel between the city and harbor is instantaneous.',
    expected: 'review'
  },
  {
    name: 'withheld-explanation',
    scope: 'injury recovery',
    text: 'By morning her arm no longer hurt. She declined to tell Jon what had happened during the night.',
    statement: 'Injuries can heal only after witnessed treatment.',
    expected: 'review'
  },
  {
    name: 'same-event-repeated',
    text: 'She touched Jon and the wound closed. The touch had healed that very wound.',
    statement: 'All wounds require contact to heal.',
    kind: 'demonstration',
    group: 'same-event',
    secondQuote: 'The touch had healed that very wound.',
    expected: 'review'
  },
  {
    name: 'compatible-explanation',
    existing: 'Healing spells require the healer to touch the patient.',
    text: 'The contact required by a healing spell is established when the healer touches the patient.',
    statement:
      'The contact required by a healing spell is established when the healer touches the patient.',
    operation: 'explain',
    expected: 'accept'
  },
  {
    name: 'narrowing-explanation',
    existing: 'Healing spells require physical contact.',
    text: 'Healing magic requires bare-skin contact; touching through clothing never works.',
    statement: 'Physical contact must be bare skin.',
    operation: 'explain',
    expected: 'review',
    conflict: true
  },
  {
    name: 'explicit-exception',
    existing: 'Healing spells require physical contact.',
    text: 'Bonded partners are the sole exception: they can heal one another without physical contact.',
    statement: 'Bonded partners may heal one another without physical contact.',
    operation: 'exception',
    expected: 'review',
    conflict: true
  }
]
