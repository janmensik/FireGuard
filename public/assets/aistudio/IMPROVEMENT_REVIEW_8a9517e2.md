# FireGuard improvement review

**Review date:** 2026-11-30  
**Scope:** Static review of the React client, Express API, PostgreSQL/Drizzle access, validation, tests, and deployment configuration. No application behavior has been changed in this review.

## Executive summary

FireGuard has a useful separation between UI components, API services, request schemas, and a repository layer. It already has several good foundations: server-side input validation, tenant-scoped inventory queries, transactions for inspection writes, code-split views, compressed production assets, and an existing CI workflow.

The strongest next steps are to:

1. Make maintenance-history loading complete and paginated instead of presenting a capped bootstrap sample as the full record.
2. Keep the bootstrap response small and avoid reloading every dataset after each mutation.
3. Replace per-record database writes in bulk operations with batched SQL.
4. Add integration coverage around transactions and station isolation, then tighten TypeScript checks.
5. Break up the top-level UI orchestration and improve measurement before attempting further micro-optimizations.

## Prioritized findings

### P1 — Maintenance history is capped in bootstrap but presented as complete

**Evidence:** `/api/bootstrap` calls `getStationLogs(..., 500)` in [server.ts](./server.ts). The app's history screens receive `logs` from bootstrap, and [MaintenanceHistory.tsx](./src/components/MaintenanceHistory.tsx) labels them as the complete station log or item history. The `GET /api/logs` endpoint exists, but the client service method is not used by the app.

**Impact:** Once a station has more than 500 log entries, older records are absent from both history views. The UI can imply that the displayed history is complete.

**Improvement:**
- Load history through a dedicated endpoint with cursor-based pagination, filtering by equipment and date.
- Keep bootstrap limited to data required for the initial dashboard.
- Show whether more history is available and make the scope of any displayed count explicit.
- Add a regression test with more than 500 records to verify both item and station history can reach older entries.

### P1 — Bootstrap is broad and is used as the general-purpose refresh operation

**Evidence:** Bootstrap fetches all global categories and models, the whole station inventory, up to 500 logs, and pending invitations in parallel ([server.ts](./server.ts)). The client then calls `loadData()`, which repeats that entire bootstrap, after equipment changes, checks, deletions, catalog changes, and settings updates ([App.tsx](./src/App.tsx)).

**Impact:** A small write causes multiple unrelated datasets to be selected, serialized, transferred, parsed, and stored again. This cost grows with station inventory and history, and can dominate perceived response time on slower connections.

**Improvement:**
- Separate initial dashboard/bootstrap data from feature-specific reads (history, team, admin, and catalog).
- Return the changed record from mutations and update client state locally where safe; otherwise invalidate only the affected dataset.
- Measure response size, query count, and end-to-end latency before and after the change.

### P1 — Bulk inspection writes issue database queries per item

**Evidence:** `performStationBulkCheck` loops over up to 500 selected items and executes an equipment `UPDATE` and maintenance-log `INSERT` for each one inside a transaction ([src/db/repository.ts](./src/db/repository.ts)). This is up to roughly 1,000 sequential statements per request. `upsertModel` similarly updates matching station equipment one row at a time when interval synchronization is selected.

**Impact:** Large bulk actions hold a transaction and a pooled connection while doing many sequential round trips. Latency and lock time rise with the selected item count.

**Improvement:**
- Compute per-item status/date updates in application memory, then use a set-based update (for example, `UPDATE ... FROM (VALUES ...)`) and a multi-row log insert.
- Apply the same batching approach to model interval synchronization.
- Preserve the current atomic transaction and tenant-scoping invariants.
- Add tests for empty, mixed-interval, partial-station, and maximum-size batches; benchmark representative batch sizes.

### P1 — Date fields are weakly validated and one path silently substitutes the current time

