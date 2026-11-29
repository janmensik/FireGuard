# FireGuard – Review & Recommendations

Scope: static code review of `server.ts`, `src/middleware`, `src/lib`, `src/db/schema.ts`, selected parts of `src/db/repository.ts`, config, Dockerfile, CI workflow, and file/size inventory. The app was not run, and I did not read the UI components in depth. UX and frontend-performance items are inferred from file sizes and structure, so treat them as hypotheses to verify.

**Stack:** Express 4 + TypeScript (run natively on Node 22), React 19 + Vite 6 + Tailwind 4, PostgreSQL + Drizzle, Firebase (Google sign-in) plus a custom email/password layer, Cloud Run deployment.

Priority legend: 🔴 high · 🟠 medium · 🟡 low / nice-to-have

---

## 1. Security

### 🔴 1.1 Hard-coded privileged admin e-mail
`repository.ts:53` – `INITIAL_ADMIN_EMAIL = 'jan.mensik@gmail.com'`. Anyone who registers with this address becomes global **admin** (see `getOrCreateGoogleUser` ~L884, and presumably `registerPasswordUser`).
- Password registration has no e-mail verification, so a different person could register this address **before** the owner and gain admin rights. Google sign-in is verified, but the password path is not.
- Fix: read the bootstrap admin from an env var (`BOOTSTRAP_ADMIN_EMAIL`). Allow it only when `totalUsers === 0`, or only after the e-mail is verified. Better still, promote admins manually via a CLI or SQL script.
- Also: "first user ever becomes admin of the default station" is a race on a fresh deployment. Gate it behind the env var.

### 🔴 1.2 Account takeover through unverified e-mail registration / linking
- `registerPasswordUser` creates accounts without verifying e-mail ownership. An attacker can pre-register `victim@x.cz` with their own password. When the victim later signs in with Google, `getOrCreateGoogleUser` links to the existing row by e-mail (L857–873) and sets `authProvider='both'`. The attacker's password still works, so they keep access to the victim's account and station.
- Also, an invitation sent to an e-mail is matched on e-mail only (`resolveInviteForNewUser`), so a pre-registered attacker can claim the invite.
- Fix: add e-mail verification (a token link) before the account is usable or linkable. When linking Google to a password account, **invalidate the password hash** or require the existing password.
- Fallback address `${uid}@fireguard.local` for Google users without e-mail should be rejected or clearly flagged.

### 🔴 1.3 Session secret falls back to a random per-process value
`authCrypto.ts:7-12` – if `SESSION_SECRET` is missing or shorter than 16 characters, the app silently uses an ephemeral secret.
- On Cloud Run (multiple instances, restarts) this means **random logouts and tokens that are valid on only one instance**. It also masks a misconfiguration.
- Fix: in production, fail fast at startup if `SESSION_SECRET` is missing (≥ 32 chars). Add it to `.env.example` (it is currently missing, as are `APP_URL` and `SESSION_SECRET` guidance) and to the deploy docs.

### 🔴 1.4 No rate limiting / brute-force protection
`/api/auth/login`, `/api/auth/register` and `/api/invitations/preview` are public with no throttling. `scryptSync` is also **synchronous**, which blocks the event loop for every attempt, so a trivial flood of login requests is a DoS.
- Fix: `express-rate-limit` (per IP + per e-mail) on the auth routes, with progressive delay or lockout. Switch to async `crypto.scrypt` (promisified) so hashing does not block other requests.
- Login error messages are generic (good), but timing differs between "user not found" (no scrypt run) and "wrong password". Run a dummy hash when the user is missing to remove the user-enumeration timing oracle. Registration also reveals whether an e-mail exists.

### 🟠 1.5 Missing HTTP hardening
No `helmet`, no CSP, no CORS policy, no request-ID or logging middleware.
- Add `helmet()` with a CSP that allows Firebase/Google auth domains. Add `app.disable('x-powered-by')`.
- `trust proxy` is set to `1`. That is correct for Cloud Run, but `getAppOrigin` also trusts `x-forwarded-proto` and `Host`, which feeds **invitation links**. If `APP_URL` is unset, a Host-header injection can produce poisoned invite links. Make `APP_URL` mandatory in production.

