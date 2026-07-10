<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# QuestForge — agent guide

Educational game builder platform. Read README.md for product/architecture. Key working knowledge:

## Commands
- `pnpm lint && pnpm typecheck` — must stay clean (one known RHF react-compiler *warning* is acceptable)
- `pnpm test` (unit, no DB) · `pnpm test:int` (needs `docker compose up -d --wait`) · `pnpm test:e2e` (Playwright, builds prod, port 3001)
- `pnpm db:migrate` / `db:seed` — Postgres runs in compose; `questforge_test` DB is created by `docker/postgres-init.sql`

## Conventions that matter
- **Logic lives in `src/modules/*/service.ts`** (unit/integration-testable). Server actions and route handlers are thin wrappers: `requireCreator()` → Zod parse → service → revalidate. Never put authorization in the proxy — `src/proxy.ts` is a UX-only cookie-presence redirect.
- **The learner runtime reads only published snapshots** (`GameVersion.definition`, parsed via `loadDefinition`). Never serve draft tables to `/play`, and never serialize `GameDefinition` to the browser — only `toPlayerView()` output (it strips `correctOptionId`/explanations).
- **Question payloads** are typed JSON validated by the discriminated union in `src/modules/questions/content-schemas.ts`. New question types add a union member + a compiled node type + grading fn.
- Responses must reference the `QuestionVersion` presented; submissions are idempotent via DB unique constraints (insert-then-catch-P2002).

## Stack gotchas (versions matter)
- **Prisma 7**: no `url` in schema.prisma (lives in `prisma.config.ts`); client is generated TS at `src/generated/prisma` (ESM-only — cannot be `require`d from Playwright's CJS loader, hence `tests/e2e/reset-db.ts` runs via tsx); `new PrismaClient({ adapter: new PrismaPg(...) })`.
- **Next 16**: root middleware file is `src/proxy.ts` (not middleware.ts); `params`/`searchParams`/`cookies()` are async — always await.
- **shadcn/ui is Base UI-based**: Button has no `asChild` — use `src/components/ui/link-button.tsx` for link navigation (keeps role=link semantics; Base UI's `render` prop announces role=button). `form.tsx` is vendored (registry no longer ships RHF bindings).
- **Auth.js v5 beta**: credentials provider ⇒ JWT strategy; `auth.config.ts` (no native imports) is split from `auth.ts` (argon2). Session augmentation in `src/modules/auth/types.d.ts`.
- **Zod 4**: `z.email()`, `z.uuid()`, `z.cuid()` (not `z.string().email()` etc.).

## Adding a question type (the Phase 2 pattern)
1. Content schema union member in `content-schemas.ts` (+ QUESTION_TYPES/labels) and Prisma enum value (migration).
2. Author payload schema in `schemas.ts`; draft shape + conversions in `drafts.ts` (pure — content→draft→payload round-trips are how edit forms AND import/export work).
3. `buildContentFromAuthor` case in `questions/service.ts` (assigns stable ids).
4. Answer schema in `runtime/answers.ts`, grader + reveal in `runtime/grading.ts`.
5. Player projection case in `runtime/player-view.ts` — strip ALL grading data; shuffle anything whose order/pairing encodes the answer (use `shuffleAvoidingIdentity`).
6. Editor component in `components/editor/TypeEditors.tsx` + dialog case; player input + feedback case in `runtime/components/QuestionCard.tsx`.
7. Unit tests: grading + player-view leak checks; extend the multi-type integration test.

## Phase 3 runtime model (encounters)
- Draft structure edits live in `games/outline-service.ts`; the builder UI is `BuilderOutline.tsx` (dnd-kit; keyboard: focus handle, Space to lift, arrows).
- Per-quest `encounterConfig` (`games/encounter.ts`): `questionCount` (random subset per session) + `requiredCorrect` (early clear; NEVER blocks — answering all planned always satisfies).
- Sessions store an `activityPlan` (seeded by session id in `runtime/plan.ts`); submissions outside the plan are rejected; the player view is plan-filtered.
- Quest satisfaction/XP/completion are recomputed per submission via `computeQuestStates` — XP is a transition award (unsatisfied → satisfied).
- P4: per-game customization JSON on Game (`themeConfig`/`mapConfig`/`mechanics`, parsed by `games/customization.ts`) flows into snapshots via the compiler; `buildRuntimeTheme` merges preset + overrides (inline styles beat preset classes). Retries: `QuestionResponse.attemptNumber` (unique per session+node+attempt); only attempt 1 scores; reveals/explanations are WITHHELD while `canRetry` — never send them early.
- e2e note: `test:e2e` runs on port 3210 (3001 is squatted by an external process on this machine) and pre-kills stale listeners; Playwright boots webServer BEFORE globalSetup, so never kill ports inside globalSetup.

## Phase 5 access + export
- Access settings live on Game (`accessMode`/`accessPasswordHash`/`accessCode`/`availableFrom`/`availableUntil`) and gate the LIVE game immediately — no republish. `runtime/access.ts` owns the rules: `decideAccess` (windows trump tokens) + slug-scoped HMAC cookies (`qf_access_<slug>`, 12 h). BOTH the play page (`getPlayEntry`) and `startSession` must check — UI gating alone is never the boundary.
- The proxy additionally sets a per-game CSP `frame-ancestors` header on `/play/*` from `Game.embedAllowedOrigins` (30 s in-memory TTL cache; empty list = no header = embed anywhere). It queries the DB (Next 16 proxy is Node runtime) but is still NOT authorization.
- Static export (`publishing/export/`): zips a self-contained `player.html` with an embedded vanilla-JS grader (`grader-js.ts`). If you touch `runtime/grading.ts` or `runtime/answers.ts` schemas, update `grader-js.ts` — `tests/unit/export-grader.test.ts` is the parity contract and will fail on drift.
