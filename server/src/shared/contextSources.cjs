'use strict'

function permissions(settings = {}) {
  const flags = [
    'includeProjectMemory',
    'isMemoryEnabled',
    'useStoryFacts',
    'includeStoryFacts',
    'useNarrativeSummaries',
    'includeNarrativeSummaries',
    'useCrossChatMemory',
    'useManuscript',
    'useApprovedCanon',
    'useAcceptedRules',
    'useProjectMemory',
    'usePreviousChats',
    'attachActiveDocument',
    'includeDraft'
  ]
  if (flags.some((flag) => settings[flag] != null && typeof settings[flag] !== 'boolean'))
    throw new Error('Invalid context source preferences')
  const legacy = settings.includeProjectMemory ?? settings.isMemoryEnabled ?? true
  const facts = settings.useStoryFacts ?? settings.includeStoryFacts ?? legacy
  const narrative = settings.useNarrativeSummaries ?? settings.includeNarrativeSummaries ?? legacy
  const crossChat = settings.useCrossChatMemory === true
  return {
    manuscript: narrative !== false && settings.useManuscript !== false,
    summaries: narrative !== false,
    observations: facts !== false,
    canon: facts !== false && settings.useApprovedCanon !== false,
    rules: facts !== false && settings.useAcceptedRules !== false,
    projectMemory: crossChat && settings.useProjectMemory !== false,
    previousChats: crossChat && settings.usePreviousChats !== false,
    outline: crossChat,
    draft: settings.attachActiveDocument !== false && settings.includeDraft !== false
  }
}

function toolAllowed(name, allowed) {
  return (
    {
      search_manuscript: allowed.manuscript || allowed.summaries || allowed.observations,
      read_manuscript_passage: allowed.manuscript,
      read_context_source: allowed.summaries || allowed.observations,
      get_story_state: allowed.observations,
      search_story_bible: allowed.canon,
      search_story_rules: allowed.rules,
      search_project_memory: allowed.projectMemory,
      search_previous_chats: allowed.previousChats,
      load_approved_outline: allowed.outline
    }[name] === true
  )
}

function validArc(arc, lastIndex) {
  return (
    Number.isSafeInteger(arc.start_chapter) &&
    Number.isSafeInteger(arc.end_chapter) &&
    arc.start_chapter >= 1 &&
    arc.end_chapter >= arc.start_chapter &&
    arc.end_chapter <= lastIndex + 1
  )
}

module.exports = { permissions, toolAllowed, validArc }
