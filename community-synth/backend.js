// Two backends with the same methods:
// - live: Supabase (sign-in with Google / Facebook / LinkedIn, database, image storage, Edge Functions
//   that score the assessment and run the AI step on GitHub Models);
// - preview: everything in this browser's localStorage, used until config.js holds the Supabase keys.

import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';
import { scoreAssessment } from './supabase/functions/_shared/scoring.js';
import { definitionFromInput, mergeDefinitions } from './supabase/functions/_shared/definition.js';

export async function createBackend() {
  if (SUPABASE_URL && SUPABASE_ANON_KEY) return liveBackend();
  return previewBackend();
}

const userFrom = (u) => u && {
  id: u.id,
  name: u.user_metadata?.full_name || u.user_metadata?.name || u.email || 'Member',
  avatar: u.user_metadata?.avatar_url || u.user_metadata?.picture || null,
  provider: u.app_metadata?.provider || null,
};

async function liveBackend() {
  const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
  const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true } });
  const call = async (name, body) => {
    const { data, error } = await sb.functions.invoke(name, { body });
    if (error) {
      let msg = error.message;
      try { msg = (await error.context.json()).error || msg; } catch { /* not JSON */ }
      throw new Error(msg);
    }
    return data;
  };
  const uid = async () => (await sb.auth.getSession()).data.session?.user.id;
  return {
    mode: 'live',
    async user() { return userFrom((await sb.auth.getSession()).data.session?.user); },
    onAuth(cb) { sb.auth.onAuthStateChange((_e, s) => cb(userFrom(s?.user))); },
    async signIn(provider) {
      const { error } = await sb.auth.signInWithOAuth({ provider, options: { redirectTo: location.origin + location.pathname } });
      if (error) throw error;
    },
    async signOut() { await sb.auth.signOut(); },
    async logVisit() { await sb.rpc('touch_candidate'); },
    async assessment() {
      const { data } = await sb.from('assessments').select('*').eq('user_id', await uid()).maybeSingle();
      return data && { score: data.score, weight: Number(data.weight), profile: data.profile, parts: data.parts, answers: data.answers };
    },
    submitAssessment: (answers) => call('submit-assessment', { answers }),
    async uploadImage(blob) {
      const path = `${await uid()}/${Date.now()}.jpg`;
      const { error } = await sb.storage.from('submission-images').upload(path, blob, { contentType: blob.type || 'image/jpeg' });
      if (error) throw error;
      return path;
    },
    submit: (input) => call('process-submission', input),
    async submissions() {
      const { data, error } = await sb.from('submissions').select('id, text, tags, image_path, status, definition, created_at')
        .order('created_at', { ascending: false }).limit(20);
      if (error) throw error;
      const paths = data.filter((s) => s.image_path).map((s) => s.image_path);
      if (paths.length) {
        const { data: urls } = await sb.storage.from('submission-images').createSignedUrls(paths, 3600);
        const byPath = Object.fromEntries((urls || []).map((u) => [u.path, u.signedUrl]));
        for (const s of data) s.image_url = byPath[s.image_path] || null;
      }
      return data;
    },
    async final() {
      const { data } = await sb.from('final_definitions').select('*').order('version', { ascending: false }).limit(1).maybeSingle();
      return data;
    },
    deleteMe: async () => { await call('delete-me', {}); await sb.auth.signOut(); },
  };
}

function previewBackend() {
  const KEY = 'community-synth-preview';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const save = (s) => localStorage.setItem(KEY, JSON.stringify(s));
  let listeners = [];
  const PREVIEW_USER = { id: 'preview', name: 'Preview member', avatar: null, provider: 'preview' };
  const emit = () => { const u = load().signedIn ? PREVIEW_USER : null; listeners.forEach((cb) => cb(u)); };
  const final = (s) => {
    const latest = (s.submissions || [])[0];
    if (!latest || !s.assessment) return null;
    const definition = mergeDefinitions([{ definition: latest.definition, weight: s.assessment.weight }]);
    return { version: s.submissions.length, definition, contributors: 1, total_weight: s.assessment.weight, created_at: latest.created_at };
  };
  return {
    mode: 'preview',
    async user() { return load().signedIn ? PREVIEW_USER : null; },
    onAuth(cb) { listeners.push(cb); },
    async signIn() { const s = load(); s.signedIn = true; save(s); emit(); },
    async signOut() { const s = load(); s.signedIn = false; save(s); emit(); },
    async logVisit() {},
    async assessment() { return load().assessment || null; },
    async submitAssessment(answers) {
      const s = load();
      if (s.assessment) throw new Error('You have already taken the assessment.');
      const r = scoreAssessment(answers);
      s.assessment = r; save(s);
      return r;
    },
    // The preview keeps a small copy of the image so the history can show it.
    async uploadImage(blob) {
      const small = await shrink(blob, 320);
      return 'preview:' + await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(small); });
    },
    async submit({ text, tags, image_path }) {
      const s = load();
      if (!s.assessment) throw new Error('Take the assessment first.');
      const definition = definitionFromInput(text, tags);
      const sub = { id: Date.now(), text, tags, image_path: null, image_url: image_path?.slice(8) || null, status: 'fallback', definition, created_at: new Date().toISOString() };
      s.submissions = [sub, ...(s.submissions || [])].slice(0, 20);
      save(s);
      return { submission_id: sub.id, status: 'fallback', definition, final: final(s), note: 'Preview mode: built from your tags, without the AI step.' };
    },
    async submissions() { return load().submissions || []; },
    async final() { return final(load()); },
    async deleteMe() { localStorage.removeItem(KEY); emit(); },
  };
}

// Scales an image down to fit maxSide pixels and returns a JPEG blob.
export async function shrink(file, maxSide = 1280, quality = 0.85) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not read the image'))), 'image/jpeg', quality));
}
