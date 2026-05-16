const aiService = require('../services/aiService');

class ChatController {
  async handleChat(req, res) {
    try {
      const { messages, stream = true } = req.body;

      if (stream) {
        res.setHeader('Content-Type', 'text/event-stream');
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Connection', 'keep-alive');

        const streamResponse = await aiService.getChatStream(messages);

        for await (const chunk of streamResponse) {
          const content = chunk.choices[0]?.delta?.content || '';
          if (content) {
            res.write(`data: ${JSON.stringify({ content })}\n\n`);
          }
          
          if (chunk.usage) {
            console.log('\n--- Token Usage ---');
            console.log(`Prompt tokens: ${chunk.usage.prompt_tokens}`);
            console.log(`Completion tokens: ${chunk.usage.completion_tokens}`);
            console.log(`Total tokens: ${chunk.usage.total_tokens}`);
            console.log('-------------------\n');
          }
        }
        res.write('data: [DONE]\n\n');
        res.end();
      } else {
        const message = await aiService.getChatCompletion(messages);
        res.json(message);
      }
    } catch (error) {
      console.error('Chat Controller Error:', error);
      res.status(500).json({ error: 'Failed to process chat request' });
    }
  }
}

module.exports = new ChatController();