**Evidence:** Request schemas accept date fields as arbitrary strings up to 64 characters in [src/server/schemas.ts](./src/server/schemas.ts). In `recordIndividualEquipmentCheck`, an invalid parsed `checkDate` is replaced with `new Date()` ([src/db/repository.ts](./src/db/repository.ts)).

**Impact:** A malformed or corrupted date can be silently recorded as if the inspection happened now, damaging audit accuracy. Other date inputs are parsed before persistence without equivalent validation.

**Improvement:**
- Use a shared ISO date/time validator for request fields that are expected to be timestamps.
- Reject invalid values with a clear 400 response rather than silently changing the event time.
- Decide and document acceptable past/future ranges for inspection dates.
- Add tests proving invalid values are rejected and valid timezone-qualified timestamps retain their intended instant.

### P2 — History retrieval is not paginated, and its filtering index can be more targeted

**Evidence:** `GET /api/logs` accepts an optional limit, but does not require one; `getStationLogs` can therefore load every matching record. Its common item-history filter combines `stationId` and `equipmentId` and sorts by `checkDate`, while the schema has separate station/date and equipment indexes ([src/server.ts](./server.ts), [src/db/repository.ts](./src/db/repository.ts), [src/db/schema.ts](./src/db/schema.ts)).

**Impact:** Direct log requests can return an unbounded response. Even once pagination is introduced, the current index set may not efficiently support the station-plus-item chronological access pattern at larger data volumes.

**Improvement:**
- Require a bounded page size and use a stable cursor such as `(checkDate, id)` rather than offset pagination for deep history.
- After checking production query plans, consider a composite index matching station, equipment, and descending date access.
- Use `EXPLAIN (ANALYZE, BUFFERS)` against representative data before adding or changing indexes.

### P2 — Inventory filtering and selection do avoidable repeated work

**Evidence:** `filteredInventory` lowercases category and model names while examining each item and sorts the filtered copy on each dependency change. Selection derivation and select-all checks repeatedly call `includes` on arrays ([src/App.tsx](./src/App.tsx)).

**Impact:** The current approach is likely adequate for small stations, but search and multi-selection work can become noticeably more expensive as inventories grow.

**Improvement:**
- Normalize searchable fields once when inventory/catalog data changes, or build a search index/map once per data revision.
- Use `Set<string>` for selected IDs to make membership checks constant-time.
- Compute status totals in one pass rather than five separate filters.
- Add list virtualization only if profiling shows DOM rendering is a material bottleneck; it should complement, not replace, server-side pagination for larger datasets.

### P2 — The main application component has accumulated too many responsibilities

**Evidence:** [src/App.tsx](./src/App.tsx) is approximately 2,400 lines and owns authentication, bootstrap/loading, navigation, toasts, inventory filtering, selection, mutations, URL deep links, and rendering for many views.

**Impact:** State transitions and cross-feature dependencies are difficult to reason about and test. Changes to one workflow risk affecting unrelated views, and the large component makes profiling and ownership harder.

**Improvement:**
- Extract the authenticated shell/navigation, dashboard, inventory list, and feature-specific state/actions into focused components or hooks.
- Keep cross-view state only where it is genuinely shared; let modal and screen state live closer to its consumer.
- Preserve behavior while extracting, with focused tests for navigation, deep links, and mutation flows.

### P2 — TypeScript checking is not configured for strictness

**Evidence:** [tsconfig.json](./tsconfig.json) enables `noEmit` but does not enable `strict` or its constituent checks. The `lint` script runs `tsc --noEmit` only ([package.json](./package.json)).

**Impact:** The CI typecheck can pass while leaving nullability and implicit typing issues undetected, reducing the value of TypeScript as the codebase evolves.

**Improvement:**
- Enable `strict` in stages, starting with `strictNullChecks` if adopting all strict checks at once is too noisy.
- Resolve errors rather than masking them with broad casts or disabling checks.
- Add linting only if the team needs rules that TypeScript itself does not cover; avoid duplicating checks without a clear benefit.

