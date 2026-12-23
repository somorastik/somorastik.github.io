// Helpers shared by the Edge Functions: CORS, the signed-in user, the service-role client,
// GitHub Models calls and regenerating the final definition.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { mergeDefinitions, finalSummaryMessages, parseModelJson } from './definition.js';

const ALLOWED = (Deno.env.get('ALLOWED_ORIGINS') ?? 'https://somorastik.github.io,http://localhost:8000,http://127.0.0.1:8000')
  .split(',').map((s) => s.trim()).filter(Boolean);

export function cors(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') ?? '';
  return {
    'Access-Control-Allow-Origin': ALLOWED.includes(origin) ? origin : ALLOWED[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

export const json = (req: Request, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(req), 'Content-Type': 'application/json' } });

export const admin = (): SupabaseClient =>
  createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

// The member who called the function, from their access token; null when it is missing or invalid.
export async function callerId(req: Request, db: SupabaseClient): Promise<string | null> {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const { data, error } = await db.auth.getUser(token);
  return error || !data.user ? null : data.user.id;
}

// GitHub Models (free tier, rate-limited). Needs a GitHub token with the "Models: read" permission
// in the GITHUB_MODELS_TOKEN secret.
export const MODEL = Deno.env.get('GITHUB_MODELS_MODEL') ?? 'openai/gpt-4o-mini';

export async function askModel(messages: unknown[], maxTokens = 900): Promise<unknown> {
  const token = Deno.env.get('GITHUB_MODELS_TOKEN');
  if (!token) throw new Error('GITHUB_MODELS_TOKEN is not set');
  const res = await fetch('https://models.github.ai/inference/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ model: MODEL, messages, temperature: 0.3, max_tokens: maxTokens, response_format: { type: 'json_object' } }),
    signal: AbortSignal.timeout(45000),
  });
  if (!res.ok) throw new Error(`GitHub Models ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const body = await res.json();
  return parseModelJson(body?.choices?.[0]?.message?.content);
}

// Merges every member's latest definition by weight and stores it as a new final version.
// The name and summary come from the model when it answers; otherwise from a template.
export async function regenerateFinal(db: SupabaseClient, triggerSubmission: number | null) {
  const { data, error } = await db.from('latest_definitions').select('definition, weight');
  if (error) throw error;
  const final = mergeDefinitions((data ?? []).map((r) => ({ definition: r.definition, weight: Number(r.weight) })));
  if (final.contributors > 0) {
    try {
      const named = (await askModel(finalSummaryMessages(final), 300)) as { name?: string; summary?: string };
      if (named?.name) final.name = String(named.name).slice(0, 60);
      if (named?.summary) final.summary = String(named.summary).slice(0, 500);
      (final as Record<string, unknown>).named_by = MODEL;
    } catch (e) {
      (final as Record<string, unknown>).named_by = 'template (' + String((e as Error).message).slice(0, 80) + ')';
    }
  }
  const { data: row, error: e2 } = await db.from('final_definitions').insert({
    definition: final, contributors: final.contributors, total_weight: final.total_weight, trigger_submission: triggerSubmission,
  }).select('version, definition, contributors, total_weight, created_at').single();
  if (e2) throw e2;
  return row;
}
