// Turns a member's text, tags and image into a synth definition with GitHub Models, stores it,
// and regenerates the final community definition.
// Body: { text: string, tags: string[], image_path?: string }  (the image is already in the
// submission-images bucket under the member's own folder).

import { TAG_BY_ID } from '../_shared/questions.js';
import { definitionFromInput, normalizeDefinition, submissionMessages } from '../_shared/definition.js';
import { admin, askModel, callerId, cors, json, MODEL, regenerateFinal } from '../_shared/server.ts';

const PER_DAY = Number(Deno.env.get('SUBMISSIONS_PER_DAY') ?? '5');

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return json(req, { error: 'POST only' }, 405);
  const db = admin();
  const uid = await callerId(req, db);
  if (!uid) return json(req, { error: 'Sign in first.' }, 401);

  const { data: assess } = await db.from('assessments').select('weight, profile').eq('user_id', uid).maybeSingle();
  if (!assess) return json(req, { error: 'Take the assessment first.' }, 403);

  let body: { text?: unknown; tags?: unknown; image_path?: unknown };
  try { body = await req.json(); } catch { return json(req, { error: 'Invalid JSON' }, 400); }
  const text = String(body.text ?? '').slice(0, 2000);
  const tags = (Array.isArray(body.tags) ? body.tags : []).map(String).filter((t) => TAG_BY_ID[t]).slice(0, 25);
  const imagePath = body.image_path ? String(body.image_path) : null;
  if (imagePath && !imagePath.startsWith(uid + '/')) return json(req, { error: 'That image is not yours.' }, 403);
  if (!text.trim() && !tags.length && !imagePath) return json(req, { error: 'Add a description, a tag or an image.' }, 400);

  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { count } = await db.from('submissions').select('id', { count: 'exact', head: true }).eq('user_id', uid).gte('created_at', since);
  if ((count ?? 0) >= PER_DAY) return json(req, { error: `At most ${PER_DAY} submissions a day. Try again tomorrow.` }, 429);

  const { data: sub, error: insErr } = await db.from('submissions')
    .insert({ user_id: uid, text, tags, image_path: imagePath, weight: assess.weight }).select('id').single();
  if (insErr) return json(req, { error: insErr.message }, 500);

  let definition, status = 'done', model: string | null = MODEL, error: string | null = null;
  try {
    let imageDataUrl: string | undefined;
    if (imagePath) {
      const { data: blob, error: dlErr } = await db.storage.from('submission-images').download(imagePath);
      if (dlErr) throw dlErr;
      imageDataUrl = `data:${blob.type || 'image/jpeg'};base64,${toBase64(new Uint8Array(await blob.arrayBuffer()))}`;
    }
    const raw = await askModel(submissionMessages({ profile: assess.profile, weight: assess.weight, text, tagIds: tags, imageDataUrl }));
    definition = normalizeDefinition(raw);
  } catch (e) {
    // Free-tier limit reached or the model is down: keep the input, build the definition from the tags.
    definition = definitionFromInput(text, tags);
    status = 'fallback'; model = null; error = String((e as Error).message).slice(0, 300);
  }

  await db.from('submissions').update({ definition, status, model, error }).eq('id', sub.id);
  let final = null;
  try { final = await regenerateFinal(db, sub.id); } catch (e) { error = (error ?? '') + ' final: ' + (e as Error).message; }
  return json(req, { submission_id: sub.id, status, definition, final, note: status === 'fallback' ? 'The AI step was unavailable, so the definition was built from your tags.' : null });
});
