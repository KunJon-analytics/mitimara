# Media Storage Seam Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Consolidate all **Tree Evidence** upload signing, URL↔handle validation, provider classification, and remote file deletion behind one deep, env-free testable `lib/media/` seam, closing the Cloudinary signing oracle, cross-tree victim-photo deletion attack, and silent delete worker failures while removing dead Filestack artifacts.

**Architecture:** 7-file hybrid under `lib/media/` (`types.ts`, `rules.ts`, `core.ts`, `workers.ts`, `adapters.ts`, `index.ts`, `testing.ts`) exposing dual role-specific facets (`MediaStorage` and `MediaWorkers`). Pure rules validate signing params, URLs, and deletion plans in-process; SDK clients (`cloudinary`, `uploadthing`) and Prisma handle reference counts sit behind structural adapter factories wired lazily only inside `lib/media/index.ts`. `lib/trees/` emits a provider-neutral `media/file.delete` event, while legacy `cloudinary/file.delete` and `uploadthing/file.delete` Inngest functions remain as thin shims for in-flight safety.

**Tech Stack:** Next.js 16.5 App Router, TypeScript 6, Prisma 7, Inngest 4 (`4.28.0`), Cloudinary v2, UploadThing v7, Vitest 5, `pnpm` only.

**Spec:** [docs/superpowers/specs/2026-12-21-media-storage-seam-design.md](../specs/2026-12-21-media-storage-seam-design.md) · [GLOSSARY.md](../../../GLOSSARY.md)

## Global Constraints

- **Branch:** Create and work on `refactor/media-storage-seam` off `develop`; never commit directly to `main`.
- **Zero Prisma migrations & zero `.env*` access:** Do NOT modify `prisma/schema.prisma` or read/modify `.env`, `.env.prod`, `.env.prod.mainnet` (only `env.mjs` and `.env.example` may be updated).
- **Package manager:** `pnpm` only; approved dependency change is strictly `pnpm remove filestack-js` + removing `"migrate-file"` script from `package.json`. No new dependencies.
- **Zero-env seam:** `lib/media/types.ts`, `lib/media/rules.ts`, `lib/media/core.ts`, `lib/media/workers.ts`, `lib/media/adapters.ts`, and `lib/media/testing.ts` MUST have ZERO runtime imports of `@/env.mjs`, `cloudinary`, `uploadthing`, `@/lib/prisma`, `@/inngest/client`, or `next/*`. Only `lib/media/index.ts` wires production dependencies lazily (zero module-load `cloudinary.config()` or `new UTApi()`).
- **Windows PowerShell 5.1:** Use `;` and check `$LASTEXITCODE` (never `&&` or `||`).
- **Routing policy:** Follow [AGENTS.md](../../../AGENTS.md): `opencode-go/deepseek-v4.1-flash` (`high`) for implementation; `opencode-go/glm-5.3` (`high`) for per-task reviews; `opencode-go/glm-5.3-flash` (`low`) for targeted re-reviews; never use `glm-5.4`. Mandatory final whole-branch review on Antigravity (`claude-sonnet-5-5#high`, fallback `gemini-helium#xhigh`).
- **Verification before claiming done:** Run fresh `pnpm exec tsc --noEmit`, `pnpm lint`, `pnpm test`, and `pnpm build` (routes, `env.mjs`, and `package.json` change).

## Review Focus

