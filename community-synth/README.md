# Community Synth

A synthesizer designed by its community, served at https://somorastik.github.io/community-synth/.

1. **Sign in** with Google, Facebook or LinkedIn. Every member is logged in the `candidates` table: name, email, provider, first and last visit, number of visits.
2. **Assessment**: 7 questions, one per screen.
   1. Experience
   2. Self-rating (a slider)
   3. Instruments used
   4. Three knowledge questions (filter resonance, LFO to pitch, ADSR sustain)
   5. A **patch puzzle**: wire a small modular synth (LFO, ENV, NOISE, VCO, VCF, VCA, OUTPUT) so that it plays a modulated triangle wave. To connect a cable, tap an output and then an input, or drag between them.

   The score (0–100) sets the member's **weight**, from 0.5× for a newcomer to 3.0× for an expert. The self-rating counts fully only when the knowledge questions back it up. The server recomputes the score from the raw answers, so members can't set their own weight.
3. **Studio**: tap or drag feature tags into the description box, write anything else, and optionally add an image (it is scaled to 1280 px on the phone before upload). On sending, the input goes to **GitHub Models** (`openai/gpt-4o-mini`, free tier), which returns a structured synth definition stored with the member.
4. Each new definition **regenerates the final synth**: every member's latest definition is merged by weight. Enums such as the engine use a weighted vote. Numbers use the weighted median. A list item is kept when members holding at least 35% of the total weight want it. Free-form wishes are ranked by weight × priority. The model then names the result and writes its summary; if it is unavailable, a template does it. Each version is kept in `final_definitions`.

Without the Supabase keys in `config.js`, the page runs in **preview mode**: nothing leaves the browser, sign-in is simulated, and definitions are built from the tags without AI. That is how it runs until the backend below is set up.

## Files

| Path | What it is |
|---|---|
| `index.html`, `app.css`, `app.js` | The page: sign-in, assessment, result, studio. Mobile first. |
| `patch.js` | Patch-puzzle editor (SVG, tap or drag) and the scope view on the result screen. |
| `backend.js`, `config.js` | Supabase backend, or the localStorage preview backend when `config.js` is empty. |
| `supabase/functions/_shared/*.js` | Questions, tags, scoring, patch evaluation, definition schema, prompts and the merge. The page and the Edge Functions share these files. |
| `supabase/functions/submit-assessment` | Scores the assessment on the server and stores it (one per member). |
| `supabase/functions/process-submission` | Calls GitHub Models for the text, tags and image, stores the definition and regenerates the final one. Limited to 5 submissions per member per day. If the model fails, the definition is built from the tags. |
| `supabase/functions/delete-me` | Deletes the member's account, rows and images, then regenerates the final definition. |
| `supabase/migrations/…sql` | Tables, row-level security, the visit log and the private image bucket. |
| `privacy.html` | What is stored, and how to delete it. Facebook and LinkedIn need this page. |
| `tests/` | `node --test tests/` runs the logic tests; `tests/e2e.mjs` runs the whole flow in a browser (see its header). |

## Set up the backend (all on free tiers)

1. **Supabase**: create a project at supabase.com (the free plan is enough; a free project pauses after a week without visits). Then, from this folder:
   ```sh
   npx supabase login
   npx supabase link --project-ref <project-ref>
   npx supabase db push
   npx supabase functions deploy submit-assessment process-submission delete-me
   ```
2. **GitHub Models token**: on GitHub, create a fine-grained personal access token with the account permission **Models: read** and nothing else. Store it as a function secret:
   ```sh
   npx supabase secrets set GITHUB_MODELS_TOKEN=<token>
   ```
   The free tier is rate-limited (for `gpt-4o-mini`, about 15 requests a minute and 150 a day). Each submission uses two requests: the definition and the final summary. When the limit is reached, submissions still work, built from tags.
3. **Sign-in providers** (Supabase dashboard → Authentication → Sign In / Providers). The callback URL for each provider is `https://<project-ref>.supabase.co/auth/v1/callback`.
   - Google: create an OAuth client (Web application) in Google Cloud Console, add the callback URL as a redirect URI, and paste the client ID and secret.
   - Facebook: create an app at developers.facebook.com with Facebook Login and the `email` permission, add the callback URL, and set the privacy policy URL to `https://somorastik.github.io/community-synth/privacy.html`. The data deletion instructions URL is the same page.
   - LinkedIn: create an app at linkedin.com/developers, add the product **Sign In with LinkedIn using OpenID Connect** and the callback URL. In Supabase, enable **LinkedIn (OIDC)**.
4. **URL configuration** (Authentication → URL Configuration): set the Site URL to `https://somorastik.github.io/community-synth/` and add the same URL to the redirect URLs.
5. Put the project URL and the **anon** key (Project Settings → API) into `config.js` and push. Never put the service-role key there.

The owner sees candidates, assessments and submissions in the Supabase table editor. To let a member retake the assessment, delete their row in `assessments`.
