/**
 * Menu translation suggestions (#32): the request and reading the answer. Pure, so it can be tested. Only the menu's
 * English wordings are sent: nothing about the business's customers or orders.
 */

/** Wordings per request: a long menu goes in a few requests, so each answer stays short enough to be complete. */
export const BATCH = 40;

function systemPrompt(languageName: string) {
  return (
    `You translate a UK street food menu from English into ${languageName}, for customers ordering at a self-service kiosk. ` +
        'Translate each wording naturally and briefly, as a menu in that language would say it. ' +
        'Translate descriptive dish names (Classic Burger, Crispy Chicken, Loaded Fries). Keep only true names as they are: ' +
        'Italian or foreign dish names (Margherita, Pepperoni, Katsu, halloumi), drink brands (Cola, Coca-Cola, Irn-Bru) and invented product names. ' +
        `Translate unit words but never convert the numbers: 10 inch becomes 10 and the ${languageName} word for inches, not centimetres. Keep prices unchanged. ` +
        'Capitalise as a menu in that language does: Polish, Spanish and French capitalise only the first word (Hamburguesa clásica, not Hamburguesa Clásica). ' +
        'Answer with one JSON object only: each key is an English wording exactly as given, each value its translation. No other text.'
  );
}

/** Cloudflare's own models take a chat with a system message. */
export function translateMessages(languageName: string, texts: string[]) {
  return [
    { role: 'system', content: systemPrompt(languageName) },
    { role: 'user', content: JSON.stringify(texts) },
  ];
}

/**
 * The request for a model: Anthropic's models (`anthropic/...`) take the Messages format, with the instructions as
 * `system` and low effort (a short, simple task); Cloudflare's own take a chat.
 */
export function translateInput(gateway: string, languageName: string, texts: string[]): Record<string, unknown> {
  if (gateway.startsWith('anthropic/')) {
    return {
      system: systemPrompt(languageName),
      messages: [{ role: 'user', content: JSON.stringify(texts) }],
      max_tokens: 8000,
      output_config: { effort: 'low' },
    };
  }
  return { messages: translateMessages(languageName, texts), max_tokens: 4096, temperature: 0.2 };
}

/**
 * The suggestions in a model's answer: only for wordings that were asked, non-empty and of a sensible length. Some
 * models wrap the JSON in a code fence or add a line before it.
 */
export function parseSuggestions(answer: unknown, asked: string[]): Record<string, string> {
  let value: unknown = answer;
  if (typeof answer === 'string') {
    const json = answer.match(/\{[\s\S]*\}/)?.[0];
    if (!json) return {};
    try {
      value = JSON.parse(json);
    } catch {
      return {};
    }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const wanted = new Set(asked);
  const out: Record<string, string> = {};
  for (const [source, text] of Object.entries(value as Record<string, unknown>)) {
    if (!wanted.has(source) || typeof text !== 'string') continue;
    const clean = text.trim();
    if (clean && clean.length <= Math.max(200, source.length * 4)) out[source] = clean.slice(0, 500);
  }
  return out;
}

/**
 * The answer's text: Cloudflare's models answer in `response` (sometimes already parsed), Anthropic's in `content`
 * blocks, others OpenAI-style.
 */
export function answerText(result: unknown): unknown {
  const r = result as { response?: unknown; content?: unknown; choices?: { message?: { content?: unknown } }[] } | null;
  if (Array.isArray(r?.content)) {
    return (r.content as { type?: string; text?: string }[]).filter((b) => b.type === 'text').map((b) => b.text ?? '').join('');
  }
  return r?.response ?? r?.choices?.[0]?.message?.content ?? null;
}
