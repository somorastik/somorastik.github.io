// Deletes everything stored about the calling member (images, submissions, assessment, candidate row
// and the sign-in account itself), then regenerates the final definition without their input.

import { admin, callerId, cors, json, regenerateFinal } from '../_shared/server.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return json(req, { error: 'POST only' }, 405);
  const db = admin();
  const uid = await callerId(req, db);
  if (!uid) return json(req, { error: 'Sign in first.' }, 401);

  const bucket = db.storage.from('submission-images');
  const { data: files } = await bucket.list(uid, { limit: 1000 });
  if (files?.length) await bucket.remove(files.map((f) => `${uid}/${f.name}`));
  // Rows in candidates, assessments and submissions go with the account (on delete cascade).
  const { error } = await db.auth.admin.deleteUser(uid);
  if (error) return json(req, { error: error.message }, 500);
  try { await regenerateFinal(db, null); } catch { /* the next submission regenerates it */ }
  return json(req, { deleted: true });
});