1. **Cloudinary signing oracle hardening & Dynamic Folder `asset_folder` scoping:** Rejects `public_id`, `overwrite`, `invalidate`, `eager`, `notification_url`, `folder`, unknown keys, traversal `treeId`, stale (`> 300s`) or future (`> 60s`) timestamps, wrong `source`/`upload_preset`, or wrong `asset_folder`; signs only a fresh canonical object (`lib/media/__tests__/rules.test.ts`, `core-and-workers.test.ts`).
2. **Cross-tree victim-URL copy attack & handle-reference protection:** `addTreeEvidence` rejects non-Cloudinary/wrong-cloud/mismatched `IMAGE` URLs (`invalid_media`), AND `mediaWorkers.deleteFile` authoritatively runs `references.countByHandle(handle)` inside `steps.run` before every remote delete—blocking deletion even if a planter submits a victim's valid public URL+handle against a maxed-out or `VERIFYING` tree or if a legacy handle-only event runs (`lib/media/__tests__/core-and-workers.test.ts`, `lib/trees/__tests__/core.test.ts`).
3. **URL-parsed provider detection & Dynamic Folder `public_id` compatibility:** Strictly rejects `http://`, userinfo credentials, non-443 ports, query/hash suffixes, `res.cloudinary.com.evil.com`, `https://evil.com/?q=ufs.sh/f/k`, `a.b.ufs.sh`, and traversal segments; accepts Dynamic Folder Mode Cloudinary URLs whose `public_id` does NOT contain `asset_folder` as a prefix, dotted `public_id`s, `ufs.sh/f/<key>`, single-label `<app>.ufs.sh/f/<key>`, and `utfs.io/f/<key>` (`lib/media/__tests__/rules.test.ts`).
4. **Silent delete failure prevention & deploy-safe Inngest step IDs:** Cloudinary `"ok"` / `"not found"` → success, any other result or throw → retryable `MediaPortError`; UploadThing `success: true` → success, `success: false` or throw → retryable `MediaPortError`; blank handle → `skipped_blank_handle` with zero DB/SDK calls; worker uses fresh step IDs (`media.delete-file:cloudinary`, `media.delete-file:uploadthing`) so in-flight legacy runs never replay old raw SDK response objects into new outcome logic (`lib/media/__tests__/core-and-workers.test.ts`, `wiring.test.ts`).
5. **Zero module-load env/SDK coupling, auth regression preservation, & Filestack removal:** Importing `types.ts`, `rules.ts`, `core.ts`, `workers.ts`, `adapters.ts`, `testing.ts` requires zero `.env`; `cloudinary-button.tsx` preserves `options.uploadSignature`, `Authorization: Bearer`, and `accessTokenRef.current`; `sign-cloudinary-params/route.ts` gates with `treeLifecycle.authorizeEvidenceUpload` before signing and returns `gate.status`; dead Filestack files, env vars, `lib/uploadthing/server.ts`, and `filestack-js` are completely removed (`lib/media/__tests__/adapters.test.ts`, `wiring.test.ts`, `lib/auth/__tests__/admin-and-action-regression.test.ts`).

---

### Task 1: Env-Free Types & Pure Media Rules (`lib/media/types.ts`, `lib/media/rules.ts`)

**Files:**
- Create: `lib/media/types.ts`
- Create: `lib/media/rules.ts`
- Test: `lib/media/__tests__/rules.test.ts`

**Interfaces:**
- Consumes: `import type { MediaType } from "@/generated/prisma/enums"` only.
- Produces (`lib/media/types.ts`): `MediaType`, `MediaProvider`, `MediaResourceType`, `MediaDeleteEventData`, `MediaDeleteEvent`, `CloudinarySignParams`, `UploadSignFailureCode`, `UploadSignResult`, `TreeEvidenceMediaInput`, `EvidenceMediaValidationResult`, `EvidenceDeletionIgnoreReason`, `EvidenceDeletionPlan`, `MediaDeleteJob`, `MediaDeleteOutcome`, `MediaPortName`, `MediaPortErrorReason`, `MediaPortError`, `MediaStepPort`, `UploadSignerPort`, `CloudinaryDeletePort`, `UploadThingDeletePort`, `MediaReferenceStorePort`, `MediaConfig`, `MediaDeps`, `MediaStorage`, `MediaWorkers`.
- Produces (`lib/media/rules.ts`): `TREE_EVIDENCE_UPLOAD_PRESET`, `TREE_EVIDENCE_FOLDER_BASE`, `DEFAULT_SIGN_MAX_PAST_SECONDS`, `DEFAULT_SIGN_MAX_FUTURE_SECONDS`, `ALLOWED_CLOUDINARY_SIGN_KEYS`, `isSafeTreeIdSegment`, `buildTreeEvidenceAssetFolder`, `isSafeMediaHandle`, `validateUploadSignParams`, `detectMediaProvider`, `matchesCloudinaryUrlAndHandle`, `extractUploadThingFileKey`, `validateYouTubeEvidenceUrl`, `validateTreeEvidenceMedia`, `buildMediaDeleteEventId`, `planTreeEvidenceDeletion`.

