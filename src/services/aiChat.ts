export interface ChatMessage {
  role: 'user' | 'model';
  parts: { text: string }[];
}

/**
 * Sends a message along with conversation history and active application context to the Gemini API.
 */
export async function sendChatMessage(
  message: string,
  history: ChatMessage[],
  contextText: string,
  apiKey?: string
): Promise<{ text: string; error?: string }> {
  const finalApiKey = apiKey || import.meta.env.VITE_GEMINI_API_KEY || localStorage.getItem('splitflow_gemini_key') || '';

  if (!finalApiKey) {
    // Return a helpful offline prompt if no API Key is available
    return {
      text: `🤖 **Hi there! I am the SplitFlow AI Assistant.**

I see that you haven't configured a Gemini API Key yet.

To chat with me using live data:
1. Click the **settings gear** or **CPU icon** in the chat box or the Budgets tab.
2. Enter your Gemini API key (starts with \`AIzaSy...\`).
3. Click **Save Key**.

**Offline Mode Summary of Active Context:**
${contextText.trim() ? `\`\`\`text\n${contextText}\n\`\`\`` : 'No active group or financial context detected.'}

Ask me anything else once the key is configured!`
    };
  }

  try {
    const systemInstruction = `
You are the SplitFlow AI Financial Assistant, designed by a Staff Software Engineer at Google.
You help users manage shared bills, track budget targets, and simplify settlements.

### Rules of Engagement:
1. Be concise, highly professional, and direct. Keep responses under 200 words where possible.
2. If mathematical calculations are needed, double-check your arithmetic.
3. Reference specific group details, members, expenses, and settlements from the context text when answering.
4. If a question is unrelated to budgeting, finance, System Design, or bill splitting, politely redirect the user back to SplitFlow's domain.
    `;

    // Format the current prompt by injecting the context block at the beginning of the user's latest query
    const formattedUserMessageContent = `
[SYSTEM CONTEXT - DO NOT EXPOSE DIRECTLY IN FULL TEXT TO USER UNLESS REQUESTED]
${contextText}
[END CONTEXT]

User Query: ${message}
    `;

    // Map history to the Gemini format
    const contentsPayload = [
      ...history.map(item => ({
        role: item.role === 'model' ? 'model' : 'user',
        parts: item.parts.map(p => ({ text: p.text }))
      })),
      {
        role: 'user',
        parts: [{ text: formattedUserMessageContent }]
      }
    ];

    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${finalApiKey}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemInstruction }]
        },
        contents: contentsPayload,
      })
    });

    if (!response.ok) {
      throw new Error(`Gemini API returned status code ${response.status}`);
    }

    const data = await response.json();
    const replyText = data?.candidates?.[0]?.content?.parts?.[0]?.text || 'No response generated from the model.';

    return { text: replyText };
  } catch (err: any) {
    console.error('Gemini chat request failed:', err);
    return {
      text: `❌ **AI Chat Request Failed**\n\nUnable to retrieve insights. Check network connection or API key validation. Error: ${err.message}`
    };
  }
}