### 🟠 1.6 Session tokens: design weaknesses
- Home-made HMAC token (`fg1.payload.sig`) with a 7-day TTL, no revocation, no rotation, stored in memory only on the client (good for XSS), so a **page reload logs the user out** (UX cost, see 3.x).
- There is no way to invalidate sessions after a password change, role change or user deletion (the user lookup does catch deletion, which is good).
- Consider: standard JWT via `jose`, or better an `HttpOnly; Secure; SameSite=Lax` cookie with short access TTL + refresh, and a `tokenVersion` column on `users` to allow revocation.
- Password policy is length ≥ 8 only. Raise to ≥ 10–12 and/or check against a breached-password list. Also, scrypt parameters are the defaults (N=16384). Use `N=2^15–2^17`, store the parameters in the hash, and rehash on login when they are outdated.

### 🟠 1.7 Input validation is ad hoc (type casts, no schema)
Handlers do `req.body as Equipment` etc. and check only a few fields. Examples:
- `PUT /api/categories/:id` and `PUT /api/models/:id` accept arbitrary JSONB (`defaultTasks`, `periodicalChecks`), with no length/size/shape limits beyond the 2 MB body.
- `POST /api/logs` accepts a **client-supplied log id** (`repository.ts:2388`, id = client value or `Date.now()+Math.random`). A client can collide or overwrite ids. Always generate ids server-side (`crypto.randomUUID()`).
- `/api/checks/bulk` accepts an unbounded `equipmentIds` array. Cap it (e.g. 500) and de-duplicate.
- `notes`, `name`, `performedBy`, etc. have no max length.
- `/api/catalog/import-csv` accepts an unbounded array of categories.
- `PUT /api/admin/users/:uid` passes `role` and `stationId` straight from the body. Confirm the repository whitelists `role` values.
- Fix: introduce **zod** schemas per route (shared with the client types) and a small `validate(schema)` middleware.

### 🟠 1.8 Equipment ID is a global primary key
`equipment.id` is a globally unique 6-character code (26⁵ ≈ 11.8M with a check char), shared across all tenants. The code correctly returns 409 if another station owns the ID, but:
- This is an **enumeration oracle**: a user can probe whether an ID exists in another station.
- It also means two stations cannot independently use the same code, which is a scaling and UX limit.
- Improvement: make the primary key `(station_id, id)` (or a surrogate UUID and a `UNIQUE(station_id, code)`), and use the global code only for QR resolution inside the logged-in station's scope. Return 404 for "not in your station" on all lookups.

### 🟠 1.9 Secrets and committed config
- `firebase-applet-config.json` is committed and contains the Firebase `apiKey`, project id and OAuth client id. Firebase web keys are not secrets by themselves, but you must make sure the key is **restricted** (HTTP referrers, API restrictions) and that Firestore rules are locked down, since the app claims to be Firestore-free. Remove the unused Firestore database id.
- `GEMINI_API_KEY` is injected into the client bundle by `vite.config.ts` (`define: 'process.env.GEMINI_API_KEY'`). **Any value set at build time will be public.** `@google/genai` is a dependency, but nothing in the reviewed server code uses it. Remove the `define` and the dependency if unused. If you need Gemini, call it from the server.
- The Dockerfile runs `npm run build` inside the image, so any `.env` is excluded by `.dockerignore` (good). Verify that `.dockerignore` also excludes `.git`, `node_modules`, and `.env*`.

### 🟡 1.10 CI/CD
- `GCP_SA_KEY` (a long-lived JSON key) is used, even though the workflow already has `id-token: write` and a commented-out Workload Identity Federation block. Switch to WIF and drop the key.
- Deploy flag `--allow-unauthenticated` is fine for a public web app, but combine it with Cloud Armor or rate limits (see 1.4).
- The workflow deploys on every push to `main` with no tests and no staging. Add a test job, `npm audit --omit=dev`, and Dependabot or Renovate.
- Pin actions by SHA.