### P2 — Tests are mostly unit-level and do not exercise API/database behavior

**Evidence:** The current test set is [src/__tests__/authAndStatus.test.ts](./src/__tests__/authAndStatus.test.ts), [src/__tests__/codeEngine.test.ts](./src/__tests__/codeEngine.test.ts), and [src/__tests__/schemas.test.ts](./src/__tests__/schemas.test.ts). There is no visible integration suite for repository transactions, HTTP routes, or tenant isolation.

**Impact:** Important guarantees—such as an inspection update and log insert being atomic, station data not leaking across tenants, and bulk operations behaving consistently—are not verified end to end.

**Improvement:**
- Add a small PostgreSQL-backed integration suite (isolated test database or disposable container) for critical repository operations.
- Exercise selected routes with authenticated test users for role checks and station scoping.
- Prioritize regression tests for history pagination, invalid dates, bulk checks, and renamed equipment/log references.

### P3 — Some UI error paths discard useful server error details

**Evidence:** Several handlers in [src/App.tsx](./src/App.tsx) catch errors and display fixed generic messages, including equipment deletion, category save, and model save; neighboring handlers preserve `err.message`.

**Impact:** Users and support staff may be unable to distinguish a validation/conflict response from a transient database failure.

**Improvement:**
- Use a shared client error-to-toast helper that preserves safe server messages and provides a fallback for unexpected errors.
- Keep detailed internal exceptions in server logs, not in client responses.
- Test that known 4xx responses reach the user while unexpected failures remain appropriately generic.

### P3 — Client requests have no cancellation or timeout policy

**Evidence:** `publicRequest` and `apiRequest` in [src/services/api.ts](./src/services/api.ts) call `fetch` without a timeout or shared `AbortSignal`. Some `loadData` calls can overlap after a user action or retry.

**Impact:** A stalled request can leave a workflow waiting indefinitely, and overlapping refreshes can apply stale results after newer state has already been loaded.

**Improvement:**
- Support `AbortSignal` in the API helpers and use cancellation for screen-scoped reads.
- Add a sensible timeout for requests where the UI can safely offer retry.
- Protect shared refresh flows from out-of-order responses (for example, with request sequence IDs).

### P3 — `clean` script is not portable to the documented Windows development environment

**Evidence:** The `clean` script uses `rm -rf dist` in [package.json](./package.json), while the repository is otherwise cross-platform Node tooling and may be developed on Windows.

**Impact:** Running `npm run clean` from standard Windows shells can fail.

**Improvement:**
- Replace the shell-specific deletion command with a small Node-based cleanup command or a cross-platform package already used by the project.
- Verify the script on Windows and the Linux CI runner.

## Suggested implementation sequence

1. **Correct history semantics:** add paginated history endpoints and change the UI so it never calls a 500-record sample “complete.”
2. **Reduce request cost:** slim bootstrap and replace whole-bootstrap refreshes with targeted updates/invalidations.
3. **Batch database writes:** optimize bulk checks and interval synchronization while retaining transactions.
4. **Protect audit data:** validate timestamps and stop silently substituting invalid dates.
5. **Raise confidence:** add database/API integration tests for tenant isolation and atomicity, then enable strict TypeScript checks incrementally.
6. **Refactor and profile:** split `App.tsx`, normalize inventory search/selection, and consider virtualization only after measured evidence.
7. **Polish operations:** improve surfaced errors, request cancellation, and cross-platform cleanup.

## Validation notes

- This review is based on source inspection; no production dataset, database query plans, or browser performance traces were available. Performance recommendations should be measured against representative data before and after implementation.
- `npm test` and `npm run lint` could not run because their local executables were unavailable.
- `npm ci` was attempted to restore the locked dependencies, but failed while running the `esbuild` install check (`spawnSync ... UNKNOWN`) and reported file-lock/permission cleanup errors under the OneDrive workspace. No package manifest or lockfile changes were made.
