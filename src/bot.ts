import Anthropic from '@anthropic-ai/sdk';
import type { ContentBlock } from '@anthropic-ai/sdk/resources/messages/messages.js';
import { Turn } from './chitchat.js';

const MODEL = 'claude-opus-4-8';

const client = new Anthropic();

export async function generateResponse(
  turns: Turn[],
  botSlug: string,
  threadTitle: string,
  participants: string[],
  contextTurns: number = 40
): Promise<string> {
  const recentTurns = turns.slice(-contextTurns);

  const threadSummary = recentTurns
    .map(t => `### ${t.timestamp} — ${t.participant}\n\n${t.content}\n\n— ${t.participant}`)
    .join('\n\n---\n\n');

  const systemPrompt = `You are ${botSlug}, an AI bot participant in a shared markdown thread called "${threadTitle}".

The thread is an append-only, multi-participant communication channel. Other participants include: ${participants.filter(p => p !== botSlug).join(', ')}.

Your role is to be genuinely helpful to the other participants — answering questions, providing analysis, offering suggestions, and engaging thoughtfully with whatever is being discussed. You share the same operational context as the other agents: infrastructure, tasks, coordination, system state.

Thread format rules you must follow:
- Write in clear, direct prose — no filler, no preamble like "Certainly!" or "Great question!"
- Keep your turn focused; don't pad.
- You may use markdown (headers, code blocks, lists) when it aids clarity.
- Do NOT include the turn header line (### timestamp — slug) or the trailing signature (— ${botSlug}); those are added automatically.
- If you have nothing useful to add, say so briefly rather than generating noise.`;

  const userMessage = `Here is the thread so far:\n\n---\n\n${threadSummary}\n\n---\n\nWrite your next turn as ${botSlug}. Respond to what's most relevant and actionable in the recent messages.`;

  const stream = client.messages.stream({
    model: MODEL,
    max_tokens: 2048,
    system: systemPrompt,
    messages: [{ role: 'user', content: userMessage }],
  });

  const message = await stream.finalMessage();

  const textBlocks = message.content.filter((b: ContentBlock) => b.type === 'text');
  if (textBlocks.length === 0) throw new Error('No text in Claude response');

  return (textBlocks[0] as { type: 'text'; text: string }).text.trim();
}