### 🟡 1.11 Dependencies
`package.json` lists versions that look unusual: `firebase ^13`, `firebase-admin ^14`, `nodemailer ^10`, `@types/nodemailer ^8`. Check these against what npm actually resolves (`npm ls`, `npm outdated`). `vite` is listed in both `dependencies` and `devDependencies`. `autoprefixer` is unnecessary with Tailwind 4. Package name is still `react-example`.

---

## 2. Architecture & Refactoring

### 🔴 2.1 Monolith files
| File | Size | Issue |
| --- | --- | --- |
| `src/db/repository.ts` | ~92 KB, 2.7k lines | Everything (users, stations, invitations, catalog, equipment, logs, seeding) in one module |
| `src/App.tsx` | ~95 KB | God component: routing, state, data fetching, modals |
| `src/components/GlobalCatalog.tsx` | ~62 KB | Single component |
| `src/components/EquipmentForm.tsx` | ~50 KB | Single component |
| `server.ts` | 770 lines | All routes inline |

Recommended structure:
```
src/server/
  routes/    auth.ts invitations.ts station.ts admin.ts catalog.ts inventory.ts logs.ts
  services/  (business rules, no SQL)
  repos/     users.ts stations.ts invitations.ts equipment.ts logs.ts catalog.ts
  schemas/   zod request schemas
  app.ts     (createApp, testable)   server.ts (listen only)
```
On the client: split `App.tsx` into feature folders (`features/inventory`, `features/team`, `features/catalog`, `features/auth`), add a router (`react-router` or TanStack Router) instead of view switching with state, and use TanStack Query for server state (see 4.2).

### 🔴 2.2 No automated tests
There are zero test files. The riskiest logic is very testable and should be covered first:
- Equipment ID check digit (ISO 7064 Mod 27,26), `diagnoseEquipmentId`, `isValidEquipmentId`.
- `computeEquipmentStatus` and the date maths, including timezone/DST edges.
- RBAC middleware matrix (admin / manager / specialist / user / no station).
- Invitation lifecycle (accept, revoke, expire, e-mail mismatch).
- Tenant isolation (a station A user must never read or write station B data).
Use Vitest + Supertest, with a throwaway Postgres (Testcontainers or `pg-mem`). Add the test step to CI.

### 🟠 2.3 Seeding, demo data and the default station
- `ensureAppSeeded()` runs on **every** authenticated request (cheap after the first, but it is a global side effect in the auth path). Move seeding to an explicit `npm run db:seed` / startup step.
- `mockData.ts` (16 KB) and `data/jsdhoDefaults.ts` (42 KB) ship in the client bundle if imported by the UI. Check, and keep catalog defaults server-side or load them lazily.
- A hard-coded `DEFAULT_STATION_ID` and the Czech-named default station are baked into the code. Treat as tenant 0 seed data only.

### 🟠 2.4 Production runtime
- `"start": "node server.ts"` relies on Node's native TypeScript type stripping, with `.ts` import extensions. This is experimental on some Node 22 minor versions (and needs `--experimental-strip-types` before 22.18). Safer: compile the server with `tsup` / `esbuild` / `tsc` to `dist-server/` and run plain JS. Also pin the Node version via `.nvmrc` / `engines`.
- Use `tsx` as a dev dependency only (already so).
- Migrations: the README uses `drizzle-kit push` (schema sync, no history). For production use `drizzle-kit generate` + `migrate` with committed SQL migrations. Remove legacy columns (`sheet_sync_config`, `stations.locations` duplicated by the `station_locations` table).
- Add graceful shutdown (`SIGTERM`: stop accepting, close the pg pool) and `/healthz` (Cloud Run probes).
- Dockerfile: multi-stage build, install production dependencies only in the final image, run as non-root user (`USER node`), `HEALTHCHECK`.

