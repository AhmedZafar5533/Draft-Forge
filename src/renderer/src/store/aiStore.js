import { create } from 'zustand'
import useStore from './store'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001/api'

export const useAIStore = create((set, get) => ({
  isGenerating: false,
  error: null,

  sendMessage: async (sessionId, messages) => {
    const { addChatMessage, updateChatMessage } = useStore.getState()

    set({ isGenerating: true, error: null })

    const assistantMsgId = Date.now() + 1
    addChatMessage({
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      isStreaming: true,
      timestamp: Date.now()
    }, sessionId)

    try {
      const response = await fetch(`${API_URL}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: messages.map(m => ({ role: m.role, content: m.content })),
          stream: true
        })
      })

      if (!response.ok) throw new Error('Failed to connect to AI server')

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let fullContent = ''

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
            const { content } = JSON.parse(data)
            if (content) {
              fullContent += content

              // ── Fire token event → LiveCanvas writes directly to DOM ──
              // This is what drives the word-fade animation with zero React
              // re-renders. The store update below is kept only for persistence.
              window.dispatchEvent(new CustomEvent('ai-stream-token', {
                detail: { sessionId, chunk: content }
              }))

              // Keep store in sync for history/persistence (does NOT affect
              // the streaming UI — LiveCanvas ignores prop changes)
              updateChatMessage(assistantMsgId, fullContent, sessionId)
            }
          } catch {
            // Ignore partial JSON chunks
          }
        }
      }

      // ── Fire end event → LiveCanvas hands off to ReactMarkdown ──
      window.dispatchEvent(new CustomEvent('ai-stream-end', {
        detail: { sessionId, fullText: fullContent }
      }))

      updateChatMessage(assistantMsgId, fullContent, sessionId)
      set({ isGenerating: false })
      return fullContent

    } catch (err) {
      console.error('AI Store Error:', err)
      const errorMessage = 'Sorry, I encountered an error connecting to the AI server. Please make sure the backend is running.'

      // Fire end event even on error so the bubble exits streaming phase cleanly
      window.dispatchEvent(new CustomEvent('ai-stream-end', {
        detail: { sessionId, fullText: errorMessage }
      }))

      updateChatMessage(assistantMsgId, errorMessage, sessionId)
      set({ error: err.message, isGenerating: false })
      throw err
    }
  },

  clearError: () => set({ error: null })
}))