- [ ] **Step 1: Write failing unit tests in `lib/media/__tests__/rules.test.ts`** covering allowlist/forbidden keys, traversal `treeId`, stale/future timestamp windows, canonical output object, strict URL provider detection (rejecting `http://`, userinfo, non-443 ports, query/hash, lookalike hosts, nested `a.b.ufs.sh`), Dynamic Folder `public_id`s without `asset_folder` prefix, dotted `public_id`s, `ufs.sh`/`<app>.ufs.sh`/`utfs.io`, YouTube URL variants, `validateTreeEvidenceMedia`, `buildMediaDeleteEventId`, and `planTreeEvidenceDeletion`.
- [ ] **Step 2: Run `pnpm test lib/media/__tests__/rules.test.ts` and confirm FAIL.**
- [ ] **Step 3: Implement `lib/media/types.ts` and `lib/media/rules.ts`.**
- [ ] **Step 4: Run `pnpm test lib/media/__tests__/rules.test.ts; if ($LASTEXITCODE -eq 0) { pnpm exec tsc --noEmit }; if ($LASTEXITCODE -eq 0) { pnpm lint }` and confirm PASS.**
- [ ] **Step 5: Commit `feat(media): add env-free media storage types and pure validation rules`.**

---

### Task 2: Core `MediaStorage`, Step-Replayed `MediaWorkers`, & In-Memory Harness

**Files:**
- Create: `lib/media/core.ts`
- Create: `lib/media/workers.ts`
- Create: `lib/media/testing.ts`
- Test: `lib/media/__tests__/core-and-workers.test.ts`

**Interfaces:**
- Consumes: `lib/media/types.ts`, `lib/media/rules.ts`.
- Produces: `createMediaStorage(deps)`, `mediaStepId`, `createMediaWorkers(deps)`, `DEFAULT_TEST_MEDIA_CONFIG`, `createSimulatedMediaStepPort`, `createTestMediaHarness`.

- [ ] **Step 1: Write failing unit tests in `lib/media/__tests__/core-and-workers.test.ts`** covering canonical signing delegation, signer failure → `503 signing_unavailable` without secret/raw error leakage, `validateTreeEvidence` & sync `planEvidenceDeletion`, blank handle skipping with zero DB/SDK/step calls, authoritative `references.countByHandle` blocking deletion (including legacy handle-only jobs and `countByHandle` throwing retryable `MediaPortError`), Cloudinary `"ok"`/`"not found"` success vs unexpected/throw retryable `MediaPortError`, UploadThing `success: true` vs `false`/throw retryable `MediaPortError`, fresh step IDs (`media.delete-file:cloudinary`, `media.delete-file:uploadthing`), and replay memoization (success memoizes, thrown error does NOT memoize).
- [ ] **Step 2: Run `pnpm test lib/media/__tests__/core-and-workers.test.ts` and confirm FAIL.**
- [ ] **Step 3: Implement `lib/media/core.ts`, `lib/media/workers.ts`, and `lib/media/testing.ts`.**
- [ ] **Step 4: Run `pnpm test lib/media/__tests__/core-and-workers.test.ts; if ($LASTEXITCODE -eq 0) { pnpm exec tsc --noEmit }; if ($LASTEXITCODE -eq 0) { pnpm lint }` and confirm PASS.**
- [ ] **Step 5: Commit `feat(media): implement MediaStorage core, MediaWorkers, and in-memory test harness`.**

---

### Task 3: Env-Free Adapters, Lazy Composition Root, & `lib/trees/` Decoupling

**Files:**
- Create: `lib/media/adapters.ts`
- Create: `lib/media/index.ts`
- Test: `lib/media/__tests__/adapters.test.ts`
- Modify: `lib/trees/types.ts`, `lib/trees/rules.ts`, `lib/trees/adapters.ts`, `lib/trees/core.ts`, `lib/trees/index.ts`, `lib/trees/testing.ts`
- Modify: `lib/trees/__tests__/rules.test.ts`, `lib/trees/__tests__/adapters.test.ts`, `lib/trees/__tests__/core.test.ts`

**Interfaces:**
- Produces (`lib/media/adapters.ts`): `createCloudinaryUploadSigner`, `createCloudinaryFileDeleter`, `createUploadThingFileDeleter`, `createPrismaMediaReferences`, `createInngestMediaStepPort`.
- Produces (`lib/media/index.ts`): `getMediaStorage`, `getMediaWorkers`, `mediaStorage`, `mediaWorkers`, re-exported `createInngestMediaStepPort`.
- Updates `lib/trees/`: replaces `"cloudinary/file.delete"` / `"uploadthing/file.delete"` with `MediaDeleteEvent`, adds `"invalid_media"` to `TreeFailureCode`, returns `type` from `deleteEvidence`, injects `media` into `TreeDeps`, validates evidence before `addEvidence`, delegates rejected-upload and delete cleanup to `deps.media.planEvidenceDeletion`, removes `buildTreeEventId.deleteCloudinary` / `deleteUploadthing`.

