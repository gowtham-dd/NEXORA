# NEXORA setup: login, phone calls, deployment

## 1. Login with Supabase (recommended)

Supabase gives you hosted sign-up, sign-in, email confirmation and Google login, **and** a Postgres database you can
use as NEXORA's platform DB. Without it, NEXORA falls back to its own email/password accounts, so local dev works
with no setup.

1. Create a free project at <https://supabase.com> → **New project** (pick the Mumbai region).
2. **Project Settings → API**: copy the **Project URL** and the **anon / publishable key**.
3. Frontend, `frontend/.env.local`:
   ```
   NEXT_PUBLIC_API_URL=http://localhost:8000
   NEXT_PUBLIC_SUPABASE_URL=https://<your-ref>.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon or publishable key>
   ```
4. Backend, `backend/.env`:
   ```
   SUPABASE_URL=https://<your-ref>.supabase.co
   ```
   The backend checks each token's signature against the project's public keys (JWKS), so no secret is needed.
   Older projects that still use the shared JWT secret should also set `SUPABASE_JWT_SECRET`.
5. **Authentication → URL Configuration**: set *Site URL* to your frontend URL and add `http://localhost:3000/app`
   (and your production `/app` URL) to *Redirect URLs*.
6. Sign-in options on `/login`:
   - **Email + password** and **"Email me a sign-in link"** (magic link): work with no extra setup.
   - **GitHub** (easiest social login): GitHub → Settings → Developer settings → OAuth Apps → New, with callback
     `https://<your-ref>.supabase.co/auth/v1/callback`; paste its Client ID/secret into Supabase →
     **Authentication → Providers → GitHub**; then set `NEXT_PUBLIC_SUPABASE_GITHUB=true` and rebuild the frontend.
   - **Google**: create an OAuth client (Web application) in Google Cloud Console → APIs & Services → Credentials,
     same callback URL; paste it into Supabase → Providers → Google; set `NEXT_PUBLIC_SUPABASE_GOOGLE=true`, rebuild.
7. Optional, for production: use Supabase Postgres as the platform DB:
   **Project Settings → Database → Connection string (URI)** →
   `PLATFORM_DATABASE_URL=postgresql+psycopg://postgres:<password>@db.<ref>.supabase.co:5432/postgres`

How it fits together: the browser signs in with Supabase and sends the access token to the API. The API checks the
token and, on a user's first sign-in, creates their workspace from the business name entered at sign-up.

### Emails: sign-up confirmation, magic link, password reset

The site uses Supabase Auth for every account email. The flows:
- **Forgot password:** `/login` → *Forgot password?* → email → link opens `/reset-password` → new password
  (8+ chars, upper + lower case, a number) → signed in. Links work once and expire after 1 hour; an expired or
  reused link shows *Link not valid* with a button to send a new one. The confirmation never reveals whether
  an account exists for that email.
- **Change password while signed in:** key icon in the console header → `/reset-password`.

Supabase setup (Authentication):
1. **URL Configuration → Redirect URLs** must contain, for every place the site runs:
   `https://<your-site>/app`, `https://<your-site>/reset-password` (and the `http://localhost:3000/...` pair for dev).
   Supabase silently falls back to the Site URL if a redirect isn't listed.
2. **Emails → SMTP Settings → custom SMTP (needed for real users).** Supabase's built-in sender is only for
   testing: it delivers **only to members of your Supabase organization** and allows **2 emails per hour**.
   Easiest free options:
   - **Gmail**: turn on 2-step verification, create an *App password* (Google Account → Security → App passwords),
     then host `smtp.gmail.com`, port `587`, user = your Gmail address, password = the 16-character app password,
     sender = the same Gmail address. About 500 emails/day.
   - **Resend / Brevo**: free tiers, better deliverability, need a domain you can add DNS records to.
   After saving, raise **Rate Limits → Emails sent per hour** (e.g. 30).
3. Optional: **Emails → Templates → Reset Password**, edit the subject/text (keep `{{ .ConfirmationURL }}`).

## 2. Live phone call test

The voice model that works with this project's Google Cloud project is **`gemini-live-2.5-flash` on Vertex AI**
(already set in `backend/.env`). Text chat works end to end. A real phone call needs these Twilio fixes first:

1. **Twilio Console → Billing**: the account is a *Trial* with a **$0.00** balance. Add credit (or upgrade).
2. **Phone Numbers → Buy a number** with Voice capability, then put it in `TWILIO_FROM_NUMBER`.
   The number currently in `.env` is not on this account.
3. Trial accounts can only call verified numbers: **Phone Numbers → Verified Caller IDs → Add** `+919489202553`
   and enter the code you receive.
4. **Voice → Settings → Geo permissions**: enable **India**.
5. Start the API and a public HTTPS tunnel to it:
   ```powershell
   cd backend
   .venv\Scripts\python -m uvicorn app.main:app --port 8000
   # second terminal (either one):
   cloudflared tunnel --url http://localhost:8000      # winget install Cloudflare.cloudflared
   ngrok http 8000                                      # winget install ngrok.ngrok
   ```
   Put the printed `https://…` URL in `PUBLIC_BASE_URL` in `backend/.env`, then restart the API.
