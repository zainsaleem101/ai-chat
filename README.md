# Support AI Agent

## Run locally

Start MongoDB first, then use terminals from the project directory:

1. Start the API and text-chat server:

   ```sh
   cd server
   npm run dev
   ```

   On startup, the API logs whether MongoDB connected successfully. Set
   `MONGODB_URI` in `server/.env`, for example
   `mongodb://127.0.0.1:27017/ai-chat`.

2. Seed the fixed demo customer and support team:

   ```powershell
   Invoke-RestMethod -Method Post -Uri http://localhost:4000/api/demo-customer/seed
   ```

3. Start the web client:

   ```sh
   cd client
   npm run dev
   ```

The server needs `LIVEKIT_URL`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET` in
`server/.env`. Use credentials for the same LiveKit project that provides the
agent worker and LiveKit Inference. The browser requests a unique room and the
server explicitly dispatches `support-voice-agent` to it.
Copy `server/.env.example` to `server/.env` and replace the placeholders with
your own development values. Never commit the populated file.

The seed endpoint idempotently creates/updates `Alex Morgan` (Pro tier, active
contract/account) and two fictional support representatives. It accepts no
user-supplied profile data. On each app start, the UI loads this fixed demo
profile and presents the session as signed in; the agent loads it when a room
starts and uses the customer's first name in greetings. This is a shared demo
identity loaded from `GET /api/demo-customer/me`, not real authentication. In
`NODE_ENV=production` the seed endpoint is disabled unless
`ENABLE_DEMO_SEED_API=true`; do not expose it publicly.

When the agent cannot resolve a policy question, or the customer explicitly
asks for a human supporter, it creates an idempotent MongoDB ticket in `pending`
status and assigns an active demo supporter with the lightest relevant queue.
The ticket is stored and assigned, but this demo does not email the supporter
or connect to an external helpdesk.

Typed messages are sent to the LiveKit agent over the `lk.chat` text stream, and
the agent's replies are displayed from its `lk.transcription` stream. Starting a
voice call enables microphone and audio output in that same room, so text and
voice share one agent session and conversation history. Agent replies require a
separately hosted worker, which is currently disabled.

The demo LiveKit token endpoint validates requests and is rate-limited, but it
does not authenticate users. Do not expose it publicly without adding session
authorization and abuse controls.

## Guarded workflow and observability

Account-specific and refund-simulation requests use a demo-only identity
check, followed by account, subscription-tier, and customer-rank checks. A
server-enforced workflow runs these stages in order: verify identity, check
entitlement, retrieve policy, then perform an allowed action. Policy chunks are
filtered for both the customer's subscription tier (`free`, `pro`, or
`enterprise`) and loyalty rank (`standard`, `silver`, or `gold`), with shared
policy chunks available to all users.

The mock refund limit is the lower of the tier limit (Free: none, Pro: $25,
Enterprise: $50) and rank limit (Standard: $10, Silver: $25, Gold: $50).
Refunds also require an active account and contract plus matching tier, rank,
and refund-policy evidence. A successful request writes an idempotent audit
record in `demo_mock_actions`; it never moves money or changes an order.
Explicit tier/rank update requests can update those fields on the fictional
MongoDB demo profile after identity, active contract, and policy checks. They
do not create a contract, charge money, or grant real benefits. Name and email
are not editable through this action.

A failed identity, entitlement, or policy check blocks the action or creates
a pending support ticket.
Policy retrieval retries transient read errors up to three times; if it still
fails, the agent escalates instead of inventing an answer.

The **Observability** drawer shows actual workflow events, retrieved policy
sections/scores, first visible reply time, model latency/usage, and agent
errors for the active room. Cost stays unavailable until rate values are
configured using the units shown in `server/.env.example`; rates are not
hard-coded because provider pricing can change.

After adding or changing tier/rank policy documents, re-index the policy corpus
with `npm run ingest:policies` from `server/`. The command ensures Qdrant's
tier and rank indexes exist and safely upserts the fictional policy chunks.
The retrieval threshold is configurable with `POLICY_SCORE_THRESHOLD`
(default `0.35`); treat that as a starting value and tune it against a
representative set of supported and out-of-scope questions.

## Fictional policy demo

The sample policy corpus in `server/data/policies/temu-demo-policies.md` is
invented for this demo and is not official Temu policy. Set
`QDRANT_CLUSTER_ENDPOINT` and `QDRANT_API_KEY` in `server/.env`, and enable
Qdrant Cloud Inference with `sentence-transformers/all-minilm-l6-v2` for the
cluster. From `server`, run `npm run ingest:policies` once before starting the
agent worker. The worker then exposes the `search_policy` tool to both typed
and voice turns. No embedding-provider key is needed for this Qdrant Cloud
Inference setup.

An idle LiveKit session closes after one minute without a sent message or
detected user speech. The next message or voice call connects to a new session.

## Quality checks

Run the client checks with `npm run build` and `npm run lint` from `client/`.
Run `npm run typecheck` and `npm test` from `server/`.
The regular CI workflow runs these checks.
Live browser tests are opt-in: set `PLAYWRIGHT_BASE_URL` to a staging
deployment and run `npm run test:e2e` from `client/`. The tests make real
LiveKit, inference, MongoDB, and Qdrant requests, so they are not part of the
default CI run.

## Vercel deployment

The client can be deployed as a Vite static site with the Vercel project root
set to `client`, build command `npm run build`, and output directory `dist`.
Set `VITE_SERVER_URL` to the deployed API origin.

Deploy the server project with its root set to `server`. Its Express entrypoint
exports the app for Vercel Functions. The Vercel configuration deploys only the
API; it does not start the LiveKit agent worker. Agent-backed conversations
will not respond until the worker is started separately.

Configure `MONGODB_URI`, `LIVEKIT_URL`, `LIVEKIT_API_KEY`,
`LIVEKIT_API_SECRET`, `QDRANT_CLUSTER_ENDPOINT`, `QDRANT_API_KEY`, and
`CLIENT_ORIGIN` in the server Vercel project. Install dev dependencies for the
server build (`npm ci --include=dev`); the Vercel configuration does this so
TypeScript's Node types are available. Seed the demo customer and ingest the
policy corpus before serving production conversations. Do not leave the
unauthenticated demo seed endpoint enabled publicly.

## Render backend deployment

Create a Render **Web Service** with the repository root directory set to
`server`. Use `npm ci --include=dev` as the build command and `npm start` as
the start command. `npm start` launches the Express API, which binds to
`0.0.0.0` and uses Render's `PORT`.

Only the API server is configured to run from this repository. The LiveKit
worker is not started by this Web Service.

Set `MONGODB_URI`, `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`,
`QDRANT_CLUSTER_ENDPOINT`, `QDRANT_API_KEY`, and `CLIENT_ORIGIN` in Render's
environment settings. Set `CLIENT_ORIGIN` to the deployed frontend origin.
Do not set the local `PORT=4000` value in Render; let Render provide `PORT`.

## Render agent deployment

Deploy the agent as a separate Render **Background Worker**, not as part of the
API Web Service. Use the same repository with root directory `server`, build
command `npm ci --include=dev`, and start command `npm run start:agent`. The
worker does not serve HTTP, so it needs no `PORT`.

Configure `MONGODB_URI`, `LIVEKIT_URL`, `LIVEKIT_API_KEY`,
`LIVEKIT_API_SECRET`, `QDRANT_CLUSTER_ENDPOINT`, and `QDRANT_API_KEY` on the
worker. The previous worker logs show it exceeded 512 MiB; choose a plan with
at least 1 GiB of RAM and monitor usage. Keep the API Web Service running
separately with its own `npm start` command.