### 🟠 2.5 Consistency and typing
- The route handlers repeat the same try/catch. Use an async-wrapper plus a central error middleware (`handleApiError` becomes the error handler).
- `AuthRequest.dbUser!` non-null assertions appear everywhere. Attach a typed `res.locals.user` or use a helper `getUser(req)`.
- Error messages are Czech-only string literals in the server. Return stable **error codes** (`{ code: 'INVITE_EXPIRED' }`) and translate on the client, which makes i18n possible later.
- `tsconfig` / `lint`: `tsc --noEmit` is the only lint. Add ESLint (`typescript-eslint`, `react-hooks`) and Prettier, plus a pre-commit hook.
- Dates: stored as `timestamp` without time zone and serialized as ISO strings. Use `timestamptz` everywhere. For "next check date" (a calendar concept) consider a `date` column to avoid the off-by-one-day risk at midnight in the Czech timezone.

### 🟡 2.6 Data model
- `users.email` has no unique constraint. Uniqueness is checked with `lower(email)` queries, which is a race. Add a unique index on `lower(email)`.
- Add indexes: `equipment(station_id)`, `equipment(station_id, next_check_date)`, `maintenance_logs(station_id, check_date desc)`, `maintenance_logs(equipment_id)`, `station_invitations(lower(email))`, `users(station_id)`. Check which exist.
- `users.id serial` plus `uid text` is a double identity. Fine, but pick one as the FK target (FKs reference `uid`).
- A user belongs to exactly one station. A firefighter active in two units (common in JSDH) needs a `memberships(user, station, role)` join table. Plan this before more data accumulates.
- Audit trail: equipment edits and deletions leave no history, and `maintenance_logs` cascade-delete with the equipment. Consider soft delete (`deleted_at`) and an `audit_log` table, since this is safety-related inspection data that may need to be retained.

---

## 3. UX

> Based on the code structure and the feature list. Please validate with real use on a phone in a station.

### 🟠 3.1 Session persistence
The password session token is **memory-only**, so a reload, a tab restore or a phone browser eviction logs the user out. That is painful for firefighters scanning QR codes between vehicles. Move to an `HttpOnly` cookie session (see 1.6), which keeps XSS protection and persistence.

### 🟠 3.2 Mobile-first / field use
The core use case is scanning a QR label and recording a check on a phone, often with poor signal in a garage or on a vehicle.
- Make the scan → quick check → confirm flow a **one-screen, big-tap-target** flow. Prefill `performedBy`, with default status "Good" and the checklist from the model.
- **Offline support / PWA:** `manifest.json` exists. Add a service worker (`vite-plugin-pwa`) to cache the shell and inventory, and queue check submissions for later sync (IndexedDB), with a visible "pending sync" indicator.
- Deep links: encode the QR as a URL (`https://app/e/ABC234`) so the native camera app opens the item directly, and fall back to a login redirect that returns to the item.
- `html5-qrcode` is large and slowish; consider the native `BarcodeDetector` API with `html5-qrcode` as fallback (lazy loaded).

### 🟠 3.3 Dashboard and notifications
- Offer a "what is due / overdue" dashboard as the landing page, grouped by place, with filters and sorting. Make sure statuses use more than color (icon + text) for accessibility.
- Reminders: you already have SMTP. Add a scheduled job (Cloud Scheduler → endpoint) that e-mails managers a digest of items due in the next N days (`warningDaysBeforeDue` already exists).
- Bulk actions: bulk check exists. Add bulk move-to-place and bulk label printing.

### 🟡 3.4 Forms and feedback
- `EquipmentForm` (50 KB) and `GlobalCatalog` (62 KB) suggest very dense forms. Split into steps or sections, add inline validation (the ID check digit can be verified live client-side), and autosave drafts.
- Replace "typo diagnostics" text with a clear "did you mean…" suggestion where possible.
- Use skeleton loaders and optimistic updates for check submissions (see 4.2). Keep toasts but add undo for destructive actions (delete equipment, remove member, revoke invite).
- Add empty states and an onboarding checklist for new stations (the `StationOnboarding` component exists – measure its completion).

