import { env } from 'cloudflare:workers';
import { AppError } from '~/server/errors';
import { log } from '~/server/log';

/**
 * Cloudflare's AI Gateway REST API (D52): one token runs Cloudflare's own models and third-party ones (Black Forest
 * Labs, Google), billed through Cloudflare. Plain `fetch`, no SDK.
 */

const api = (path: string) => `https://api.cloudflare.com/client/v4/accounts/${env.CLOUDFLARE_ACCOUNT_ID}${path}`;
const auth = () => ({ authorization: `Bearer ${env.CLOUDFLARE_AI_TOKEN}` });

export class AiUnavailable extends AppError {
  constructor() {
    super('The AI service didn’t respond. Please try again in a minute.');
  }
}

export interface AiRun {
  /** The model's own answer (`result` in the gateway's reply). */
  result: unknown;
  /** The gateway's log entry for this request, where its cost appears a little later. */
  logId: string | null;
}

/**
 * Run a model. Cloudflare's own (`@cf/...`) take the body as is; third-party ones take `{ model, input }`.
 * Failures are logged in full and shown to staff as one friendly line.
 */
export async function runModel(model: string, body: Record<string, unknown>): Promise<AiRun> {
  if (!env.CLOUDFLARE_ACCOUNT_ID || !env.CLOUDFLARE_AI_TOKEN) {
    log.error('AI: CLOUDFLARE_ACCOUNT_ID or CLOUDFLARE_AI_TOKEN is not set');
    throw new AiUnavailable();
  }
  const ownModel = model.startsWith('@cf/');
  const res = await fetch(api(ownModel ? `/ai/run/${model}` : '/ai/run'), {
    method: 'POST',
    headers: { ...auth(), 'content-type': 'application/json' },
    body: JSON.stringify(ownModel ? body : { model, input: body }),
  }).catch((e: unknown) => {
    log.error('AI: request failed', e, { model });
    throw new AiUnavailable();
  });
  const json = (await res.json().catch(() => null)) as { success?: boolean; result?: unknown; errors?: unknown } | null;
  if (!res.ok || !json?.success) {
    log.error('AI: model refused', undefined, { model, status: res.status, reply: JSON.stringify(json?.errors ?? json).slice(0, 500) });
    throw new AiUnavailable();
  }
  return { result: json.result, logId: res.headers.get('cf-aig-log-id') };
}

/** Download a result image (third-party models hand back a short-lived link, others base64). */
export async function fetchResultImage(ref: string): Promise<Uint8Array> {
  if (ref.startsWith('data:') || !/^https:\/\//.test(ref)) {
    const b64 = ref.replace(/^data:[^,]+,/, '');
    return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  }
  const res = await fetch(ref).catch(() => null);
  if (!res?.ok) {
    log.error('AI: could not download the result', undefined, { status: res?.status });
    throw new AiUnavailable();
  }
  return new Uint8Array(await res.arrayBuffer());
}

/**
 * What a request cost, in millionths of a US dollar, from the gateway's log; null if the log isn't there yet. The
 * gateway charges in dollars, so costs stay in dollars (money the business takes is pence).
 */
export async function requestCost(logId: string): Promise<number | null> {
  const res = await fetch(api(`/ai-gateway/gateways/${env.AI_GATEWAY}/logs/${logId}`), { headers: auth() }).catch(() => null);
  const json = (await res?.json().catch(() => null)) as { success?: boolean; result?: { cost?: number } } | null;
  const cost = json?.success ? json.result?.cost : undefined;
  return typeof cost === 'number' ? Math.round(cost * 1_000_000) : null;
}
