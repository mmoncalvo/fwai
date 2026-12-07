// Experto 100 % local con Ollama (gratis, sin internet). Útil si no se quiere depender de Google.
// Necesita `ollama serve` y el modelo bajado: `ollama pull qwen3:4b` (unos 2,5 GB).
import { Ollama, type Message, type Tool } from 'ollama';
import { config } from '../../config.js';
import { runTool, TOOL_STATUS, TOOLS, type TurnState } from './tools.js';
import { userMessageForModel, type ExpertTurn } from './types.js';

let client: Ollama | null = null;
export const ollama = () => (client ??= new Ollama({ host: config.ollamaHost }));

const MAX_STEPS = 8;
const tools: Tool[] = TOOLS.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters as Tool['function']['parameters'] } }));

export async function ollamaTurn(turn: ExpertTurn, state: TurnState): Promise<string> {
  const messages: Message[] = [
    { role: 'system', content: turn.system },
    ...turn.history.map((m) => ({ role: m.role, content: m.content })),
    { role: 'user', content: userMessageForModel(turn) },
  ];
  let finalText = '';
  for (let step = 0; step < MAX_STEPS; step++) {
    const stream = await ollama().chat({ model: config.ollamaModel, messages, tools, stream: true, think: false });
    let content = '';
    const calls: NonNullable<Message['tool_calls']> = [];
    for await (const part of stream) {
      if (part.message.content) {
        content += part.message.content;
        finalText += part.message.content;
        turn.emit({ type: 'text', text: part.message.content });
      }
      if (part.message.tool_calls) calls.push(...part.message.tool_calls);
    }
    if (!calls.length) {
      const nudge = turn.review?.();
      if (!nudge) break;
      messages.push({ role: 'assistant', content }, { role: 'user', content: nudge });
      finalText = '';
      continue;
    }
    messages.push({ role: 'assistant', content, tool_calls: calls });
    for (const call of calls) {
      turn.emit({ type: 'status', text: TOOL_STATUS[call.function.name] ?? 'Pensando…' });
      const result = await runTool(call.function.name, call.function.arguments, state);
      messages.push({ role: 'tool', content: result.content, tool_name: call.function.name });
    }
    if (finalText && !finalText.endsWith('\n')) {
      finalText += '\n\n';
      turn.emit({ type: 'text', text: '\n\n' });
    }
  }
  return finalText.trim();
}

/** Respuesta JSON con esquema (para extraer notas de una fuente). */
export async function ollamaJson<T>(system: string, prompt: string, schema: Record<string, unknown>): Promise<T> {
  const res = await ollama().chat({
    model: config.ollamaModel,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: prompt },
    ],
    format: schema,
    think: false,
  });
  return JSON.parse(res.message.content) as T;
}