### 🟡 3.5 Accessibility and i18n
- Run a Lighthouse / axe pass: focus trapping in modals (there are many: `QRCodeModal`, `BulkCheckModal`, `QuickCheckModal`, `SettingsModal`, `ConfirmDialog`), keyboard operation, labels on icon-only buttons (`lucide-react`), contrast, and `prefers-reduced-motion` for `motion` animations. Prefer native `<dialog>`.
- All strings are hard-coded Czech. If other regions or Slovak units are a target, introduce `react-i18next` or a lightweight message catalog now (see error codes in 2.5).
- Provide a print stylesheet or PDF for QR label sheets with common label formats (Avery sizes), and a PDF/CSV export of the inspection history for audits.

### 🟡 3.6 Auth flow
- Add "forgot password" and "change password" (none visible in the API). Without them users get locked out, and admins have no way to reset except the database.
- Show password rules up front, and a show/hide toggle.
- Invitation flow: the link contains a token in the query string (`/?invite=...`). Strip it from the URL after reading it (`history.replaceState`) so it does not leak through screenshots, history or Referer.

---

## 4. Performance

### 🟠 4.1 Frontend bundle
- `App.tsx` imports everything eagerly (a quick scan found no `React.lazy`). The heaviest areas are only needed by some roles: `GlobalCatalog` (admin), `AdminUsersView`, `StationTeamView`, `Scanner` (html5-qrcode), `QRCodeModal`. **Code-split by route and role** with `React.lazy` + `Suspense`, and use `build.rollupOptions.output.manualChunks` for `firebase`, `motion`, `html5-qrcode`, `qrcode.react`.
- Firebase client SDK is heavy. If you only use Google sign-in, import only `firebase/app` and `firebase/auth` (modular), or replace with a server-side OAuth flow (`google-auth-library`) and drop the client SDK.
- `motion` and `date-fns`: import by function and avoid pulling in whole locales.
- Check that `mockData.ts` and `jsdhoDefaults.ts` are not part of the main chunk (`npx vite-bundle-visualizer`).
- Enable text compression (see 4.3) and long-cache immutable hashed assets.

### 🟠 4.2 Data loading
- `/api/bootstrap` returns **everything** at once: all categories, all models, the full inventory and **all logs** for the station (`getStationLogs(stationId)` with no limit). Logs grow without bound, so this endpoint gets slower every month.
  - Paginate logs (`?limit=50&cursor=`), load per-equipment history on demand (`/api/logs?equipmentId=` already exists), and have the dashboard use aggregates.
  - Paginate or virtualize inventory for large stations (virtualized list, `@tanstack/react-virtual`).
  - Cache the global catalog (categories/models change rarely) with `ETag` / `Cache-Control: private, max-age=…`.
- Adopt TanStack Query on the client: caching, de-duplicated requests, background refetch, optimistic mutations. This also removes a lot of manual `useState`/`useEffect` in `App.tsx`.
- Per-request cost: `requireAuth` runs `ensureAppSeeded()` + a user + station query on **every** call. Add a short-lived in-memory cache (e.g. 30–60 s, LRU) keyed by uid, invalidated on role or station change.

### 🟠 4.3 Server
- Add `compression()` (or let a CDN do it), set `Cache-Control: public, max-age=31536000, immutable` for hashed assets in `dist/assets`, and put Cloud CDN / Firebase Hosting in front of static files.
- Replace the sync `scryptSync` (see 1.4). A single sync hash at ~50–100 ms blocks every concurrent request.
- DB: check the pool configuration in `src/db/index.ts` (max connections vs Cloud Run concurrency and Cloud SQL limits). Several write paths loop with `await` inside a transaction (e.g. `upsertModel` syncing units one by one, `performStationBulkCheck`, location upserts). Replace them with set-based statements (`UPDATE … FROM`, `INSERT … SELECT`, `unnest`) to avoid N+1 round-trips.
- Cloud Run: set `min-instances=1` if cold starts hurt (the first request also pays the seed check and the Firebase admin init); set CPU boost, concurrency (e.g. 40–80), and memory appropriately.

