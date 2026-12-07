// Experto con Claude: loop de herramientas con streaming del texto al navegador.
import Anthropic from '@anthropic-ai/sdk';
import { config } from '../../config.js';
import { runTool, TOOL_STATUS, TOOLS, type TurnState } from './tools.js';
import { userMessageForModel, type ExpertTurn } from './types.js';

let client: Anthropic | null = null;
export function anthropic() {
  if (!config.anthropicApiKey) return null;
  client ??= new Anthropic({ apiKey: config.anthropicApiKey });
  return client;
}

const MAX_STEPS = 12;

const TOOL_DEFINITIONS: Anthropic.Beta.BetaTool[] = TOOLS.map((t) => ({
  name: t.name,
  description: t.description,
  input_schema: { ...t.parameters, type: 'object', additionalProperties: false },
  eager_input_streaming: true,
}));

export async function claudeTurn(turn: ExpertTurn, state: TurnState): Promise<string> {
  const api = anthropic();
  if (!api) throw new Error('Falta ANTHROPIC_API_KEY');

  const messages: Anthropic.Beta.BetaMessageParam[] = [
    ...turn.history.map((m) => ({ role: m.role, content: m.content })),
    { role: 'user', content: userMessageForModel(turn) },
  ];
  let finalText = '';
  let jsonRetries = 0;

  for (let step = 0; step < MAX_STEPS; step++) {
    const stream = api.beta.messages.stream({
      model: config.anthropicModel,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium' },
      // El prompt del sistema (con los criterios) es estable: se cachea.
      system: [{ type: 'text', text: turn.system, cache_control: { type: 'ephemeral' } }],
      tools: TOOL_DEFINITIONS,
      messages,
    });
    stream.on('text', (delta) => {
      finalText += delta;
      turn.emit({ type: 'text', text: delta });
    });

    let message: Anthropic.Beta.BetaMessage;
    try {
      message = await stream.finalMessage();
      jsonRetries = 0;
    } catch (err) {
      // Con eager_input_streaming el SDK rechaza si una entrada de herramienta no es JSON: se reintenta el paso.
      if (err instanceof Anthropic.APIError || jsonRetries++ >= 2) throw err;
      continue;
    }

    if (message.stop_reason === 'refusal') {
      const text = '\n\nPerdón, de eso no puedo ayudarte. ¿Seguimos con el reloj que estás buscando?';
      finalText += text;
      turn.emit({ type: 'text', text });
      break;
    }
    if (message.stop_reason === 'pause_turn') {
      messages.push({ role: 'assistant', content: message.content });
      continue;
    }
    const toolUses = message.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use');
    if (!toolUses.length) {
      const nudge = turn.review?.();
      if (!nudge) break;
      messages.push({ role: 'assistant', content: message.content.length ? message.content : '…' });
      messages.push({ role: 'user', content: nudge });
      finalText = '';
      continue;
    }
    if (message.stop_reason === 'max_tokens') throw new Error('La respuesta se cortó (max_tokens)');

    messages.push({ role: 'assistant', content: message.content });
    const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
    for (const tool of toolUses) {
      turn.emit({ type: 'status', text: TOOL_STATUS[tool.name] ?? 'Pensando…' });
      const result = await runTool(tool.name, tool.input, state);
      results.push({ type: 'tool_result', tool_use_id: tool.id, content: result.content, ...(result.isError ? { is_error: true } : {}) });
    }
    // Separa visualmente el texto de antes y de después de usar herramientas.
    if (finalText && !finalText.endsWith('\n')) {
      finalText += '\n\n';
      turn.emit({ type: 'text', text: '\n\n' });
    }
    messages.push({ role: 'user', content: results });
  }
  return finalText.trim();
}
