import { flushPendingSaves } from '../utils/pendingSaves'
import { memoryPreferences, scopeSummaries, retrieveChapterPassages } from '../utils/storyContext'
import { create } from 'zustand'
import useStore from './store'
import { useProjectStore } from './projectStore'
import { aiRequest } from '../utils/aiRequest'
import {
  extractPlainText,
  getOrderedManuscriptFiles,
  textToProseMirrorDoc
} from '../utils/textUtils'

let generationController = null
let bibleFetchVersion = 0
const snapshotJobs = new Set()

const getAuthHeaders = (extraHeaders = {}) => {
  const token = useStore.getState().token
  const headers = {
    ...extraHeaders,
    'X-Client-Secret': import.meta.env.VITE_APP_SECRET || ''
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`
  }
  return headers
}

const handle401Response = async () => {
  if (window.api?.auth?.refreshSession) {
    const res = await window.api.auth.refreshSession()
    if (res && res.success && res.token) {
      useStore.getState().setToken(res.token)
      return true
    }
  }
  if (window.api?.auth?.logout) {
    window.api.auth.logout()
  }
  return false
}

let saveTimeout = null

function cleanTopicTitle(text) {
  if (!text || typeof text !== 'string') return 'New Conversation'
  let cleaned = text
    .trim()
    .replace(/^\[Attached File:[^\]]+\][\s\S]*?"""[\s\S]*?"""\s*/gi, '')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/<[^>]*>/g, '')
    .replace(/^#+\s*/gm, '')
    .replace(/[*_~`>]/g, '')
    .trim()

  const firstLine =
    cleaned
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)[0] || ''
  if (!firstLine) return 'New Conversation'

  let result = firstLine
    .replace(/^(hey|hi|hello|dear ai|dear muse|muse|so|okay|ok)\b[\s,!]*/i, '')
    .trim()
  const fillerRegex =
    /^(can you|could you|would you|please|kindly|i want to|i'd like to|i would like to|let's|help me|tell me about|give me|write a|write|create a|create|generate a|generate|draft a|draft|critique my|critique|check my|check|review my|review|analyze my|analyze|how to|how do i|what is a|what is|what are|what has been|what have been|which one of them|which one of|why is|why does|why did|where do you think|where is|where are|can we|can i)\s+/i

  let prev = ''
  while (result !== prev) {
    prev = result
    result = result.replace(fillerRegex, '').trim()
  }

  result = result.replace(/^[^a-zA-Z0-9]+/, '').replace(/[^a-zA-Z0-9]+$/, '')
  const stopWords = new Set([
    'a',
    'an',
    'the',
    'in',
    'on',
    'at',
    'of',
    'to',
    'for',
    'with',
    'by',
    'about',
    'and',
    'or',
    'is',
    'are',
    'was',
    'were',
    'my',
    'your',
    'his',
    'her',
    'their',
    'our',
    'this',
    'that',
    'as',
    'from',
    'it',
    'could',
    'be'
  ])

  let words = result.split(/\s+/).filter(Boolean)
  while (words.length > 1 && stopWords.has(words[0].toLowerCase())) {
    words.shift()
  }

  if (!words.length) {
    return 'New Conversation'
  }

  let titleWords = words.slice(0, 5)
  while (titleWords.length > 1 && stopWords.has(titleWords[titleWords.length - 1].toLowerCase())) {
    titleWords.pop()
  }

  let title = titleWords
    .map((w) => {
      const cleanWord = w.replace(/[^a-zA-Z0-9'-]/g, '')
      if (!cleanWord) return ''
      return cleanWord.charAt(0).toUpperCase() + cleanWord.slice(1)
    })
    .filter(Boolean)
    .join(' ')

  if (title.length > 45) {
    title = title.slice(0, 42).trim() + '...'
  }

  return title || 'New Conversation'
}

export const useAIStore = create((set, get) => ({
  // ── Chatbot State ───────────────────────────────────────────────────────────
  isChatOpen: false,
  activeChatId: 'new',
  chatSessions: {},
  draftChatInputs: {},
  isGenerating: false,
  activeStatus: null,
  error: null,
  contextCoverage: null,
  bibleProjectId: null,
  cancelGeneration: () => generationController?.abort(),
  resetProjectState: () => {
    generationController?.abort()
    bibleFetchVersion++
    set({
      pendingBibleDiff: null,
      pendingManuscriptDraft: null,
      storyBible: null,
      bibleProjectId: null,
      contradictionWarnings: [],
      contextCoverage: null
    })
  },

  // ── Memory System State ─────────────────────────────────────────────────────
  pendingBibleDiff: null, // { extractedIdea, diff } — drives BibleDiffModal
  pendingManuscriptDraft: null, // { action: 'create'|'rewrite', title, content, targetFileId, wordCount }
  contradictionWarnings: [], // [{ id, text, sessionId }]
  storyBible: null,
  storyBibleChangeLog: [],
  isBibleLoading: false,

  // ── Chatbot Actions ─────────────────────────────────────────────────────────
  toggleChat: () => {
    const store = useStore.getState()
    if (store.openTabs.includes('ai-chat')) {
      if (store.activeTabId === 'ai-chat') {
        store.closeTab('ai-chat')
        set({ isChatOpen: false })
      } else {
        store.setActiveTab('ai-chat')
        set({ isChatOpen: true })
      }
    } else {
      store.openTab('ai-chat')
      set({ isChatOpen: true })
    }
  },

  closeChat: () => {
    useStore.getState().closeTab('ai-chat')
    set({ isChatOpen: false })
  },

  setActiveChat: (sessionId) => set({ activeChatId: sessionId }),

  setDraftChatInput: (chatId, text) =>
    set((state) => ({
      draftChatInputs: { ...state.draftChatInputs, [chatId]: text }
    })),

  // ── Message helpers ─────────────────────────────────────────────────────────
  addChatMessage: (message, sessionId = null) => {
    const sid = sessionId || get().activeChatId
    const session = get().chatSessions[sid]
    if (!session) return

    const newMessages = [
      ...session.messages,
      { ...message, id: message.id || Date.now(), timestamp: Date.now() }
    ]

    let newTitle = session.title
    if (session.title === 'New Conversation' || session.title === 'New Chat') {
      if (message.role === 'user' && typeof message.content === 'string') {
        newTitle = cleanTopicTitle(message.content)
      } else if (message.type === 'consistency_check') {
        const chapterNames = message.chapters?.map((c) => c.name).join(', ') || ''
        const baseTitle = `Consistency: ${chapterNames}`
        newTitle = baseTitle.slice(0, 30) + (baseTitle.length > 30 ? '...' : '')
      }
    }

    const updatedSession = { ...session, messages: newMessages, title: newTitle }

    set((state) => ({
      chatSessions: { ...state.chatSessions, [sid]: updatedSession },
      draftChatInputs: { ...state.draftChatInputs, [sid]: '' }
    }))

    if (window.api?.chat) {
      window.api.chat.saveSession(updatedSession).then((ok) => {
        if (!ok) console.error('[aiStore] Failed to save chat session')
      })
    }
  },

  updateChatMessage: (
    messageId,
    content,
    sessionId = null,
    isStreaming = undefined,
    reasoning = undefined
  ) => {
    const sid = sessionId || get().activeChatId
    const session = get().chatSessions[sid]
    if (!session) return

    const newMessages = session.messages.map((msg) =>
      msg.id === messageId
        ? {
            ...msg,
            content,
            ...(isStreaming !== undefined ? { isStreaming } : {}),
            ...(reasoning !== undefined ? { reasoning } : {})
          }
        : msg
    )

    const updatedSession = { ...session, messages: newMessages }

    set((state) => ({ chatSessions: { ...state.chatSessions, [sid]: updatedSession } }))

    if (window.api?.chat) {
      if (saveTimeout) clearTimeout(saveTimeout)
      saveTimeout = setTimeout(() => {
        const latestSession = get().chatSessions[sid]
        if (latestSession) {
          window.api.chat
            .saveSession(latestSession)
            .catch((err) => console.error('[aiStore] Async save error:', err))
        }
      }, 500)
    }
  },

  updateChatMessageCustom: (messageId, updates, sessionId = null) => {
    const sid = sessionId || get().activeChatId
    const session = get().chatSessions[sid]
    if (!session) return

    const newMessages = session.messages.map((msg) =>
      msg.id === messageId ? { ...msg, ...updates } : msg
    )

    const updatedSession = { ...session, messages: newMessages }

    set((state) => ({ chatSessions: { ...state.chatSessions, [sid]: updatedSession } }))

    if (window.api?.chat) {
      if (saveTimeout) clearTimeout(saveTimeout)
      saveTimeout = setTimeout(() => {
        const latestSession = get().chatSessions[sid]
        if (latestSession) {
          window.api.chat
            .saveSession(latestSession)
            .catch((err) => console.error('[aiStore] Async save error:', err))
        }
      }, 500)
    }
  },

  flushChatSessions: async () => {
    if (saveTimeout) {
      clearTimeout(saveTimeout)
      saveTimeout = null
    }
    if (!window.api?.chat) return
    const versions = new Map()
    for (const id of Object.keys(get().chatSessions)) {
      const session = get().chatSessions[id]
      versions.set(id, JSON.stringify(session))
      if (!(await window.api.chat.saveSession(session)))
        throw new Error('Conversation could not be saved')
    }
    for (const [id, version] of versions) {
      const current = get().chatSessions[id]
      if (
        current &&
        JSON.stringify(current) !== version &&
        !(await window.api.chat.saveSession(current))
      )
        throw new Error('Conversation could not be saved')
    }
  },

  // ── Session management ──────────────────────────────────────────────────────
  createNewChat: () => set({ activeChatId: 'new' }),

  initNewChatSession: () => {
    const id = crypto.randomUUID()
    const currentProject = useProjectStore.getState().currentProject
    const projectPath = currentProject?.path || ''

    const newSession = {
      id,
      title: 'New Conversation',
      project_id: projectPath,
      project_uuid: currentProject?.manifest?.id || '',
      attachActiveDocument: true,
      messages: [],
      // ── New memory fields ──────────────────────────
      messageHistory: [],
      turnCount: 0,
      lastActiveAt: 0,
      // New sessions have no history — not a returning session
      isReturningSession: false,
      // Project Story Brain Memory toggle (default: true)
      isMemoryEnabled: true,
      useStoryFacts: true,
      useNarrativeSummaries: true
    }

    set((state) => ({
      activeChatId: id,
      chatSessions: { ...state.chatSessions, [id]: newSession }
    }))
    return id
  },

  deleteChatSession: (id) => {
    const newSessions = { ...get().chatSessions }
    delete newSessions[id]

    let newActive = get().activeChatId
    if (id === get().activeChatId) {
      const keys = Object.keys(newSessions)
      newActive = keys.length > 0 ? keys[0] : null
    }

    if (window.api?.chat) window.api.chat.deleteSession(id)

    const newDrafts = { ...get().draftChatInputs }
    delete newDrafts[id]

    set({ chatSessions: newSessions, activeChatId: newActive || 'new', draftChatInputs: newDrafts })
  },

  loadChatSessions: async () => {
    const currentProject = useProjectStore.getState().currentProject
    const projectPath = currentProject?.path || ''
    if (!projectPath) {
      set({ chatSessions: {}, activeChatId: 'new' })
      return
    }

    if (window.api?.chat) {
      const sessions = await window.api.chat.getSessions(projectPath)
      const hydrated = {}
      if (sessions && Object.keys(sessions).length > 0) {
        // Hydrate legacy sessions with memory fields if missing.
        // isReturningSession is now computed dynamically at send-time, but we
        // pre-compute it here so the UI can show an appropriate initial state.
        for (const [id, s] of Object.entries(sessions)) {
          const now = Date.now()
          const lastActiveAt = s.lastActiveAt || 0
          // 35-minute idle threshold — matches send-time check in sendMessage
          const idleExpired = lastActiveAt === 0 || now - lastActiveAt > 35 * 60 * 1000
          // Only sessions with existing turns can be "returning"
          const isReturningSession = (s.turnCount || 0) > 0 && idleExpired
          hydrated[id] = {
            messageHistory: [],
            turnCount: 0,
            lastActiveAt: 0,
            isMemoryEnabled: s.isMemoryEnabled !== false,
            ...s,
            ...memoryPreferences(s),
            isReturningSession
          }
        }
      }
      set({
        chatSessions: hydrated,
        activeChatId: Object.keys(hydrated).length > 0 ? Object.keys(hydrated)[0] : 'new'
      })
    }
  },

  // ── Memory Actions ──────────────────────────────────────────────────────────

  setContextPreference: (sessionId, key, enabled) => {
    if (!['useStoryFacts', 'useNarrativeSummaries'].includes(key) || typeof enabled !== 'boolean')
      return
    const session = get().chatSessions[sessionId]
    if (!session) return
    const updated = { ...session, ...memoryPreferences(session), [key]: enabled }
    set((state) => ({ chatSessions: { ...state.chatSessions, [sessionId]: updated } }))
    window.api?.chat?.saveSession(updated)
  },

  setPinnedContext: (sessionId, text) => {
    const session = get().chatSessions[sessionId]
    if (!session) return
    const updatedSession = { ...session, pinnedContext: text }
    set((state) => ({ chatSessions: { ...state.chatSessions, [sessionId]: updatedSession } }))
    window.api?.chat?.saveSession(updatedSession)
  },

  setAttachActiveDocument: (sessionId, enabled) => {
    const session = get().chatSessions[sessionId]
    if (!session) return
    const updated = { ...session, attachActiveDocument: enabled }
    set((state) => ({ chatSessions: { ...state.chatSessions, [sessionId]: updated } }))
    window.api?.chat?.saveSession(updated)
  },

  fetchStoryBible: async (projectId) => {
    if (!projectId) return
    const version = ++bibleFetchVersion
    set({ isBibleLoading: true })
    try {
      const response = await aiRequest(`/bible?project_id=${encodeURIComponent(projectId)}`, {
        token: useStore.getState().token,
        headers: getAuthHeaders()
      })
      if (response.ok) {
        let { bible, changeLog } = await response.json()
        if (
          bible?._revision === 0 &&
          window.api?.bible?.readBackup &&
          version === bibleFetchVersion
        ) {
          const backup = await window.api.bible.readBackup()
          if (backup && version === bibleFetchVersion) {
            const restored = await aiRequest('/bible', {
              token: useStore.getState().token,
              method: 'POST',
              body: JSON.stringify({
                project_id: projectId,
                expectedRevision: 0,
                bible: { ...backup, _revision: 0 }
              })
            })
            if (!restored.ok)
              throw new Error('Could not restore approved canon from the project backup')
            bible = (await restored.json()).bible
          }
        }
        if (version === bibleFetchVersion)
          set({
            storyBible: bible,
            bibleProjectId: projectId,
            storyBibleChangeLog: changeLog || []
          })
      } else if (response.status === 401) {
        await handle401Response()
      }
    } catch (err) {
      console.error('[aiStore] fetchStoryBible error:', err)
    } finally {
      if (version === bibleFetchVersion) set({ isBibleLoading: false })
    }
  },

  updateStoryBible: async (projectId, updatedBible) => {
    if (!projectId) return false
    const version = ++bibleFetchVersion
    set({ isBibleLoading: false })
    try {
      const response = await aiRequest(`/bible`, {
        token: useStore.getState().token,
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          project_id: projectId,
          bible: updatedBible,
          expectedRevision: updatedBible._revision ?? 0
        })
      })
      if (response.ok) {
        const { bible } = await response.json()
        if (version === bibleFetchVersion) set({ storyBible: bible, bibleProjectId: projectId })
        useStore.getState().addNotification('success', 'Story Bible saved successfully')
        return true
      } else {
        const error = await response.json()
        throw new Error(error.error || 'Story Bible could not be saved')
      }
    } catch (err) {
      console.error('[aiStore] updateStoryBible error:', err)
      useStore.getState().addNotification('error', err.message || 'Failed to save Story Bible')
    }
    return false
  },

  /**
   * Confirm a bible diff patch — POSTs to /api/bible/patch,
   * then appends a BibleUpdateSummary message to the chat.
   */
  confirmBiblePatch: async (sessionId) => {
    const { pendingBibleDiff, chatSessions, addChatMessage } = get()
    if (!pendingBibleDiff || pendingBibleDiff.sessionId !== sessionId) return

    const session = chatSessions[sessionId]
    if (!session) return
    const version = ++bibleFetchVersion
    set({ isBibleLoading: false })

    try {
      const response = await aiRequest(`/bible/patch`, {
        token: useStore.getState().token,
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          project_id: pendingBibleDiff.projectId,
          expectedRevision: pendingBibleDiff.bibleRevision,
          patch: pendingBibleDiff.diff,
          extractedIdea: pendingBibleDiff.extractedIdea
        })
      })

      if (response.status === 401) {
        await handle401Response()
        return
      }

      if (!response.ok) {
        const error = await response.json()
        throw new Error(error.error || 'Bible patch request failed')
      }

      const { updatedBible, changeLog, appliedPatch } = await response.json()

      console.log('[aiStore] Bible patch applied:', appliedPatch)

      if (version === bibleFetchVersion)
        set({
          storyBible: updatedBible,
          bibleProjectId: pendingBibleDiff.projectId,
          storyBibleChangeLog: changeLog || []
        })

      // Append a special system message to show the update summary in chat
      addChatMessage(
        {
          id: Date.now(),
          role: 'system',
          type: 'bible_update',
          content: '',
          patch: appliedPatch,
          extractedIdea: pendingBibleDiff.extractedIdea,
          timestamp: Date.now()
        },
        sessionId
      )
      set({ pendingBibleDiff: null })
      return true
    } catch (err) {
      useStore.getState().addNotification('error', err.message)
      return false
    }
  },

  dismissBibleDiff: () => set({ pendingBibleDiff: null }),

  openManuscriptDraftModal: (draft) => set({ pendingManuscriptDraft: draft }),
  dismissManuscriptDraftModal: () => set({ pendingManuscriptDraft: null }),

  dismissContradictionWarning: (id) =>
    set((state) => ({
      contradictionWarnings: state.contradictionWarnings.filter((w) => w.id !== id)
    })),

  // ── Core send ───────────────────────────────────────────────────────────────
  /**
   * Send a message to the AI assistant with full 3-tier context.
   */
  sendMessage: async (sessionId, userMessageContent, mode) => {
    if (get().isGenerating) throw new Error('An AI response is already running')
    const controller = new AbortController()
    generationController = controller
    let fullContent = ''
    let receivedDone = false
    const { addChatMessage, updateChatMessage, chatSessions } = get()
    const session = chatSessions[sessionId]

    set({ isGenerating: true, activeStatus: 'connecting', error: null })

    const assistantMsgId = Date.now() + 1
    addChatMessage(
      {
        id: assistantMsgId,
        role: 'assistant',
        content: '',
        isStreaming: true,
        timestamp: Date.now()
      },
      sessionId
    )

    try {
      const freshSession = get().chatSessions[sessionId] || session

      // ── Compute isReturningSession dynamically at send-time ──────────────────
      // This is more reliable than the stored flag, which could be stale if the
      // app has been open for a long time without the session being reloaded.
      const now = Date.now()
      const lastActiveAt = freshSession.lastActiveAt || 0
      const sessionTurnCount = freshSession.turnCount || 0
      // A session is "returning" only if it has prior turns AND the KV cache
      // window (35 min) has expired since the last message was sent.
      const isReturningSession =
        sessionTurnCount > 0 && (lastActiveAt === 0 || now - lastActiveAt > 35 * 60 * 1000)

      let snapshots = []
      let latestSnapshot = null

      if (window.api?.chat) {
        const allSnapshots = await window.api.chat.getSnapshots(sessionId)
        if (allSnapshots && allSnapshots.length > 0) {
          // Include snapshots on every turn; uncovered history remains verbatim.
          snapshots = allSnapshots
          latestSnapshot = allSnapshots[allSnapshots.length - 1].snapshot
        }
      }

      // ── Determine Active Manuscript Document Context ──────────────────────
      let activeDocument = null
      let contextChapterId = null
      try {
        const mainStore = useStore.getState()
        let activeDocId = mainStore.activeTabId
        if (!activeDocId || activeDocId === 'ai-chat') {
          activeDocId = mainStore.lastActiveDocumentId || mainStore.selectedItemId
        }

        contextChapterId = activeDocId
        if (
          freshSession.attachActiveDocument !== false &&
          activeDocId &&
          mainStore.items?.[activeDocId] &&
          mainStore.items[activeDocId].type === 'file' &&
          activeDocId !== 'ai-chat'
        ) {
          const docItem = mainStore.items[activeDocId]
          const rawContent = mainStore.documentContents?.[activeDocId] || docItem.content
          const plainText = extractPlainText(rawContent)

          if (plainText && plainText.trim()) {
            activeDocument = {
              id: activeDocId,
              name: docItem.name || 'Untitled Document',
              content: plainText.trim()
            }
          }
        }
      } catch (docErr) {
        console.warn('[aiStore] Failed to resolve active document context:', docErr)
      }

      const project = useProjectStore.getState().currentProject
      const preferences = memoryPreferences(freshSession)
      let projectContext = null
      let includeAnalysisReports = false
      if (
        (preferences.useStoryFacts || preferences.useNarrativeSummaries) &&
        project?.path === freshSession.project_id &&
        window.api?.consistency
      ) {
        await flushPendingSaves()
        const ordered = getOrderedManuscriptFiles(useStore.getState().items)
        const chapterIndex = ordered.findIndex((item) => item.id === contextChapterId)
        const summaries = scopeSummaries(
          await window.api.consistency.readSummaries(project.path),
          chapterIndex >= 0 ? chapterIndex : null
        )
        const staleFacts = summaries.all_chapters.some((chapter) => chapter.stale)
        const state =
          preferences.useStoryFacts && !staleFacts
            ? await window.api.consistency.readState(
                project.path,
                chapterIndex >= 0 ? chapterIndex : null
              )
            : null
        const passages = preferences.useNarrativeSummaries
          ? await retrieveChapterPassages(summaries, ordered, userMessageContent, async (file) => {
              const result = await window.api.file.read(file.id)
              if (!result.success) return ''
              return extractPlainText(result.content)
            })
          : []
        includeAnalysisReports =
          preferences.useStoryFacts &&
          !staleFacts &&
          summaries.coverage?.complete &&
          (chapterIndex < 0 || chapterIndex === ordered.length - 1)
        projectContext = {
          masterFile: state?.masterFile || null,
          chapterSummaries: preferences.useNarrativeSummaries ? summaries : null,
          relevantPassages: passages,
          coverage: summaries.coverage,
          factsStale: staleFacts
        }
      }
      const analysisContext = includeAnalysisReports
        ? (freshSession.messages || [])
            .filter((m) => m.type === 'analysis_report')
            .slice(-2)
            .map((m) => m.content)
            .join('\n')
        : ''
      const response = await aiRequest(`/chat`, {
        token: useStore.getState().token,
        signal: controller.signal,
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          userMessage: userMessageContent,
          mode,
          title: freshSession.title || '',
          project_id: freshSession.project_uuid || project?.manifest?.id || '',
          messageHistory: freshSession.messageHistory || [],
          turnCount: freshSession.turnCount || 0,
          isReturningSession,
          snapshots,
          latestSnapshot,
          pinnedContext: freshSession.pinnedContext || '',
          sessionMemory: freshSession.sessionMemory || {},
          includeProjectMemory: preferences.useStoryFacts || preferences.useNarrativeSummaries,
          includeStoryFacts: preferences.useStoryFacts,
          includeNarrativeSummaries: preferences.useNarrativeSummaries,
          activeDocument,
          projectContext,
          analysisContext,
          stream: true
        })
      })

      if (!response.ok) {
        if (response.status === 401) {
          await handle401Response()
          throw new Error(
            'Authentication required. Please connect your account or sign in to use the AI Assistant.'
          )
        } else {
          let errText = 'Failed to connect to AI server'
          try {
            const errJson = await response.json()
            if (errJson && errJson.error) {
              errText = errJson.error
            }
          } catch {
            // Not a JSON response
          }
          throw new Error(errText)
        }
      }

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let fullReasoning = ''
      let receivedFinalUserContent = null
      let receivedResolvedMode = null

      let sseBuffer = ''
      let streamingChapter = null

      const processSseLine = (line) => {
        if (!line.startsWith('data: ')) return
        const data = line.slice(6).trim()
        if (data === '[DONE]') {
          receivedDone = true
          return
        }

        let parsed
        try {
          parsed = JSON.parse(data)
        } catch {
          return
        }
        {
          const {
            content,
            reasoning,
            status,
            error,
            type,
            topic,
            resolvedMode: metaResolvedMode,
            diff,
            extractedIdea,
            contradictions,
            resumeContext,
            finalUserContent
          } = parsed

          // Status updates
          if (status && status !== 'done') set({ activeStatus: status })
          if (error) throw new Error(error)
          if (type === 'warning') useStore.getState().addNotification('error', parsed.warning)
          if (parsed.contextCoverage) {
            set({ contextCoverage: parsed.contextCoverage })
            if (parsed.contextCoverage.omitted)
              useStore
                .getState()
                .addNotification(
                  'info',
                  'Some older conversation is outside the AI context window.'
                )
          }

          // Resume context
          if (type === 'resume_context' && resumeContext) {
            console.log('[aiStore] Received resume context from server')
          }

          // Streaming reasoning token
          if (reasoning) {
            fullReasoning += reasoning
            updateChatMessage(assistantMsgId, fullContent, sessionId, true, fullReasoning)
          }

          // Streaming content token
          if (content) {
            fullContent += content

            // Check if model is streaming a manuscript chapter artifact
            const artifactStartMatch = fullContent.match(
              /<(?:manuscript_chapter|artifact(?:\s+type=["']chapter["'])?)(?:\s+title=["']([^"']*)["'])?[^>]*>/i
            )

            if (artifactStartMatch) {
              const detectedTitle =
                (artifactStartMatch[1] || '').trim() ||
                (userMessageContent.match(/\b((?:Chapter|Scene)\s+\d+(?::\s*[^\n,.]+)?)/i)?.[1] || '').trim() ||
                'New Chapter'

              // 1. Initialize chapter file and smoothly minimize chat window to the side
              if (!streamingChapter) {
                streamingChapter = {
                  fileId: null,
                  title: detectedTitle,
                  isCreating: true
                }

                // Asynchronously create the file in workspace and minimize chat
                ;(async () => {
                  try {
                    const store = useStore.getState()
                    const res = await store.addItem('root', 'file', detectedTitle)
                    if (res?.success && res.id) {
                      streamingChapter.fileId = res.id
                      streamingChapter.isCreating = false

                      // Smoothly minimize AI chat window to the side if open in full tab
                      if (store.activeTabId === 'ai-chat' || store.openTabs.includes('ai-chat')) {
                        store.openAISidebar()
                        store.closeTab('ai-chat')
                      }
                      store.setActiveTab(res.id)
                    }
                  } catch (err) {
                    console.error('[aiStore] Error auto-creating streaming chapter file:', err)
                  }
                })()
              }

              // 2. Stream the accumulated chapter prose into the created file in real-time
              const proseMatch = fullContent.match(
                /<(?:manuscript_chapter|artifact(?:\s+type=["']chapter["'])?)[^>]*>([\s\S]*?)(?:<\/(?:manuscript_chapter|artifact)>|$)/i
              )
              if (proseMatch && streamingChapter.fileId) {
                const currentProse = proseMatch[1].trim()
                const doc = textToProseMirrorDoc(currentProse, streamingChapter.title)

                window.dispatchEvent(
                  new CustomEvent('editor:applyContent', {
                    detail: { fileId: streamingChapter.fileId, content: doc }
                  })
                )
                useStore.getState().setDocumentContent(streamingChapter.fileId, doc)
              }
            }

            window.dispatchEvent(
              new CustomEvent('ai-stream-token', {
                detail: { sessionId, chunk: content }
              })
            )
            updateChatMessage(assistantMsgId, fullContent, sessionId, true, fullReasoning)
          }

          // Commit detected — show modal
          if (type === 'commit_detected' && diff) {
            console.log('[aiStore] Commit detected:', extractedIdea)
            set({
              pendingBibleDiff: {
                extractedIdea,
                diff,
                sessionId,
                projectId: freshSession.project_uuid || project?.manifest?.id,
                bibleRevision: parsed.bibleRevision
              }
            })
          }

          // Metadata packet (topic + contradictions + finalUserContent)
          if (type === 'metadata') {
            console.log(`[aiStore] Metadata — topic: ${topic}`)

            // Capture the server-compiled user message for accurate history
            if (finalUserContent) {
              receivedFinalUserContent = finalUserContent
            }

            // Capture the mode the AI actually resolved to
            if (metaResolvedMode) {
              receivedResolvedMode = metaResolvedMode
            }

            const currentSession = get().chatSessions[sessionId]
            if (currentSession && topic && topic !== 'New Chat' && topic !== 'New Conversation') {
              const updatedSession = {
                ...currentSession,
                title: topic
              }
              set((state) => ({
                chatSessions: { ...state.chatSessions, [sessionId]: updatedSession }
              }))
              if (window.api?.chat) {
                window.api.chat
                  .saveSession(updatedSession)
                  .catch((err) => console.error('[aiStore] Metadata persistence error:', err))
              }
            }

            // Surface contradictions as dismissable warnings
            if (contradictions?.length || parsed.warnings?.length) {
              const newWarnings = [...contradictions, ...(parsed.warnings || [])].map((text) => ({
                id: `${Date.now()}-${Math.random()}`,
                text,
                sessionId
              }))
              set((state) => ({
                contradictionWarnings: [...state.contradictionWarnings, ...newWarnings]
              }))
            }
          }
        }
      }

      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        sseBuffer += decoder.decode(value, { stream: true })
        const lines = sseBuffer.split('\n')
        sseBuffer = lines.pop() || ''

        for (const line of lines) {
          processSseLine(line)
        }
      }

      if (sseBuffer.trim()) {
        processSseLine(sseBuffer.trim())
      }

      if (!receivedDone) throw new Error('The response connection ended before completion')

      // Finalize streaming chapter if one was created
      if (streamingChapter?.fileId) {
        try {
          const proseMatch = fullContent.match(
            /<(?:manuscript_chapter|artifact(?:\s+type=["']chapter["'])?)[^>]*>([\s\S]*?)(?:<\/(?:manuscript_chapter|artifact)>|$)/i
          )
          const finalProse = proseMatch ? proseMatch[1].trim() : ''
          if (finalProse) {
            const finalDoc = textToProseMirrorDoc(finalProse, streamingChapter.title)
            await useStore.getState().updateItemContent(streamingChapter.fileId, finalDoc)
            window.dispatchEvent(
              new CustomEvent('editor:applyContent', {
                detail: { fileId: streamingChapter.fileId, content: finalDoc }
              })
            )
            useStore
              .getState()
              .addNotification(
                'success',
                `Created chapter: "${streamingChapter.title}" and streamed into manuscript!`
              )
          }
        } catch (err) {
          console.error('[aiStore] Error finalizing streaming chapter:', err)
        }
      }

      window.dispatchEvent(
        new CustomEvent('ai-stream-end', {
          detail: { sessionId, fullText: fullContent }
        })
      )

      updateChatMessage(assistantMsgId, fullContent, sessionId, false, fullReasoning)

      // ── Update session state with new turn ─────────────────────
      const sessionAfterMsg = get().chatSessions[sessionId]
      if (sessionAfterMsg) {
        const finalAssistantContent = fullContent
        let newMessageHistory = [...(sessionAfterMsg.messageHistory || [])]

        // Use the server-compiled finalUserContent (with dynamic context baked in)
        // so that on the next turn the prefix is byte-identical and gets a full cache hit.
        // Fall back to raw userMessageContent if the server didn't send it.
        const historyUserContent = receivedFinalUserContent || userMessageContent

        newMessageHistory.push(
          { role: 'user', content: historyUserContent },
          { role: 'assistant', content: finalAssistantContent }
        )

        const newTurnCount = (sessionAfterMsg.turnCount || 0) + 1
        const finalSession = {
          ...sessionAfterMsg,
          messageHistory: newMessageHistory,
          turnCount: newTurnCount,
          lastActiveAt: Date.now(),
          isReturningSession: false,
          ...(receivedResolvedMode && { resolvedMode: receivedResolvedMode })
        }

        set((state) => ({
          chatSessions: { ...state.chatSessions, [sessionId]: finalSession }
        }))

        // Persist session to SQLite
        if (window.api?.chat) {
          const saved = await window.api.chat.saveSession(finalSession)
          if (!saved) throw new Error('Response received but conversation could not be saved')
        }

        // Trigger background snapshot generation starting at turn 15, every 5 turns.
        // We snapshot the OLDER turns (e.g. turns 1-5 at turn 15, turns 6-10 at turn 20)
        // so the most recent ~10 turns always remain raw in the context window.
        if (newTurnCount >= 15) {
          get()._generateBackgroundSnapshot(sessionId, newTurnCount)
        }
      }

      set({ isGenerating: false, activeStatus: null })
      return fullContent
    } catch (err) {
      console.error('[aiStore] sendMessage error:', err)
      const isAuthError =
        err.message &&
        (err.message.includes('Authentication required') ||
          err.message.includes('Unauthorized') ||
          err.message.includes('auth'))
      const errorMessage = isAuthError
        ? 'Please connect your account or sign in to use the AI Assistant. Your session may have expired.'
        : `Sorry, I encountered an error connecting to the AI server. ${err.message || 'Please make sure the backend is running.'}`

      window.dispatchEvent(
        new CustomEvent('ai-stream-end', {
          detail: { sessionId, fullText: errorMessage }
        })
      )

      const interrupted = controller.signal.aborted ? 'Response stopped.' : errorMessage
      updateChatMessage(
        assistantMsgId,
        fullContent ? `${fullContent}\n\n[${interrupted}]` : interrupted,
        sessionId,
        false
      )
      get().updateChatMessageCustom(
        assistantMsgId,
        { status: controller.signal.aborted ? 'cancelled' : 'failed' },
        sessionId
      )
      set({ error: err.message, isGenerating: false, activeStatus: null })
      throw err
    } finally {
      if (generationController === controller) generationController = null
    }
  },

  // ── Background Snapshot Generation ──────────────────────────────────────
  /**
   * Snapshot the OLDER turns, not the most recent ones.
   *
   * Trigger pattern (called from sendMessage after each turn):
   *   - At turn 15: snapshot turns  1-5  (index 0 in chunk series)
   *   - At turn 20: snapshot turns  6-10 (index 1)
   *   - At turn 25: snapshot turns 11-15 (index 2)
   *   … and so on every 5 turns from there.
   *
   * This keeps the most recent ~10 turns raw in the context window and
   * compresses only the history that is well past the LLM's rolling window.
   */
  _generateBackgroundSnapshot: async (sessionId, turnCount) => {
    const session = get().chatSessions[sessionId]
    if (!session) return

    const messageHistory = session.messageHistory || []

    // Pair user/assistant messages into turns (each pair = one turn)
    const turns = []
    for (let i = 0; i < messageHistory.length; i += 2) {
      const userMsg = messageHistory[i]
      const asstMsg = messageHistory[i + 1]
      if (userMsg && asstMsg) {
        turns.push({
          user: userMsg.content,
          assistant: asstMsg.content
        })
      }
    }

    // Which 5-turn block to snapshot:
    //   endTurn   = turnCount - 10  (leave the last 10 turns raw)
    //   startTurn = endTurn - 4     (5-turn block)
    // At turn 15: endTurn=5, startTurn=1  → turns.slice(0, 5)
    // At turn 20: endTurn=10, startTurn=6 → turns.slice(5, 10)
    if (snapshotJobs.has(sessionId)) return
    snapshotJobs.add(sessionId)
    try {
      const existing = await window.api.chat.getSnapshots(sessionId)
      let startTurn = 1
      for (; startTurn + 4 <= turnCount - 10; startTurn += 5) {
        if (
          !existing.some(
            (chunk) =>
              chunk.turns_covered?.[0] === startTurn && chunk.turns_covered?.[1] === startTurn + 4
          )
        )
          break
      }
      if (startTurn + 4 > turnCount - 10) return
      const endTurn = startTurn + 4
      const chunkIndex = (startTurn - 1) / 5 // 0-based: chunk 0 = turns 1-5, chunk 1 = turns 6-10 …

      // Safety: we need at least endTurn turns available
      if (turns.length < endTurn) {
        console.warn(
          `[aiStore] Not enough turns for snapshot (have ${turns.length}, need ${endTurn}). Skipping.`
        )
        return
      }

      // 0-indexed slice: turns 1-5 → indices 0..4 → slice(0, 5)
      const slicedTurns = turns.slice(startTurn - 1, endTurn)

      console.log(
        `[aiStore] Generating background snapshot for session ${sessionId}, turns ${startTurn}-${endTurn} (chunk ${chunkIndex})...`
      )
      const response = await aiRequest(`/snapshot`, {
        token: useStore.getState().token,
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          turns: slicedTurns,
          startTurn,
          endTurn
        })
      })

      if (!response.ok) {
        if (response.status === 401) {
          await handle401Response()
        }
        throw new Error(`Failed to generate snapshot: ${response.statusText}`)
      }

      const { snapshot } = await response.json()
      const latest = get().chatSessions[sessionId]
      if (latest && snapshot) {
        const existingDecisions = latest.sessionMemory?.decisions || []
        const decisions = [
          ...existingDecisions,
          ...(snapshot.decisions_made || []).map((what) => ({ what, status: 'locked' }))
        ]
        const seen = new Set()
        const updated = {
          ...latest,
          sessionMemory: {
            ...latest.sessionMemory,
            decisions: decisions
              .filter((item) => {
                if (seen.has(item.what)) return false
                seen.add(item.what)
                return true
              })
              .slice(-100),
            open_questions: snapshot.open_questions || []
          }
        }
        set((state) => ({ chatSessions: { ...state.chatSessions, [sessionId]: updated } }))
        await window.api.chat.saveSession(updated)
      }
      if (snapshot && window.api?.chat) {
        const ok = await window.api.chat.saveSnapshot(
          sessionId,
          chunkIndex,
          [startTurn, endTurn],
          snapshot
        )
        if (ok) {
          console.log(
            `[aiStore] Saved snapshot chunk ${chunkIndex} (turns ${startTurn}-${endTurn}) to DB`
          )
        } else {
          console.error(`[aiStore] Failed to save snapshot chunk ${chunkIndex} to DB`)
        }
      }
    } catch (err) {
      console.error('[aiStore] _generateBackgroundSnapshot error:', err)
      useStore
        .getState()
        .addNotification(
          'error',
          'Conversation memory could not be updated; original messages are preserved.'
        )
    } finally {
      snapshotJobs.delete(sessionId)
    }
  },

  clearError: () => set({ error: null })
}))