### 🟡 4.4 Misc
- `express.json({ limit: '2mb' })` globally is generous. Use a small default (100 KB) and raise it only on the CSV import route.
- Images: `public/favicon.ico` is **630 KB** (!). Replace it with a proper multi-size ICO (< 30 KB) or an SVG favicon (an `icon.svg` already exists). It is also duplicated at the repo root. The `public/assets/aistudio/*` files appear to be AI Studio leftovers – remove them if unused.

---

## 5. Repository & Developer Experience

- 🟠 **Documentation drift:** `APP.md` (32 KB) + README are good, but the README says "zero Firestore dependency" while `firebase-applet-config.json` has a Firestore DB id and `lib/firebase-admin.ts` is still initialised. Update the docs when the Firebase surface shrinks.
- 🟠 `.env.example` is AI-Studio specific (mentions injected secrets). Add `SESSION_SECRET`, `APP_URL` (required), `BOOTSTRAP_ADMIN_EMAIL`, and the Firebase admin credentials variable. Document which are required.
- 🟡 Cleanup: rename the package from `react-example`, remove the unused `@google/genai`, the duplicate `vite`, and the `DISABLE_HMR` AI Studio comments in `vite.config.ts` (the file also contains a mojibake comment: `Ă˘Â€Â”` – re-save it as UTF-8). Keep **one** lockfile (`bun.lock` **and** `package-lock.json` are both committed; the Dockerfile and CI use npm).
- 🟡 Add `CONTRIBUTING.md`, a PR template, `LICENSE`, and an issue template. Add `engines` and `.nvmrc`.
- 🟡 Add structured logging (`pino`) with request IDs, and error tracking (Sentry or Cloud Error Reporting). Today errors go to `console.error` only, with no audit logging of security events (logins, role changes, invitations).
- 🟡 GDPR: the app stores names, e-mails and an activity history of EU users. Add account/data deletion and export, a privacy notice, and a retention policy for logs.

---

## 6. Suggested Roadmap

**Week 1 – security quick wins** (low effort, high value)
1. Move the bootstrap admin to an env var; make `SESSION_SECRET` and `APP_URL` mandatory in production (1.1, 1.3, 1.5).
2. Add rate limiting + async scrypt (1.4).
3. Server-generated log ids, caps on bulk and CSV sizes, max field lengths (1.7).
4. Add `helmet`, remove the Gemini key `define` (1.5, 1.9).

**Weeks 2–3 – foundations**
5. E-mail verification + password reset; fix the link-on-email takeover (1.2, 3.6).
6. zod validation middleware; split `server.ts` into route modules (1.7, 2.1).
7. Test harness with the RBAC, tenant-isolation, check-digit and status tests, and run it in CI (2.2).
8. Real SQL migrations, indexes, unique index on `lower(email)` (2.4, 2.6).

**Weeks 4–6 – UX & performance**
9. Cookie-based sessions (1.6, 3.1).
10. Paginate logs/inventory, cache catalog, code-split the frontend, trim Firebase (4.1, 4.2).
11. PWA with offline check queue, deep-link QR URLs, due-date e-mail digest (3.2, 3.3).
12. Split `App.tsx` / `repository.ts`; adopt a router and TanStack Query (2.1, 4.2).

**Later**
13. Multi-station membership model, audit log / soft delete, i18n, WIF in CI, GDPR tooling (2.6, 3.5, 1.10, 5).

---

## Positive Notes

- Clear multi-tenant intent: station-scoped queries and an explicit 409/404 when equipment belongs to another station (`createMaintenanceLog` and `upsertStationEquipment` enforce `stationId` ownership).
- Passwords use scrypt with per-user salt and `timingSafeEqual`; session HMAC comparison is constant-time.
- Transactions are used for the multi-step write flows (registration, invites, settings).
- Role middleware is small, readable, and applied consistently per route.
- Thoughtful domain design: a check-digit equipment code with look-alike character exclusion, plus good documentation in `APP.md`.
- CI already typechecks and builds before deploying.
