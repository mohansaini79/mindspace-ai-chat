# Mindspace

**Developed by Mohan Saini** · Full-Stack AI Developer assignment for **Megaminds IT Services**

[Open Mindspace](https://mindspace-ai-mohan-saini.vercel.app/) · [Go to the dashboard](https://mindspace-ai-mohan-saini.vercel.app/chat) · [Check API readiness](https://mindspace-api-mohan-saini.onrender.com/api/ready)

**Time spent** Approximately 11 hours over 3 days.

Mindspace is a personal AI workspace for studying, writing and working through code. Switch the assistant's role mid-conversation, search past answers or practise explaining a project in **Viva Lab**.

## Try it in two minutes

1. Visit [the landing page](https://mindspace-ai-mohan-saini.vercel.app/). **Open dashboard** lets visitors explore the interface, pick a persona, shuffle quick prompts and draft a question. Sign in with Google to save or send it.
2. Ask Coding Expert to write a Python function. Switch to Study Tutor and ask for an explanation of the same function. Copy the formatted answer or regenerate it.
3. Rename the chat and search for a phrase from the answer. Reopen the result to check persistence.
4. Open **Viva Lab**, select the editable Mindspace brief or write your own, then answer three questions. They cover a feature, a design trade-off and a failure case. Reopen the round from history to resume. After the review, **Download notes** exports your brief, questions, answers and feedback as a text file.

## Local setup on Windows

Install [Node.js](https://nodejs.org/) 22.12+ (24 recommended) and [Python 3.12](https://www.python.org/downloads/windows/) with the Windows launcher. Open PowerShell in the extracted project directory. With an existing setup, only the last command is needed.

```powershell
py -3.12 -m venv backend\.venv
.\backend\.venv\Scripts\python.exe -m pip install -r backend\requirements-dev.txt
npm.cmd ci --prefix frontend
npm.cmd run dev
```

Open [http://localhost:5173/](http://localhost:5173/). The launcher creates missing `backend/.env` and `frontend/.env` files from the templates, generates a random signing key on first creation, and starts Vite plus Flask. Edit `backend/.env` in a second window with `notepad.exe .\backend\.env`. Saving it restarts Flask. Refresh the page when the API is ready. **Ctrl+C** stops both servers.

Vite proxies `/api` to `http://127.0.0.1:5000`. Keep the browser on `localhost:5173` for Google origin matching. Incomplete local configuration shows setup guidance. Authentication and chat require real services. Production startup fails if required settings are missing.

### Connect the three services

**MongoDB Atlas**

1. Create an [Atlas cluster](https://www.mongodb.com/docs/atlas/connect-to-database-deployment/) supporting transactions. Create a database user with read/write access to `megaminds_chat`. A standalone local MongoDB server cannot run these transactions.
2. Allow the development computer's public IP in Network Access. For production, allow the Render service's outbound IP ranges and grant its database user access to the production database.
3. Under **Connect → Drivers** copy the Python URI. Substitute the database username and percent-encoded password. Paste it into `MONGODB_URI`. Startup creates the indexes. Check `/api/ready` after saving.

**Google Identity Services**

1. In [Google Cloud](https://console.cloud.google.com/auth/clients), configure the OAuth branding, audience and test users where required. Create a **Web application** client.
2. Under **Authorized JavaScript origins**, add `http://localhost` and `http://localhost:5173`. Add the final HTTPS frontend origin for production. Origins contain no paths or trailing slash.
3. Copy the web client ID to `GOOGLE_CLIENT_ID`. The [Google JavaScript callback](https://developers.google.com/identity/gsi/web/reference/js-reference#callback) returns an ID token to React. React posts it to Flask. This popup flow needs no client secret or authorized redirect URI. Do not enter the Flask host as the redirect.

**Groq**

1. Create a key in [Groq Console](https://console.groq.com/keys). Store it only on the Flask server.
2. Pick a text generation model available to the account from [Groq models](https://console.groq.com/docs/models). The assignment default is `llama-3.3-70b-versatile` where available. This project's local integration was verified with `openai/gpt-oss-20b` because the configured account could not access that Llama model. A Llama Guard filter cannot replace a chat model.
3. Change `GROQ_MODEL` to select another compatible model. There is no automatic substitution. A failed generation leaves the draft editable.

### Environment

| Backend key | Value |
| --- | --- |
| `MONGODB_URI` | Private Atlas connection string |
| `MONGODB_DB` | `megaminds_chat` locally, `mindspace_production` in the Render blueprint |
| `GOOGLE_CLIENT_ID` | Google web client ID |
| `JWT_SECRET_KEY` | A random secret of at least 32 characters, distinct per environment |
| `JWT_EXPIRES_HOURS` | `8` by default |
| `GROQ_API_KEY` | Private Groq API key |
| `GROQ_MODEL` | A chat model the account can use |
| `FRONTEND_ORIGIN` | `http://localhost:5173` locally, exact HTTPS frontend origin in production. Additional trusted origins can be comma-separated. |

Leave both frontend settings blank locally. Use `VITE_API_URL` for the Render origin in production. `VITE_GOOGLE_CLIENT_ID` is optional because Flask provides the public client ID. If set, the two IDs must match. Vite embeds all `VITE_` variables into public assets. Keep secrets out of frontend files, Git, screenshots and support logs.

## Architecture

```mermaid
flowchart LR
  G[Google Identity Services] -->|ID token| UI[React + Tailwind]
  UI -->|HTTPS JSON + bearer JWT| API[Flask]
  API -->|Verify ID token| G
  API -->|Owner scoped reads and transactions| DB[(MongoDB Atlas)]
  API -->|System prompt + recent turns| AI[Groq]
```

- **Identity.** Flask verifies the Google credential and audience, checks the issuer and verified email, and upserts by Google subject. The app JWT contains the internal user ID. React uses session storage and clears private state on expiry or sign-out.
- **Context.** After JWT verification the chat handler looks up both chat ID and owner. It obtains a 120-second generation lease, loads up to 30 recent messages within an 84,000-byte history budget, and adds the current persona's instructions. General Assistant, Coding Expert, Study Tutor, Interview Coach and Creative Writer have separate editable prompts in `personas.py`.
- **Persistence.** Groq runs before the database transaction so a transaction retry cannot bill a second generation. The transaction checks the lease and saves both messages and metadata together. Regeneration excludes the latest assistant reply from context and replaces it in place. Deleting a chat removes its messages in one transaction.
- **Viva Lab.** The server owns the stage. A project brief starts question one. Each saved answer advances the round until stage four produces the review. Regeneration leaves the counter unchanged. A viva uses Interview Coach throughout. Text from the model never controls navigation.
- **Presentation.** Dark and light themes, a collapsible sidebar, mobile navigation, Markdown with highlighted code, copy controls and loading/error states live in React. The Markdown renderer loads on demand.

### Data model

| Collection | Main fields | Additional index |
| --- | --- | --- |
| `users` | `google_sub`, email, name, picture, created/updated timestamps | Unique Google subject |
| `conversations` | `user_id`, title, persona, created/updated timestamps, optional mode, viva step and generation lease | Owner and descending update time |
| `messages` | `conversation_id`, role, content, persona, creation time | Conversation, creation time and ID for stable ordering |

MongoDB generates ObjectIds. All timestamps are UTC. Message queries use a conversation ID selected from the authenticated user's chats. A missing or foreign chat returns the same 404 response.

### REST contract

Send JSON. Private requests require `Authorization: Bearer <token>`. The common error shape is `{"error":{"code":"...","message":"..."}}`.

| Method | Path | Behaviour |
| --- | --- | --- |
| GET | `/api/health`, `/api/ready` | Public process check and database ping |
| GET | `/api/bootstrap` | Public sign-in configuration and persona metadata |
| POST | `/api/auth/google/callback` or `/api/auth/google` | Exchange `{"credential":"<Google ID token>"}` for JWT and user |
| GET | `/api/auth/me`, `/api/personas` | Current account or persona choices |
| GET | `/api/conversations?q=term` | Search this account's titles and message text, up to 200 newest results |
| POST | `/api/conversations` | Create with `{"persona":"coding"}` or `{"mode":"viva"}` (201) |
| GET | `/api/conversations/<id>` | Conversation and ordered messages |
| PATCH | `/api/conversations/<id>` | Update title or persona |
| DELETE | `/api/conversations/<id>` | Remove the chat and its history (204) |
| POST | `/api/conversations/<id>/messages` | Send `{"content":"Explain this","persona":"study"}` |
| POST | `/api/conversations/<id>/regenerate` | Send `{}` or a persona to replace the last reply |

Titles allow 1–120 characters, messages 1–12,000 and searches up to 100. Invalid inputs return 400, invalid sessions 401, conflicts 409, oversized requests 413, provider failures 502 and unavailable storage 503.

## Project map

```text
Mindspace/
├── .env.example                  Backend template, safe to copy
├── .gitignore                    Local secrets, dependencies and build exclusions
├── README.md                     Setup, design, testing and deployment
├── package.json                  Root dev, build and test commands
├── dev.mjs                       Starts both servers and watches backend/.env
├── render.yaml                   Render Python web service blueprint
├── backend/
│   ├── requirements.txt          Application dependencies and Linux Gunicorn
│   ├── requirements-dev.txt      Production packages plus pytest and mongomock
│   ├── run.py                    Development and WSGI entry point
│   ├── app/
│   │   ├── __init__.py           App factory, CORS, JWT, indexes and health routes
│   │   ├── config.py             Environment values, limits and required fields
│   │   ├── local.py              Local setup diagnostics
│   │   ├── auth.py               Google verification and application JWT
│   │   ├── common.py             Input parsing, owner ID and JSON formatting
│   │   ├── chats.py              CRUD, search, generation lease and message routes
│   │   ├── ai.py                 Recent context and Groq completion
│   │   ├── personas.py           Persona catalogue and system prompts
│   │   ├── viva.py               Supported stages and review instructions
│   │   └── storage.py            Transactional save, replacement and deletion
│   └── tests/
│       ├── test_api.py           Isolated API, identity and failure cases
│       ├── test_atlas.py         Opt-in transaction rollback and deletion
│       └── test_live.py          Opt-in real chat, isolation and Viva Lab
└── frontend/
    ├── .env.example              Public Vite settings
    ├── .vercelignore             Exclusions for CLI uploads
    ├── index.html                HTML shell and application entry
    ├── mark.svg                  Brand mark
    ├── package.json              Client dependencies and scripts
    ├── package-lock.json         Reproducible npm install
    ├── vite.config.js            React, Tailwind, API proxy and test environment
    ├── vercel.json               SPA fallback for direct /chat visits
    ├── src/
    │   ├── main.jsx              React mount
    │   ├── App.jsx               Routes, session, theme and draft handoff
    │   ├── Landing.jsx           Homepage and sign-in entry
    │   ├── Auth.jsx              Google button and authentication dialog
    │   ├── Workspace.jsx         Composer, conversation state and actions
    │   ├── Sidebar.jsx           History, search and conversation controls
    │   ├── Messages.jsx          Markdown, code, copy and regenerate
    │   ├── VivaLab.jsx           Practice UI, progress and text export
    │   ├── api.js                JSON requests, timeouts and errors
    │   ├── prompts.js            Editable suggestions and matching personas
    │   ├── index.css             Theme tokens and responsive dashboard
    │   ├── landing.css           Hero artwork, typography and credit
    │   └── viva.css              Practice layout and progress controls
    └── tests/
        ├── setup.js              DOM support and test cleanup
        └── workspace.test.jsx    User interactions and network contracts
```

## Testing

Run from the repository root with development dependencies installed.

```powershell
npm.cmd test
npm.cmd run build
Invoke-RestMethod 'http://localhost:5173/api/ready'
Invoke-RestMethod 'http://localhost:5173/api/bootstrap' | Select-Object ready, personas
```

The last two commands require the running app. The default suite uses isolated test doubles and skips the two external tests. It checks invalid credentials, authorization, validation, context, lease conflicts, failure handling, navigation, expiration, code formatting, copy, regeneration, history and Viva Lab. The production build is in `frontend/dist`.

### Optional Atlas and Groq tests

Run only with a dedicated test Atlas connection that permits creating and dropping temporary databases. These tests create random `mst_…` and `msc_…` databases and remove those databases in cleanup. The live chat test makes seven billable Groq requests using the configured model. It supplies a test identity to the verifier in the test process only. It cannot verify a real browser's Google consent flow.

```powershell
Push-Location backend
try {
    $env:TEST_MONGODB_URI = Read-Host 'Test Atlas URI' -MaskInput
    $env:RUN_LIVE_CHAT = '1'
    .\.venv\Scripts\python.exe -m pytest -q tests/test_atlas.py tests/test_live.py
} finally {
    Remove-Item Env:TEST_MONGODB_URI, Env:RUN_LIVE_CHAT -ErrorAction SilentlyContinue
    Pop-Location
}
```

Use PowerShell 7.1+ for `-MaskInput`. Leave `RUN_LIVE_CHAT` unset to run only the transaction check. The Google client ID and Groq settings must be configured for the chat check.

### Manual acceptance checks

- Sign in with an allowed Google account. Reload, reopen the chat and try the two-minute walkthrough.
- Confirm another account cannot see or retrieve the first account's chat. Verify sign-out clears private state and an expired token prompts sign-in.
- Try a phone-width window, open and close the sidebar, toggle themes and use Shift+Enter for a new line. Confirm a failed request leaves the message available to edit.
- Resume a viva from history, regenerate a question and check the question number is unchanged. Finish the round, download the notes and verify all three answers. Delete the test conversations.

## Deployment

Use a Git repository that the hosting providers can read. Commit the example files only. Do not upload local secrets or the virtual environment.

### Render API

1. Import `render.yaml` as a [Render Blueprint](https://render.com/docs/blueprint-spec) or create a [Python web service](https://render.com/docs/deploy-flask) with root directory `backend` and health check `/api/ready`.
2. Set the environment values from the table. The blueprint generates a new JWT secret. Set `GROQ_MODEL` explicitly. Supply the final Vercel production origin for `FRONTEND_ORIGIN`. If the domain is pending, start with the local development origin and update it before testing production.
3. Add the service's [outbound addresses](https://render.com/docs/outbound-ip-addresses) to Atlas Network Access. Verify the database user can access `MONGODB_DB`. Check that both `/api/health` and `/api/ready` return 200.
4. When configuring manually, use the following build and start commands respectively.

```sh
pip install -r requirements.txt
gunicorn run:app --bind 0.0.0.0:$PORT --workers 1 --threads 4 --timeout 120
```

### Vercel frontend

1. Import the repository in [Vercel](https://vercel.com/docs/frameworks/frontend/vite). Select `frontend` as root, Vite as framework, `npm ci` for install, `npm run build` for build and `dist` as output.
2. Set `VITE_API_URL` to the Render HTTPS origin without `/api` or a trailing slash. Deploy again if a build-time variable changes. A production build without this setting is a clearly labelled dashboard preview. Drafts remain in the browser and there are no API requests.
3. Set the exact production origin in both Google authorized JavaScript origins and Render's `FRONTEND_ORIGIN`. Verify the homepage, direct `/chat` navigation, sign-in, history and a real model response using the deployed URLs.

### Troubleshooting and limits

| Symptom | Check |
| --- | --- |
| Connection refused | Keep `npm.cmd run dev` running and check that ports 5173 and 5000 are available. |
| Setup screen or 503 | Check backend settings, database credentials, Atlas network access and readiness. |
| Google origin error | Compare the browser origin with the Google web client and confirm that the test account is permitted. |
| AI 502 | Check Groq access, quota and model ID. An unavailable model does not save a partial exchange. |
| CORS or wrong API host | Match the production origin on Flask, then verify the Vercel build used the correct API origin. |

The free service may take time to wake. History search uses an escaped substring query and is intended for modest histories. JWTs expire without a refresh or server-side revocation list. Session storage is accessible to page scripts. Before opening access to a large audience, set provider budgets, add per-account rate limits, monitor failures and plan pagination, backups and session revocation.
