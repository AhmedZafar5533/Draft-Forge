import { create } from 'zustand'
import useStore from './store'
import { useProjectStore } from './projectStore'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001/api'

let saveTimeout = null

export const useAIStore = create((set, get) => ({
  // ── Chatbot State ───────────────────────────────────────────────────────────
  isChatOpen: false,
  activeChatId: 'new',
  chatSessions: {},
  draftChatInputs: {},
  isGenerating: false,
  activeStatus: null,
  error: null,

  // ── Memory System State ─────────────────────────────────────────────────────
  pendingBibleDiff: null, // { extractedIdea, diff } — drives BibleDiffModal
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
    if (session.title === 'New Conversation' && message.role === 'user') {
      newTitle = message.content.slice(0, 30) + (message.content.length > 30 ? '...' : '')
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
        window.api.chat
          .saveSession(updatedSession)
          .catch((err) => console.error('[aiStore] Async save error:', err))
      }, 500)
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
      messages: [],
      // ── New memory fields ──────────────────────────
      messageHistory: [],
      turnCount: 0,
      lastActiveAt: 0,
      isReturningSession: true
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
    if (window.api?.chat) {
      const sessions = await window.api.chat.getSessions()
      if (sessions && Object.keys(sessions).length > 0) {
        // Hydrate legacy sessions with memory fields if missing
        const hydrated = {}
        for (const [id, s] of Object.entries(sessions)) {
          const now = Date.now()
          const lastActiveAt = s.lastActiveAt || 0
          const isReturningSession = lastActiveAt === 0 || now - lastActiveAt > 30 * 60 * 1000
          hydrated[id] = {
            messageHistory: [],
            turnCount: 0,
            lastActiveAt: 0,
            ...s,
            isReturningSession: s.turnCount > 0 ? isReturningSession : true
          }
        }
        set({ chatSessions: hydrated, activeChatId: Object.keys(hydrated)[0] })
      }
    }
  },

  // ── Memory Actions ──────────────────────────────────────────────────────────

  setPinnedContext: (sessionId, text) => {
    const session = get().chatSessions[sessionId]
    if (!session) return
    const updatedSession = { ...session, pinnedContext: text }
    set((state) => ({ chatSessions: { ...state.chatSessions, [sessionId]: updatedSession } }))
  },

  fetchStoryBible: async (projectId) => {
    if (!projectId) return
    set({ isBibleLoading: true })
    try {
      const response = await fetch(`${API_URL}/bible?project_id=${encodeURIComponent(projectId)}`)
      if (response.ok) {
        const { bible, changeLog } = await response.json()
        set({ storyBible: bible, storyBibleChangeLog: changeLog || [] })
      }
    } catch (err) {
      console.error('[aiStore] fetchStoryBible error:', err)
    } finally {
      set({ isBibleLoading: false })
    }
  },

  updateStoryBible: async (projectId, updatedBible) => {
    if (!projectId) return false
    try {
      const response = await fetch(`${API_URL}/bible`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          project_id: projectId,
          bible: updatedBible
        })
      })
      if (response.ok) {
        const { bible } = await response.json()
        set({ storyBible: bible })
        useStore.getState().addNotification('success', 'Story Bible saved successfully')
        return true
      }
    } catch (err) {
      console.error('[aiStore] updateStoryBible error:', err)
      useStore.getState().addNotification('error', 'Failed to save Story Bible')
    }
    return false
  },

  /**
   * Confirm a bible diff patch — POSTs to /api/bible/patch,
   * then appends a BibleUpdateSummary message to the chat.
   */
  confirmBiblePatch: async (sessionId) => {
    const { pendingBibleDiff, chatSessions, addChatMessage } = get()
    if (!pendingBibleDiff) return

    const session = chatSessions[sessionId]
    if (!session) return

    try {
      const response = await fetch(`${API_URL}/bible/patch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          project_id: session.project_id,
          patch: pendingBibleDiff.diff,
          extractedIdea: pendingBibleDiff.extractedIdea
        })
      })

      if (!response.ok) throw new Error('Bible patch request failed')

      const { updatedBible, changeLog, appliedPatch } = await response.json()

      console.log('[aiStore] Bible patch applied:', appliedPatch)

      set({ storyBible: updatedBible, storyBibleChangeLog: changeLog || [] })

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
    } catch (err) {
      console.error('[aiStore] confirmBiblePatch error:', err)
    } finally {
      set({ pendingBibleDiff: null })
    }
  },

  dismissBibleDiff: () => set({ pendingBibleDiff: null }),

  dismissContradictionWarning: (id) =>
    set((state) => ({
      contradictionWarnings: state.contradictionWarnings.filter((w) => w.id !== id)
    })),

  // ── Core send ───────────────────────────────────────────────────────────────
  /**
   * Send a message to the AI assistant with full 3-tier context.
   */
  sendMessage: async (sessionId, userMessageContent, mode) => {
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

      let snapshots = []
      let latestSnapshot = null

      if (window.api?.chat) {
        const allSnapshots = await window.api.chat.getSnapshots(sessionId)
        if (allSnapshots && allSnapshots.length > 0) {
          if (freshSession.isReturningSession) {
            snapshots = allSnapshots
          }
          latestSnapshot = allSnapshots[allSnapshots.length - 1].snapshot
        }
      }

      const response = await fetch(`${API_URL}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userMessage: userMessageContent,
          mode,
          project_id: freshSession.project_id || '',
          messageHistory: freshSession.messageHistory || [],
          turnCount: freshSession.turnCount || 0,
          isReturningSession: freshSession.isReturningSession || false,
          snapshots,
          latestSnapshot,
          pinnedContext: freshSession.pinnedContext || '',
          sessionMemory: freshSession.sessionMemory || {},
          stream: true
        })
      })

      if (!response.ok) throw new Error('Failed to connect to AI server')

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let fullContent = ''
      let fullReasoning = ''
      let receivedResumeContext = null
      let receivedFinalUserContent = null
      let receivedResolvedMode = null

      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        const chunk = decoder.decode(value)
        const lines = chunk.split('\n')

        for (const line of lines) {
          if (!line.startsWith('data: ')) continue
          const data = line.slice(6).trim()
          if (data === '[DONE]') break

          try {
            const parsed = JSON.parse(data)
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
            if (error) console.error('[aiStore] Server stream error:', error)

            // Resume context
            if (type === 'resume_context' && resumeContext) {
              console.log('[aiStore] Received resume context from server')
              receivedResumeContext = resumeContext
            }

            // Streaming reasoning token
            if (reasoning) {
              fullReasoning += reasoning
              updateChatMessage(assistantMsgId, fullContent, sessionId, true, fullReasoning)
            }

            // Streaming content token
            if (content) {
              fullContent += content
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
              set({ pendingBibleDiff: { extractedIdea, diff } })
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
              if (currentSession && topic) {
                const updatedSession = {
                  ...currentSession,
                  title: topic || currentSession.title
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
              if (contradictions?.length) {
                const newWarnings = contradictions.map((text) => ({
                  id: `${Date.now()}-${Math.random()}`,
                  text,
                  sessionId
                }))
                set((state) => ({
                  contradictionWarnings: [...state.contradictionWarnings, ...newWarnings]
                }))
              }
            }
          } catch {
            // Ignore partial/malformed JSON during streaming
          }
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

        if (receivedResumeContext) {
          newMessageHistory.unshift(
            { role: 'user', content: receivedResumeContext },
            { role: 'assistant', content: 'Understood. I have full context of our session.' }
          )
        }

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
          await window.api.chat.saveSession(finalSession)
        }

        // Trigger background snapshot generation if turnCount > 15 and turnCount % 5 === 0
        if (newTurnCount > 15 && newTurnCount % 5 === 0) {
          get()._generateBackgroundSnapshot(sessionId, newTurnCount)
        }
      }

      set({ isGenerating: false, activeStatus: null })
      return fullContent
    } catch (err) {
      console.error('[aiStore] sendMessage error:', err)
      const errorMessage =
        'Sorry, I encountered an error connecting to the AI server. ' +
        'Please make sure the backend is running.'

      window.dispatchEvent(
        new CustomEvent('ai-stream-end', {
          detail: { sessionId, fullText: errorMessage }
        })
      )

      updateChatMessage(assistantMsgId, errorMessage, sessionId, false)
      set({ error: err.message, isGenerating: false, activeStatus: null })
      throw err
    }
  },

  // ── Background Snapshot Generation ──────────────────────────────────────
  _generateBackgroundSnapshot: async (sessionId, turnCount) => {
    const session = get().chatSessions[sessionId]
    if (!session) return

    const messageHistory = session.messageHistory || []

    // Pair user/assistant messages into turns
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

    const last5Turns = turns.slice(-5)
    const startTurn = turnCount - 4
    const endTurn = turnCount
    const chunkIndex = (turnCount - 15) / 5

    try {
      console.log(
        `[aiStore] Generating background snapshot for session ${sessionId}, turns ${startTurn}-${endTurn}...`
      )
      const response = await fetch(`${API_URL}/snapshot`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          turns: last5Turns,
          startTurn,
          endTurn
        })
      })

      if (!response.ok) {
        throw new Error(`Failed to generate snapshot: ${response.statusText}`)
      }

      const { snapshot } = await response.json()
      if (snapshot && window.api?.chat) {
        const ok = await window.api.chat.saveSnapshot(
          sessionId,
          chunkIndex,
          [startTurn, endTurn],
          snapshot
        )
        if (ok) {
          console.log(`[aiStore] Successfully saved background snapshot chunk ${chunkIndex} to DB`)
        } else {
          console.error(`[aiStore] Failed to save background snapshot chunk ${chunkIndex} to DB`)
        }
      }
    } catch (err) {
      console.error('[aiStore] _generateBackgroundSnapshot error:', err)
    }
  },

  clearError: () => set({ error: null })
}))