6. Place the call (third terminal):
   ```powershell
   cd backend
   .venv\Scripts\python scripts\demo_call.py --to +919489202553
   ```
   This sets up the Sea Breeze hotel demo agent (guest #1 gets your number, so you are a *verified caller*) and
   asks Twilio to ring you. Pick up, wait for the greeting, then ask *"What's the status of my booking RSV-3001?"*.
   You can also use `POST /twilio/test-call` from the API docs once you are signed in.

If something fails, the API log shows the reason: a Twilio error code, `Media stream rejected`, or a Gemini error.

## 3. Deploying: Render (API) + Vercel (website)

No config files are needed; everything is set in the two dashboards. Tested locally in production mode: a fresh
`pip install -r requirements.txt`, startup refusal with unsafe settings, hidden `/docs`, blocked private DB hosts,
Vertex AI with the key supplied as an environment variable.

### 3a. Backend on Render
1. Render → **New → Web Service** → connect the GitHub repo `NEXORA`.
2. **Root Directory** `backend` · **Runtime** Python 3 · **Build Command** `pip install -r requirements.txt` ·
   **Start Command** `uvicorn app.main:app --host 0.0.0.0 --port $PORT --proxy-headers --forwarded-allow-ips='*'`
   (or choose **Docker**; `backend/Dockerfile` does the same).
3. **Health Check Path** `/health`. Instance type: the free one sleeps after 15 min idle (first call then takes ~1 min);
   use *Starter* for the live demo day so phone calls are answered instantly.
4. **Environment** (Render → Environment). Copy from your `backend/.env`, then change the marked ones:

| Key | Value |
|---|---|
| `PYTHON_VERSION` | `3.12.8` |
| `APP_ENV` | `production` |
| `JWT_SECRET`, `FERNET_KEY` | the values in your `.env` (keep `FERNET_KEY` identical, or saved DB connections can't be decrypted) |
| `JWT_EXPIRY_MINUTES` | `480` |
| `PLATFORM_DATABASE_URL` | your Supabase pooler URL from `.env` |
| `SUPABASE_URL` | `https://fwybketygzqwdqsuenqf.supabase.co` |
| `PUBLIC_BASE_URL` | **your Render URL**, e.g. `https://nexora-api.onrender.com` |
| `CORS_ORIGINS` | **your Vercel URL**, e.g. `https://nexora.vercel.app` (no localhost) |
| `LLM_BACKEND`, `VERTEX_PROJECT`, `VERTEX_LOCATION`, `GEMINI_MODEL`, `GEMINI_LIVE_MODEL`, `GEMINI_VOICE`, `GEMINI_API_KEYS` | from `.env` |
| `GOOGLE_APPLICATION_CREDENTIALS_JSON` | contents of your service-account `.json` file (paste the JSON, or its base64). Do **not** set `GOOGLE_APPLICATION_CREDENTIALS` |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`, `TEST_CALL_ALLOWED_NUMBERS` | from `.env` |
| `ALLOW_UNSAFE_DEMO` | `false` |

   If anything is unsafe, the service refuses to start and the Render log lists exactly what to fix.
5. Deploy, then open `https://<render-url>/health` → `{"ok": true, ...}`.

### 3b. Website on Vercel
1. Vercel → **Add New → Project** → import the repo → **Root Directory** `frontend` (framework: Next.js, defaults are fine).
2. **Environment Variables** (Production):
   `NEXT_PUBLIC_API_URL` = your Render URL · `NEXT_PUBLIC_SUPABASE_URL` = `https://fwybketygzqwdqsuenqf.supabase.co` ·
   `NEXT_PUBLIC_SUPABASE_ANON_KEY` = your publishable key · `NEXT_PUBLIC_SITE_URL` = your main Vercel URL
   (every other Vercel address redirects there, so users never end up with two separate logins) · `NEXT_PUBLIC_SUPABASE_GOOGLE` / `_GITHUB` = `false` (or `true` once enabled).
   These are baked in at build time: **redeploy** after changing them.
3. Deploy, then put the Vercel URL into Render's `CORS_ORIGINS` and Supabase → Authentication → URL Configuration
   (Site URL = Vercel URL, Redirect URLs += `https://<vercel-url>/app`).

### 3c. After both are live
- Twilio: Voice agent page → assign your number (sets its webhook to `https://<render-url>/twilio/voice`).
- The hosted service accepts only **PostgreSQL / MongoDB** customer databases (SQLite files and private hosts are
  blocked). For the demo, load the hotel data into a free hosted Postgres (Neon, or a second Supabase project) with
  `demo_dbs/seed_hotel.py <postgres-url>` and connect it with the read-only user it creates.

### Security model (what is protected, and how)
- **Secrets** live only in `.env` files (git-ignored) and the Render/Vercel dashboards; git history was scanned clean.
  The browser only ever sees public values (`NEXT_PUBLIC_*`, Supabase *publishable* key).
- **Sessions:** Supabase JWTs (ES256, checked against the project's public keys, auto-refreshed) or local HS256 tokens
  with issuer/audience/type/expiry (8 h). Expired sessions return 401 → the site signs out and shows "session expired".
- **Customer databases:** read-only users only; passwords encrypted with Fernet; private/internal hosts and server
  files blocked in production; errors never echo connection passwords.
- **Cost abuse:** per-IP rate limits on login, chat, discovery, tool generation and test calls; per-tenant AI credit
  limit; test calls only to `TEST_CALL_ALLOWED_NUMBERS`; Twilio webhooks verified by signature; voice streams only for
  a call announced in the last 2 minutes, once.
- **Browser:** strict security headers and CSP on the site (scripts only from itself, network only to the API and
  Supabase); API sends `nosniff`, `DENY` framing, HSTS in production; `/docs` hidden in production.

## 4. Checks before a release

```powershell
cd backend;  .venv\Scripts\pip install -r requirements-dev.txt; .venv\Scripts\python -m pytest -q   # 39 tests, no network
cd frontend; npx tsc --noEmit; npx eslint app components lib; npx next build
```
