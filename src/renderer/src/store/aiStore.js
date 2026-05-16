import { create } from 'zustand'
import useStore from './store'

const API_URL = 'http://localhost:3001/api'

export const useAIStore = create((set, get) => ({
  isGenerating: false,
  error: null,

  // Main chat function with streaming support
  sendMessage: async (sessionId, messages) => {
    const { addChatMessage, updateChatMessage } = useStore.getState()
    
    set({ isGenerating: true, error: null })

    // 1. Add an empty assistant message to the main store
    const assistantMsgId = Date.now() + 1
    addChatMessage({ 
      id: assistantMsgId, 
      role: 'assistant', 
      content: '', 
      isStreaming: true 
    }, sessionId)

    try {
      const response = await fetch(`${API_URL}/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messages: messages.map(m => ({ role: m.role, content: m.content })),
          stream: true
        })
      })

      if (!response.ok) {
        throw new Error('Failed to connect to AI server')
      }

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let fullContent = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        const chunk = decoder.decode(value)
        const lines = chunk.split('\n')
        
        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const data = line.slice(6).trim()
            if (data === '[DONE]') break
            
            try {
              const { content } = JSON.parse(data)
              if (content) {
                fullContent += content
                // Update the message in the main store
                updateChatMessage(assistantMsgId, fullContent, sessionId)
              }
            } catch (e) {
              // Ignore partial JSON chunks
            }
          }
        }
      }

      // Final update to mark as finished if needed
      updateChatMessage(assistantMsgId, fullContent, sessionId)
      set({ isGenerating: false })
      return fullContent
    } catch (err) {
      console.error('AI Store Error:', err)
      const errorMessage = "Sorry, I encountered an error connecting to the AI server. Please make sure the backend is running."
      updateChatMessage(assistantMsgId, errorMessage, sessionId)
      set({ error: err.message, isGenerating: false })
      throw err
    }
  },

  clearError: () => set({ error: null })
}))
