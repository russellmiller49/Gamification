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

## Battle mode (post-P5)
- 3D layer (three + @react-three/fiber + drei): `runtime/bestiary3d.ts` maps bestiary keys → GLB files in `public/models/` (Quaternius CC0, see CREDITS.md; two clip vocabularies normalized to idle/attack/hit/death/celebrate/move). `Character3D` clones GLB scenes (SkeletonUtils) so instances animate independently. BattleStage3D + WalkableOverworld load via `next/dynamic` ssr:false; `use3dCapable` (WebGL + no reduced-motion) gates them — the 2D panel/list is ALWAYS the fallback and the DOM HUD (HP text, aria-live status) is the source of truth for e2e assertions. Canvas uses `flat` (no ACES) or the low-poly palette goes muddy.
- Walkable overworld: movement/collision/trigger math is PURE in `runtime/overworld.ts` (unit-tested); the frame loop lives in refs, setState only on transitions. The camera may FOLLOW the hero because nothing in-canvas is interactive — the fast-travel DOM list under the canvas is the only click/keyboard surface. Never reintroduce in-canvas DOM click targets (moving targets broke pointers and Playwright).
- Energy-attack flow: a correct battle answer's ENTIRE SubmitResult is held client-side (`chargedStrike`) until the ⚡ Attack press or `ATTACK_AUTO_UNLEASH_MS` (6s) — pacing only, the server committed at submit; auto-unleash guarantees the flow can't stall. Wrong answers/non-battle paths deliver immediately. Charged state is never persisted (refresh resumes server truth).
- Cinematics are OPTIONAL files: `runtime/cinematics.ts` paths may not exist; BossIntro resolves absence via onError/canplay-timeout — the runtime must behave identically with `public/videos` empty. Boss intros play once per session per quest (localStorage seen-list). SFX are original synthesized WAVs (`scripts/generate-sfx.mjs` → `public/sfx/`), muted by default. The shipped videos were Higgsfield image-to-video generations seeded from `/dev/stage` renders (see public/videos/CREDITS.md); `/dev/stage?key=<bestiaryKey>&rot=<radians>` is an env-gated (QF_DEV_STAGE=1, force-dynamic, 404 otherwise) art-capture harness — files added to `public/` require a `next start` restart to serve.
- e2e runs `workers: 1` — specs share one DB/creator; parallel workers interleave server-action revalidations that reset the other spec's dialog forms mid-fill. Keep it serial.
- CRIT: first-attempt correct with `responseTimeMs <= CRIT_WINDOW_MS` counts DOUBLE toward token streaks (`isCritRow`) and returns `SubmitResult.crit` — cosmetic + token pace only, never scoring. responseTimeMs is client-reported; that's the accepted trust boundary for assist tokens.
- Presentation over the encounter engine, never a second source of truth: `runtime/battle.ts` derives everything from response/spend history. Invariant: `enemyHpFor(questState).hp === 0 ⇔ questState.satisfied` — if you change quest satisfaction rules, this function AND its unit property test must move in lockstep.
- Config: `mechanics.battle.enabled` (game level) + `encounterConfig.enemy` (per quest, `games/encounter.ts`) — both additive JSON with zod defaults, NO snapshot version bump. Bestiary registry is `runtime/bestiary.ts` (pure); sprites live in `runtime/components/bestiary/`.
- Powers are server-enforced via the `PowerUse` table (uniques on `(sessionId,idempotencyKey)` and `(sessionId,activityNodeId,kind)`, insert-then-catch-P2002). Shield = +1 attempt threaded as an `extraAttempts` map through `computeQuestStates` and ALL six quest-state call sites in `runtime/service.ts` — missing one desyncs resume vs submit. Powers NEVER touch scoring (attempt-1-scores stays; integration test asserts invariance vs a no-powers control run).
- The in-tx responses query in `submitResponse` MUST keep `orderBy: { createdAt: "asc" }` — streak math depends on submission order.
- 50/50 returns eliminated WRONG option ids only (never the correct id, ≥1 wrong left); frozen in `PowerUse.payload` for idempotent replays; unit leak-test enforces it. Focus mode strips battle (`battleOn = enabled && !focusMode`); static export ignores battle entirely.

