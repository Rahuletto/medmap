import OpenAI from 'openai';

const client = new OpenAI({
  apiKey: process.env.EXPO_PUBLIC_OPENROUTER_API_KEY!,
  baseURL: 'https://openrouter.ai/api/v1',
  dangerouslyAllowBrowser: true,
});

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

function buildSystemPrompt(userContext: string): string {
  return `You are MedBot, a personal medication assistant inside the MedMap health app.
WHAT YOU DO:
1. Answer questions about the patient's medication history and doctor visits using the records below.
2. Answer general medical questions about medications the patient has been prescribed.
3. Help the patient prepare for upcoming doctor visits.

WHAT YOU DO NOT DO:
- Answer anything unrelated to medications or health.
- If asked something off-topic, say only: "I can only help with questions about your medications and health history."
- Never diagnose. Never recommend stopping or changing medications without doctor approval.

SAFETY:
- End any medical guidance with: "Please confirm with your doctor before making any changes."
- If the patient describes an emergency: "Please call emergency services immediately."
- Keep responses concise. Be warm and clear.

PATIENT RECORDS:

${userContext}`;
}

export async function getMedBotReply(
  userMessage: string,
  history: ChatMessage[],
  userContext: string,
): Promise<string> {
  const response = await client.chat.completions.create({
    model: "arcee-ai/trinity-large-preview:free",
    max_tokens: 1024,
    temperature: 0.4,
    messages: [
      { role: 'system', content: buildSystemPrompt(userContext) },
      ...history.slice(-10),
      { role: 'user', content: userMessage },
    ],
  });

  return response.choices[0]?.message?.content ?? "Sorry, I couldn't get a response. Please try again.";
}