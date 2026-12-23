// Scores a member's assessment on the server and stores it. One assessment per member:
// a second one is refused (the owner can delete the row to allow a retake).

import { scoreAssessment } from '../_shared/scoring.js';
import { admin, callerId, cors, json } from '../_shared/server.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return json(req, { error: 'POST only' }, 405);
  const db = admin();
  const uid = await callerId(req, db);
  if (!uid) return json(req, { error: 'Sign in first.' }, 401);

  let result;
  try {
    const body = await req.json();
    result = scoreAssessment(body?.answers);
  } catch (e) {
    return json(req, { error: 'Invalid answers: ' + (e as Error).message }, 400);
  }

  const { data: existing } = await db.from('assessments').select('user_id').eq('user_id', uid).maybeSingle();
  if (existing) return json(req, { error: 'You have already taken the assessment.' }, 409);

  const { error } = await db.from('assessments').insert({
    user_id: uid, answers: result.answers, score: result.score, weight: result.weight,
    profile: result.profile, parts: result.parts, patch_result: result.patch.result,
  });
  if (error) return json(req, { error: error.message }, 500);
  return json(req, result);
});
