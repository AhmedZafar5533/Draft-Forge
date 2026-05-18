const { OpenAI } = require('openai');

const openai = new OpenAI({
  apiKey: process.env.DEEPSEEK_API_KEY,
  baseURL: 'https://api.deepseek.com',
});

class AIService {
  async getChatStream(messages) {
    console.log(messages)
    return await openai.chat.completions.create({
      model: 'deepseek-v4-flash',
      messages: messages,
      stream: true,
      stream_options: { include_usage: true }
    });
  }

  async getChatCompletion(messages) {
    const completion = await openai.chat.completions.create({
      model: 'deepseek-v4-flash',
      messages: messages,
    });

    const usage = completion.usage;
    if (usage) {
      console.log('\n--- Token Usage (Completion) ---');
      console.log(`Prompt tokens: ${usage.prompt_tokens}`);
      console.log(`Completion tokens: ${usage.completion_tokens}`);
      console.log(`Total tokens: ${usage.total_tokens}`);
      console.log('-------------------------------\n');
    }

    return completion.choices[0].message;
  }
}

module.exports = new AIService();
