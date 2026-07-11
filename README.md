# QuestForge

A web platform for building and publishing browser-based educational games — for **any** subject: mathematics, science, medicine, history, language learning, test preparation, professional and continuing education. A single creator authors questions inside a game structure (chapters → quests → activities), publishes immutable game versions, and shares them with learners through a hosted link or an iframe embed. Learners play anonymously in the browser; the creator reviews results per question and per session.

> **Status:** Phases 1–6 complete plus **battle mode** — the full create → publish → play → results loop with **nine question types** (including click-the-image **hotspot** and pin **labeling**), question banks, images, **video/audio/caption uploads**, **video lessons with timestamped checkpoint questions**, Markdown + LaTeX, import/export, a **visual outline editor**, a **quest-based runtime** (map, configurable encounters, hints, XP, retries with answer secrecy, levels, focus mode), **full customization** (theme overrides, visual quest-map editor), **publishing hardening** (password/access-code protection, scheduling, embed allow-list CSP, offline zip export), and **turn-based battles**: quests as monster encounters with HP bars, an original creature roster, streak-earned assist powers (50/50, Shield, Skip), and boss fights — never punitive, never score-affecting. Covered by unit, integration, and e2e tests. See [Roadmap](#roadmap). "QuestForge" is a working title; branding is a single string swap.

## Quickstart

Prerequisites: **Node 20+**, **pnpm 9+**, **Docker** (with Compose).

```bash
# 1. Environment
cp .env.example .env
# Edit .env: set AUTH_SECRET (openssl rand -base64 32) and SEED_CREATOR_PASSWORD

# 2. Infrastructure (Postgres 17, MinIO, Mailpit — all with healthchecks)
docker compose up -d --wait

# 3. Install, migrate, seed
pnpm install
pnpm db:migrate     # applies migrations (dev mode)
pnpm db:seed        # creator account + demo draft game

# 4. Run
pnpm dev            # http://localhost:3000
```

Sign in with `SEED_CREATOR_EMAIL` / `SEED_CREATOR_PASSWORD` from your `.env` (defaults: `creator@questforge.dev`; if you left the password empty, the seed printed a generated one).

### The five-minute tour

1. **Dashboard** → *New game* → title, subject, audience, theme. The seeded **Orbit Lab** game shows every question type already published — and its first quest opens with a **video lesson** that pauses at timestamped checkpoints to ask questions before resuming.
2. In the builder, *Add question* → pick a type: **multiple choice, multiple select, true/false, numeric (± tolerance), short text, ordering, matching, hotspot (click the image), or labeling (place pins)**. Stems and explanations support **Markdown and LaTeX** (`$CO_2$`); any question can carry an **image** (alt text required) or an **audio clip** (transcript required, uploaded once and reused everywhere).
3. The **Outline** panel structures the game: add/rename/reorder chapters and quests (drag-and-drop, keyboard-accessible), move questions between quests, and open **Quest settings** to set XP, how many questions each learner is asked (random subset per session), how many correct answers clear the quest early — early clearing never blocks anyone; answering everything always completes a quest — and an optional **video lesson** (upload the video + WebVTT captions + transcript, then drop checkpoints that bind a timestamp to one of the quest's questions).
4. **Battle mode** (Game mechanics panel) turns the game into an action experience built on a real-time 3D engine (Three.js): you **walk your wizard around a 3D island overworld** (WASD/arrows or tap-to-walk) and step up to a guardian creature to start its battle — or use the accessible fast-travel list. In battle, a correct answer **charges your strike**: your hero crackles with energy until you press **⚡ Attack!** (or six seconds pass), then the lunge lands with particles, camera shake, a damage number, and the enemy's hit animation. Answer fast for a **CRITICAL HIT** — bigger impact and double streak-charge toward **power tokens** (50/50, Shield, Skip); slow answers still do full damage. Wrong answers trigger a harmless strike-back — battles can never be lost (enemy HP *is* the quest's clear condition). Mark a quest's enemy as a **boss** to play an intro cinematic when one is installed (`public/videos`, optional — the game is identical without them). Original synthesized sound effects are one 🔊 tap away (off by default). Enemies come from an eight-creature roster of animated Quaternius models (CC0) or custom uploaded art; no WebGL or reduced motion gets the equivalent 2D presentation with identical mechanics.
5. *From bank* reuses questions across games; the **Question banks** section manages your library — search, filter, edit, duplicate, archive, **import/export (CSV/JSON with templates)**.
6. *Preview* plays the draft exactly as a learner will see it (responses aren't saved).
7. *Publish* → validation runs (including encounter sanity checks), an immutable version is compiled, and you get a **share link** plus an **iframe embed code**.
8. **Access & embedding** (below the publish panel) controls entry to the live game — instantly, no republish: keep it **public**, require a **password**, or hand out a short **access code** (regenerate anytime to lock out old codes); add an **availability window** (opens/closes); restrict which sites may **embed** the game (enforced with a CSP `frame-ancestors` header).
9. **Download offline package** produces a zip with a single-file `player.html`: all questions, images, hints, and grading (same rules as live, including partial credit) with zero network access — for practice on machines without internet. It necessarily contains the answer key, so treat it as practice material.
10. Open the share link in a private window: learners see a quest map (multi-quest games), clear quests for XP, reveal hints, and finish on a completion screen. Progress and random subsets are stable across refreshes.
11. Back in the builder: *Results* shows sessions, completion rate, per-question correct rates, hint usage, and the most common wrong answer.
12. Edit anything — the live game is untouched until you *Publish new version*. Roll back to any earlier version from the publish panel.

## Commands

| Command | What it does |
|---|---|
| `pnpm dev` | Dev server on :3000 |
| `pnpm build` / `pnpm start` | Production build / serve |
| `pnpm lint` / `pnpm typecheck` | ESLint / `tsc --noEmit` (strict, `noUncheckedIndexedAccess`) |
| `pnpm db:migrate` | Create/apply migrations (development) |
| `pnpm db:deploy` | Apply migrations (production/CI) |
| `pnpm db:seed` | Seed creator + demo game (idempotent) |
| `pnpm db:studio` | Prisma Studio |
| `pnpm test` | Unit tests (Vitest, no DB) |
| `pnpm test:int` | Integration tests (Vitest against `questforge_test` DB) |
| `pnpm test:e2e` | Playwright: full creator→learner→results loop against a production build |

## Architecture

**Stack:** Next.js 16 (App Router) · React 19 · TypeScript strict · PostgreSQL 17 + Prisma 7 (driver adapter) · Auth.js v5 (credentials, JWT sessions, argon2id) · Tailwind v4 + shadcn/ui (Base UI) · Zod 4 · React Hook Form · Vitest 4 · Playwright.

```
src/
  modules/
    auth/         Creator sign-in, argon2id hashing, requireCreator() guards
    games/        Game CRUD, structure (chapters/quests/activities), themes
    questions/    Question content schemas (Zod discriminated union), authoring
    publishing/   Publish validation → snapshot compiler → immutable GameVersions
    runtime/      Learner sessions, player-safe projection, grading, REST API
    analytics/    Per-game and per-question result aggregation
    media/        Private image storage: uploads, library picker, signed URLs
  lib/            prisma singleton, env validation, errors, slug/hash/id utils
  app/            Thin routes: (auth) login · (creator) dashboard/builder/results
                  · (play) /play/[slug] + /preview/[gameId] · /api/play/* + health
```

### Load-bearing decisions

- **Publish = compile an immutable snapshot.** Publishing validates the draft, then compiles structure + questions into a self-contained JSON `GameDefinition` stored on a `GameVersion` row. The learner runtime reads **only** snapshots — never draft tables. This yields edit-without-touching-live, instant rollback, and a future static-export format for free.
- **Responses pin the exact question version.** Question edits cut a new `QuestionVersion` (content-hash-gated, so no-op republish reuses versions); every `QuestionResponse` references the version the learner actually saw. Analytics stay truthful across edits.
- **The browser never receives answers.** The runtime serializes a `PlayerGameView` projection with `correctOptionId`/explanations stripped; grading is server-side only. A unit test greps serialized output as insurance.
- **Creator writes via Server Actions; learner runtime via REST.** Actions are Zod-validated and call `requireCreator()` individually (the route proxy is a UX-only cookie check — never authorization). The runtime API is plain HTTP so embeds and anonymous contexts work.
- **Idempotent submissions.** Client-generated UUID per attempt; DB unique constraints `(sessionId, idempotencyKey)` and `(sessionId, activityNodeId)`; insert-then-catch (never check-then-insert), so retries and double-clicks can't double-score. Verified under concurrency in integration tests.
- **Subject-agnostic by construction.** Subject/audience are free text; themes and terminology (what XP is called, etc.) are per-game presets in a code-side registry — adding one never needs a migration.
- **One content pipeline for every question type.** Each type contributes a Zod union member (stored content), an author payload (form shape), a grading function with an answer-reveal payload, and a player-safe projection. Ordering/matching ALWAYS ship shuffled with independent ids, so the payload can't leak answers even in devtools.
- **Media is private by default.** Uploads land in a private bucket; every read uses a short-lived signed URL (verified: unsigned access is 403). Snapshots store asset ids, and URLs are resolved at serve time.
- **Encounters plan per session, never dead-end.** Each session gets a stored activity plan (seeded by the session id: random subsets stay stable across refreshes; answers outside the plan are rejected). A quest clears early at `requiredCorrect`, but answering every planned question always clears it — no punishment loops. XP is granted exactly once, on the satisfying answer.
- **Battle mode is a projection, not a second game engine.** Enemy HP is derived from `QuestState` (`hp === 0` exactly when the quest is satisfied), so the battle can never disagree with quest-clear logic and can never be lost. Power tokens are recomputed server-side from response history (streaks of first-attempt corrects) — the client can't assert tokens; spends are DB-unique rows (idempotent replay, one power per question) just like answer submissions. Powers assist (eliminate wrong options, grant a retry, defer a question) but never change scoring: only attempt 1 scores, with or without powers. 50/50 returns only a strict subset of wrong option ids — the correct answer still never leaves the server.
- **Access control is live state, enforced in services.** Password/access-code unlocks exchange the secret for a slug-scoped, HMAC-signed, 12-hour cookie; the play page AND the session API verify it independently (`decideAccess`), so hiding the UI is never the security boundary. Availability windows gate entry only — in-flight sessions may finish. Wrong password and wrong code return the same shape (no oracle).
- **The offline export duplicates grading deliberately — with a parity contract.** `player.html` ships a dependency-free grader; a unit suite runs identical cases through it and the live grader and fails on any divergence, so the two can't drift silently.

### Learner data flow

```
POST /api/play/[slug]/unlock            exchange password/access code for a signed
                                        12h access cookie (protected games only)
POST /api/play/[slug]/sessions          start (anonymous learner cookie, display name)
GET  /api/play/sessions/[id]            resume state after refresh
POST /api/play/sessions/[id]/responses  idempotent answer submission (transaction:
                                        response insert → score/xp/progress → completion)
GET  /api/games/[gameId]/export         creator-only offline zip (player.html + README)
```

Anonymous learners get a long-lived `qf_learner` cookie for continuity; inside third-party iframes (where cookies may be blocked) possession of the unguessable session id carries the session instead.

## Testing

- **Unit** (`tests/unit`): grading, publish validation, snapshot compiler determinism, content schemas, player-view answer-leak check, slug/hash utilities. No DB.
- **Integration** (`tests/integration`): real Postgres (`questforge_test`, created by `docker/postgres-init.sql`). Publish flow, full play flow with scoring/XP/completion/analytics, idempotency (replay, conflict, concurrent duplicates), republish versioning + rollback, authorization denials. Serial, truncate-between-tests.
- **E2E** (`tests/e2e`): Playwright drives a production build through the entire loop — sign in, create game, author a question, publish, play the share link in a fresh anonymous browser context, verify feedback/completion, verify creator results.

CI shape: `docker compose up -d --wait` → `pnpm db:deploy` → `pnpm lint && pnpm typecheck && pnpm test && pnpm test:int && pnpm test:e2e`.

## Deployment

The app is a standard Next.js server: any Docker-capable host (or Node host) + PostgreSQL. No vendor lock-in.

1. Provision PostgreSQL and (from Phase 2) S3-compatible storage.
2. Set env vars from `.env.example` (`DATABASE_URL`, `AUTH_SECRET`, `APP_URL` = your public URL).
3. `pnpm build`, run `pnpm db:deploy` on release, serve with `pnpm start`.
4. Health check: `GET /api/health` (verifies DB connectivity).
5. Back up Postgres (e.g. `pg_dump`) — all game content, versions, and responses live there. Media (Phase 2+) lives in object storage.

## Security notes

- argon2id password hashing (OWASP parameters) for the creator account AND game passwords; JWT sessions via Auth.js v5.
- Authorization is enforced in services (`requireCreator()` + per-row ownership checks), not middleware; the proxy is navigation UX plus a per-game CSP `frame-ancestors` header on /play.
- Game access tokens are HMAC-SHA256 signed (constant-time compare), slug-scoped, 12-hour expiry, httpOnly.
- All inputs are Zod-validated at every boundary (actions, REST, JSONB reads).
- Correct answers and explanations never leave the server before grading — except in the creator's explicit offline export, which says so on the tin.
- Reward/score writes are transactional and idempotent by DB constraint.
- Audit log records creator actions (create/update/publish/rollback/delete/access changes).

## Known limitations (deliberate, per phase plan)

- Anonymous learners only — access codes, learner accounts, cohorts arrive in Phase 7 (schema already accommodates them).
- CSV import/export covers the five "flat" types; ordering/matching travel via JSON only. QTI is future work.
- Images upload as-is (no server-side compression/thumbnails yet). Video, audio, and captions now upload through the same signed-URL pipeline (Phase 6).
- Question tags are stored and imported but have no editor UI yet; tag-based filtering lands with mastery tracking.
- No email verification/reset yet (Mailpit provisioned; seeded creator is pre-verified).
- Video lessons play as a per-quest pre-roll with timestamped checkpoints; targeted remediation media after a *wrong* answer is still future work (retries exist today via per-question attempt limits and first-attempt scoring).
- Achievements/badges, collectible items, and avatar customization are the next mechanics batch; streaks/daily challenges need learner accounts (Phase 7).
- No rate limiting yet (Phase 9) — relevant to the unlock endpoint: access codes are 6 chars from a 31-char alphabet (~900M combinations), fine for classroom use, not for secrets.
- The offline export renders rich text as plain text (no Markdown/LaTeX) and simplifies encounters (all questions, unlimited retries, optional answer reveal); its answer key is embedded by necessity. Embed origin changes take up to 30 s to reach the proxy header cache.
- Access protection is password/code only; "require learner accounts" arrives with Phase 7 learner accounts.
- Session cookies don't slide (30-day absolute expiry) — acceptable single-creator tradeoff.

## Roadmap

~~P2 question types + banks UI + import/export + rich text/LaTeX + images~~ (done) → ~~P3 encounter engine + outline editor + quest runtime~~ (done) → ~~P4 theme/map editors, retries, levels, focus mode~~ (done; achievements/avatars pending) → ~~P5 access protection + scheduling, embed allow-list CSP, offline static export~~ (done) → ~~Battle mode: turn-based encounters, bestiary, streak-earned assist powers~~ (done) → ~~P6 advanced media: video/audio uploads with captions/transcripts, video lessons with timestamped checkpoint questions, hotspot + labeling question types~~ (done) → P7 cohorts, learner accounts, full analytics, certificates → P8 AI-assisted authoring (optional, human-reviewed) → P9 accessibility/security/performance hardening.