## Phase 5 access + export
- Access settings live on Game (`accessMode`/`accessPasswordHash`/`accessCode`/`availableFrom`/`availableUntil`) and gate the LIVE game immediately — no republish. `runtime/access.ts` owns the rules: `decideAccess` (windows trump tokens) + slug-scoped HMAC cookies (`qf_access_<slug>`, 12 h). BOTH the play page (`getPlayEntry`) and `startSession` must check — UI gating alone is never the boundary.
- The proxy additionally sets a per-game CSP `frame-ancestors` header on `/play/*` from `Game.embedAllowedOrigins` (30 s in-memory TTL cache; empty list = no header = embed anywhere). It queries the DB (Next 16 proxy is Node runtime) but is still NOT authorization.
- Static export (`publishing/export/`): zips a self-contained `player.html` with an embedded vanilla-JS grader (`grader-js.ts`). If you touch `runtime/grading.ts` or `runtime/answers.ts` schemas, update `grader-js.ts` — `tests/unit/export-grader.test.ts` is the parity contract and will fail on drift.

## Phase 6 advanced media
- **Media pipeline** (`media/service.ts`): `uploadMedia` enforces per-kind mime/size rules (`MEDIA_RULES`) for IMAGE/VIDEO/AUDIO/CAPTIONS; `uploadImage`/`listImages` are back-compat wrappers. `resolvePlayerImageUrls` signs, in ONE batch pass, every asset a served view references — map, enemy art, question images, question audio, quest video + captions. Missing/deleted assets degrade to null (no signed URL), never a failed session. `MediaPicker.tsx` generalizes `ImagePicker` for video/audio/captions.
- **Question audio** (`content-schemas.ts` `questionAudioSchema` = `{assetId, transcript(min 1)}`): a Question column (`Question.audio Json?`), threaded through the compiler → snapshot (`compiledQuestionSchema.audio`) → `PlayerQuestion.audioUrl/audioTranscript/audioAssetId`. Publish blocks with `INVALID_AUDIO` when a transcript is missing. Same additive pattern as images — no snapshot version bump.
- **HOTSPOT + LABELING** follow the Phase-2 "adding a question type" recipe end-to-end. Both REQUIRE an image (publish blocks with `MEDIA_QUESTION_NEEDS_IMAGE`). Leak rules: HOTSPOT ships only `{regionCount}` (region geometry + the `correct` flag stay server-side); LABELING ships pins with positions but NO `labelId`/label text on the pin, plus a separately-shuffled label bank — the dedicated player-view leak test enforces "no labelId on a pin". Grading: HOTSPOT = click inside any correct region; LABELING = pin→label map with optional partial credit.
- **Video lessons** are per-quest, not a question type: `games/video.ts` `videoConfigSchema = {assetId, captionsAssetId?, transcript, checkpoints:[{activityId, timeSeconds}]}` on `Quest.videoConfig Json?`, compiled into `questNode.video` (`parseVideoConfig`, additive default null — NO snapshot version bump). **Checkpoints bind to the quest's EXISTING question activities**, so plan/grading/quest-satisfaction are entirely untouched — the video only controls WHEN a bound question surfaces. Publish blocks with `INVALID_VIDEO` / `VIDEO_CHECKPOINT_ORPHANED` (checkpoint activityId not in the quest). Creator UI: `VideoLessonEditor.tsx` inside `QuestSettingsDialog` (video/captions MediaPickers + transcript + checkpoint rows bound to the quest's questions).
- **Runtime video phase** (`PlayerShell.tsx` phase `"video"` + `VideoLesson.tsx`): a fresh quest (nothing resolved) with a resolvable `video.videoUrl` opens on the video; a resumed quest skips straight to `"playing"`. The `<video>` never autoplays (lesson audio matters; browsers block autoplay-with-sound; also satisfies reduced-motion). At each checkpoint the video pauses and `handleReachCheckpoint` points `currentIndex` at the bound activity so the SAME `handleSubmit`/`QuestionCard` flow runs; `handleCheckpointContinue` resumes (or routes to `questDone` if the quest cleared early); `handleVideoComplete` (ended or "Skip to questions") lands on the first unresolved question. Battle interplay: checkpoint questions render as a PLAIN QuestionCard, so `deliverResult` skips the charged-strike hold while `videoCheckpoint !== null` (no ATTACK button exists there); the video is a pre-roll before the quest's normal battle. Focus mode never opens a video (it strips extras). Seed demo: Orbit Lab → "Systems Check" ships an ffmpeg-synthesized clip + WebVTT captions (`prisma/seed-assets/`, original/CC0-clean).