- [ ] **Step 1: Write failing tests in `lib/media/__tests__/adapters.test.ts`** covering all 5 adapter factories and zero-env dynamic import isolation of `types.ts`, `rules.ts`, `core.ts`, `workers.ts`, `adapters.ts`, and `testing.ts`.
- [ ] **Step 2: Run `pnpm test lib/media/__tests__/adapters.test.ts` and confirm FAIL.**
- [ ] **Step 3: Implement `lib/media/adapters.ts` and `lib/media/index.ts`; decouple `lib/trees/` and update `lib/trees/__tests__/{rules,adapters,core}.test.ts` (including valid fixtures plus negative `invalid_media`, spoofed `https://evil.com/?ufs.sh/f/abc`, and rejected-upload cleanup tests).**
- [ ] **Step 4: Run `pnpm test; if ($LASTEXITCODE -eq 0) { pnpm exec tsc --noEmit }; if ($LASTEXITCODE -eq 0) { pnpm lint }` and confirm PASS.**
- [ ] **Step 5: Commit `feat(media): add env-free adapters, lazy composition root, and decouple lib/trees`.**

---

### Task 4: Route, Upload Widget, Inngest Workers, Wiring Tests, & Approved Filestack Cleanup

**Files:**
- Create: `inngest/functions/media/delete-file.ts`
- Create: `lib/media/__tests__/wiring.test.ts`
- Modify: `app/api/sign-cloudinary-params/route.ts`, `app/app/tree/[treeId]/_component/cloudinary-button.tsx`, `inngest/client.ts`, `inngest/functions/cloudinary/delete-file.ts`, `inngest/functions/uploadthing/delete-file.ts`, `app/api/inngest/route.ts`, `lib/utils.ts`, `env.mjs`, `.env.example`, `package.json`, `pnpm-lock.yaml`, `lib/trees/__tests__/wiring.test.ts`
- Delete: `lib/services/filestack-policy.ts`, `task/migrate-files.ts`, `lib/uploadthing/server.ts`

- [ ] **Step 1: Update `lib/trees/__tests__/wiring.test.ts` and create `lib/media/__tests__/wiring.test.ts`** pinning route gate-before-sign and `status: gate.status`, all 3 Inngest delete workers + registration in `app/api/inngest/route.ts`, zero provider strings in `lib/trees/{core,rules,types}.ts`, `cloudinary-button.tsx` `buildTreeEvidenceAssetFolder` usage, absence of deleted Filestack & `lib/uploadthing/server.ts` files, and absence of `filestack-js` / `migrate-file` in `package.json`.
- [ ] **Step 2: Run `pnpm test lib/media/__tests__/wiring.test.ts lib/trees/__tests__/wiring.test.ts` and confirm FAIL.**
- [ ] **Step 3: Wire `app/api/sign-cloudinary-params/route.ts`, `cloudinary-button.tsx` (clean options intersection for `asset_folder`, preserving `options.uploadSignature` + `Authorization: Bearer` + `accessTokenRef.current`), `inngest/client.ts`, `inngest/functions/media/delete-file.ts`, legacy shims, and `app/api/inngest/route.ts`.**
- [ ] **Step 4: Delete `lib/services/filestack-policy.ts`, `task/migrate-files.ts`, and `lib/uploadthing/server.ts`; clean `lib/utils.ts`, `env.mjs`, `.env.example`; remove `"migrate-file"` from `package.json` and run `pnpm remove filestack-js`.**
- [ ] **Step 5: Run `pnpm exec tsc --noEmit; if ($LASTEXITCODE -eq 0) { pnpm lint }; if ($LASTEXITCODE -eq 0) { pnpm test }; if ($LASTEXITCODE -eq 0) { pnpm build }` and confirm PASS.**
- [ ] **Step 6: Commit `refactor(media): wire route, upload widget, Inngest workers, and remove dead Filestack artifacts`.**
