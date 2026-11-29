# FireGuard — Technical & Application Reference (`APP.md`)

> Living technical documentation for **FireGuard** — a multi-tenant firestation equipment inventory, periodic inspection, and maintenance tracking web application. Keep this document updated whenever architecture, business rules, database schema, or API endpoints change.

---

## 1. Application Overview

FireGuard helps firefighting units (volunteer JSDH units and municipal firestations) maintain operational readiness by tracking every piece of equipment, its physical location (fire engine, utility vehicle, boat, garage, storage room, trailer), its required periodic inspections/maintenance checklists, and a permanent audit trail of completed checks.

The application is designed around a **shared read-only global catalog** of equipment types, specific models, and regulatory inspection rules (maintained by Global Admins), paired with **strictly isolated per-station workspaces** for each firefighting unit's Places, inventory instances, custom per-item checks, team members, and inspection logs.

---

## 2. Architecture & Technology Stack

### High-Level System Architecture

```
┌──────────────────────────────────────────────────────────────────────────────┐
│                          Browser (React 19 SPA)                              │
│  Tailwind CSS 4 · Lucide Icons · html5-qrcode · qrcode.react · date-fns      │
│                                                                              │
│  Auth State:                                                                 │
│   • Email+Password → In-memory HMAC Bearer token (never in Web Storage)      │
│   • Google OAuth   → Firebase Auth client popup → Firebase ID Bearer token   │
└──────────────────────────────────┬───────────────────────────────────────────┘
                                   │ HTTPS / JSON + Authorization: Bearer <tok>
                                   ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                  Node.js 22 + Express 4 Server (server.ts)                   │
│  Dev: Vite middleware mounted on Express (port 3000)                         │
│  Prod: Static dist/ bundle + /api/* REST endpoints (port 8080 / PORT)        │
│                                                                              │
│  Middleware:                                                                 │
│   • requireAuth       (verifies fg1.* HMAC token OR Firebase ID token)       │
│   • requireStation    (ensures user belongs to a firestation)                │
│   • requireSpecialist (specialist | manager | admin)                         │
│   • requireManager    (manager | admin)                                      │
│   • requireAdmin      (admin only)                                           │
└───────────────┬─────────────────────────────────────────┬────────────────────┘
                │ Drizzle ORM (parameterized SQL)         │ Optional SMTP
                ▼                                         ▼
┌────────────────────────────────────┐    ┌────────────────────────────────────┐
│     PostgreSQL (Cloud SQL)         │    │     Nodemailer SMTP Transport      │
│  • stations                        │    │  • HTML + plain-text join invites  │
│  • station_locations               │    │  • Falls back to copyable invite   │
│  • users                           │    │    URL + mailto: link if unset     │
│  • station_invitations             │    └────────────────────────────────────┘
│  • equipment_categories (global)   │
│  • global_models        (global)   │
│  • equipment            (station)  │
│  • maintenance_logs     (station)  │
└────────────────────────────────────┘
```

### Core Technologies

| Layer | Technology | Role |
| --- | --- | --- |
| Frontend UI | React 19, TypeScript 5.8, Vite 6 | Single-page application with modular functional components |
| Styling | Tailwind CSS 4 (`@tailwindcss/vite`), Lucide React | Responsive desktop sidebar + mobile bottom-tab navigation, print-ready QR label sheets |
| QR & Dates | `html5-qrcode`, `qrcode.react`, `date-fns` | Camera QR scanning, QR label rendering, Czech date/due-interval math |
| Backend Server | Node.js 22 (native ESM `.ts`), Express 4, `tsx` (dev) | Single-process full-stack server hosting `/api/*` and SPA assets |
| Database & ORM | PostgreSQL (Google Cloud SQL), `pg`, Drizzle ORM, `drizzle-kit` | Primary and sole persistent data store (zero Firestore usage) |
| Authentication | Node `crypto` (`scrypt` + HMAC-SHA256), `firebase` + `firebase-admin` | Email+password auth stored in PostgreSQL; Firebase used strictly for Google OAuth popup & server-side ID token verification |
| Outbound Mail | `nodemailer` | Optional SMTP delivery of firestation invitation emails |

---

## 3. Core Business Logic

### 3.1 Multi-Tenant Firestation Isolation & Onboarding

- Every firestation (`stations`) has completely isolated:
  - **Places** (`station_locations`: vehicles, rooms, boats, trailers — each with a unique 2-character code prefix)
  - **Inventory** (`equipment`: station-owned physical units referencing global categories/models)
  - **Custom Periodic Checks** (`equipment.custom_checks`: optional per-item checklist overriding the global model)
  - **Maintenance Logs** (`maintenance_logs`: permanent inspection audit trail)
  - **Team & Invitations** (`users.station_id`, `station_invitations`)
- **From-Scratch Onboarding for New Users**:
  - When a user registers (via email+password or Google OAuth) **without** a matching pending invitation, the backend atomically creates a brand-new empty firestation with `onboarding_completed = false` and assigns the user as its `manager` (`Správce`).
  - On first load, the user sees the **Station Onboarding** screen where they define their station name, optional JPO code/address, warning lead days, and initial Places (with 2-character prefixes). No default starter equipment is injected into new stations.
- **Disconnected Users**:
  - If a Manager disconnects a user (`users.station_id = null`), that user sees an **Unassigned Station** screen where they can accept any pending station invitations matching their email or create their own new firestation as Manager.

### 3.2 Authentication & Session Lifecycle

FireGuard supports two equal authentication paths backed by the same `users` table in PostgreSQL:

1. **Email + Password (`auth_provider = 'password'` or `'both'`)**:
   - Passwords are validated (min 8 chars, max 128 chars) and hashed with Node `crypto.scryptSync` using a unique 16-byte random salt (`scrypt$<saltHex>$<hashHex>`), verified via constant-time `crypto.timingSafeEqual`.
   - Login and registration return a signed `fg1.<base64urlPayload>.<base64urlHmacSha256>` Bearer token (7-day TTL) signed with `SESSION_SECRET` (or an ephemeral 32-byte process secret if unset).
   - **Security rule**: Password session tokens are held strictly in JavaScript memory (`src/services/googleAuth.ts`) and are never written to `localStorage` or `sessionStorage`.
2. **Google OAuth (`auth_provider = 'google'` or `'both'`)**:
   - Uses Firebase Auth's Google Sign-In popup in the browser to obtain a Firebase ID token, verified server-side via `firebase-admin` (`verifyIdToken`).
   - Account linking: If a Google user signs in with a Google-verified email matching an existing email+password account, the existing user record is linked (`auth_provider = 'both'`) without breaking foreign keys or duplicating accounts.
   - Note: `firebase-applet-config.json` is imported with Node 22 JSON import attributes (`with { type: 'json' }`). Firestore is completely unused.

### 3.3 4-Tier Role-Based Access Control (RBAC)

All permissions are enforced server-side in Express middleware and mirrored in UI visibility:

| Capability | `user` (Uživatel) | `specialist` (Technik) | `manager` (Správce) | `admin` (Admin) |
| --- | :---: | :---: | :---: | :---: |
| View station dashboard, inventory, schedules, logs, QR labels | Yes | Yes | Yes | Yes |
| Record **individual** equipment check (`POST /api/inventory/:id/check`) | Yes | Yes | Yes | Yes |
| Add, edit, copy, rename, or delete station equipment | No | Yes | Yes | Yes |
| Customize per-item periodic checks (`customChecks`) | No | Yes | Yes | Yes |
| Perform **bulk** equipment checks (`POST /api/checks/bulk`) | No | Yes | Yes | Yes |
| Edit station settings, warning days, and Places / prefixes | No | No | Yes | Yes |
| Invite, connect, disconnect, and change roles of station members | No | No | Yes | Yes |
| Edit global equipment categories, models, default checks & CSV import | No | No | No | Yes |
| Manage all users and stations globally (`AdminUsersView`) | No | No | No | Yes |

Guardrails enforced in `src/db/repository.ts`:
- A station cannot be left without at least one `manager` or `admin` when demoting or disconnecting members.
- A non-admin Manager cannot demote or disconnect a Global Admin.
- The last remaining Global Admin cannot be demoted or deleted.

### 3.4 User Invitations & Team Management

- When a Manager enters an email and role (`manager`, `specialist`, `user`) in **Tým stanice**:
  - If the email belongs to an existing **disconnected** user (`station_id IS NULL`), they are connected to the station immediately.
  - If the email has no account yet (or belongs to another station), a **14-day expiring invitation** (`station_invitations`) is created with a cryptographically random token (`?invite=<token>`).
- **Email Delivery & Fallbacks**:
  - If `SMTP_HOST`, `SMTP_USER`, and `SMTP_PASS` are configured, Nodemailer sends an HTML + plain-text Czech invitation email with HTML-escaped variables.
  - Whether or not SMTP is configured, the Manager immediately gets a copyable direct invite URL (`/?invite=<token>`) and a pre-filled `mailto:` link.
- **Acceptance**:
  - Clicking an invite link previews the station name, inviter, and assigned role via `GET /api/invitations/preview`.
  - Signing up or signing in via Google automatically matches either the explicit invite token (strict email match verified server-side) or any pending unexpired invitation for the user's email.

### 3.5 Structured 6-Character Equipment Code System

All newly generated and renamed equipment IDs follow a human-proof, typo-detecting 6-character format implemented identically on client and server (`src/utils.ts` and `src/db/repository.ts`):

```
┌────────┬───────────────┬──────────┐
│ P1  P2 │  R1   R2   R3 │    K     │
└────────┴───────────────┴──────────┘
  Place    3 semi-random    ISO/IEC 7064
  Prefix   safe characters  Mod 27,26
  (2 chr)  (17,576 / Place) Check Char
```

1. **Ultra-Strict 26-Character Safe Alphabet**:
   - Permitted characters (26): `234679ACDEFGHJKMNPQRTVWXYZ` (6 digits + 20 uppercase letters).
   - Permanently omitted lookalikes (10): `0`, `O`, `1`, `I`, `L`, `U`, `5`, `S`, `8`, `B`.
2. **2-Character Place Prefix (`P1 P2`)**:
   - Every Place in `station_locations` owns a unique 2-character prefix (`code_prefix`) drawn from the same 26-character safe alphabet.
   - Smart Czech diacritic-stripping auto-suggestion derives readable prefixes (e.g., `CAS 30R` → `CA`, `DA (Dopravní automobil)` → `DA`, `Člun` → `CN`, `Stanice · Garáž` → `GA`, `Stanice · Sklad` → `KA`, `Technický přívěs` → `TP`), and Managers can customize them in Station Settings or Onboarding.
   - When adding or copying an item, selecting or changing its Place automatically updates the generated code prefix (unless manually edited).
3. **Semi-Random Body (`R1 R2 R3`)**:
   - 3 randomly selected safe characters yield $26^3 = 17,576$ unique items per Place.
   - Rejects identical triplets (e.g., `AAA`) and direct ascending/descending runs (e.g., `234`, `CDE`) so neighboring items are never sequential ("in direct line").
4. **ISO/IEC 7064 Mod 27,26 Check Character (`K`)**:
   - Computed over the 5-character payload `P1 P2 R1 R2 R3` using the 26-symbol alphabet (`M = 26`, `M + 1 = 27`).
   - Detects **100% of single-character substitutions** and **>99.6% of adjacent character transpositions**.
5. **Legacy Compatibility & Moving Places**:
   - Existing legacy equipment codes remain valid, searchable, scannable, and editable untouched.
   - When editing an existing item and changing its Place to one with a different prefix, the original code stays unchanged by default while an inline prompt offers a one-click regeneration for the new Place (plus undo before saving). Saving a renamed ID executes `PUT /api/inventory/:oldId/rename`, cascading the new ID to all past `maintenance_logs` automatically.
6. **Typo Detection on Lookup**:
   - In `Scanner` manual lookup (and camera scan), the app checks existing station inventory first (preserving legacy codes). If an entered 6-character code is not found and contains excluded lookalikes or fails the check character, the UI flags it immediately as a likely typo rather than prompting creation of a bogus new item.

### 3.6 Equipment Status, Checklists & Inventory Operations

- **Operational Status Calculation (`computeEquipmentStatus`)**:
  - Explicit maintenance holds (`Out of Service`, `Needs Repair`) are preserved until a subsequent inspection clears them.
  - Otherwise, comparing `nextCheckDate` against today using the station's `warningDaysBeforeDue` threshold produces:
    - `Overdue`: `daysRemaining < 0`
    - `Needs Check`: missing `nextCheckDate` or `0 <= daysRemaining <= warningDaysBeforeDue`
    - `Good`: `daysRemaining > warningDaysBeforeDue`
- **Checklist Resolution Order**:
  1. `equipment.customChecks` (if non-null and non-empty — per-item override editable by Specialist/Manager/Admin)
  2. `global_models.periodicalChecks` (shared read-only model template)
  3. `equipment_categories.defaultTasks` (category fallback)
- **Item Duplication**: Editing an item provides **Vytvořit kopii**, which opens the Add form pre-filled with category, model, name, place, frequency, notes, and custom checks, leaving `inventoryNumber` (Evidenční číslo) and `serialNumber` (Výrobní číslo) blank and generating a fresh Place-prefixed 6-character code. The copy is persisted only when submitted.
- **Global Catalog CSV Import**: Global Admins can upload a semicolon/comma-delimited CSV to update global categories and default inspection rules (`POST /api/catalog/import-csv`), optionally synchronizing matching rule codes to existing global models.

---

## 4. PostgreSQL Database Schema

Defined in `src/db/schema.ts` and managed with Drizzle ORM (`drizzle-kit` config in `src/db/drizzle.config.ts`).

### Entity-Relationship Overview

```
stations (1) ──┬── (N) station_locations ◄── (N) equipment (1) ── (N) maintenance_logs
               ├── (N) users ───────────────────────────────────────► (performed_by_uid)
               ├── (N) station_invitations
               ├── (N) equipment
               └── (N) maintenance_logs

equipment_categories (1) ──┬── (N) global_models (1) ── (N) equipment
                           └── (N) equipment
```

### Table Definitions

#### `stations`
| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `id` | `text` | PK (e.g., `station-01`, `station-<random>`) |
| `name` | `text` | NOT NULL — Firestation / JSDH unit name |
| `code` | `text` | NOT NULL DEFAULT `''` — JPO category / station code |
| `address` | `text` | NOT NULL DEFAULT `''` |
| `warning_days_before_due` | `integer` | NOT NULL DEFAULT `3` — Days before due date to flag `Needs Check` |
| `onboarding_completed` | `boolean` | NOT NULL DEFAULT `true` (`false` for newly registered standalone stations until wizard finishes) |
| `sheet_sync_config` | `jsonb` | Nullable legacy column retained for non-interactive schema pushes |
| `locations` | `jsonb` (`string[]`) | NOT NULL DEFAULT `[]` — Mirrored location names |
| `created_at` / `updated_at` | `timestamp` | NOT NULL DEFAULT `now()` |

#### `station_locations`
| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `id` | `text` | PK |
| `station_id` | `text` | NOT NULL FK → `stations.id` (`ON DELETE CASCADE`) |
| `name` | `text` | NOT NULL — Place/vehicle name (e.g., `CAS 30R`, `Člun`) |
| `code_prefix` | `text` | NOT NULL DEFAULT `''` — Unique 2-char safe prefix per station (e.g., `CA`, `CN`) |
| `sort_order` | `integer` | NOT NULL DEFAULT `0` |
| `created_at` / `updated_at` | `timestamp` | NOT NULL DEFAULT `now()` |

#### `users`
| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `id` | `serial` | PK |
| `uid` | `text` | NOT NULL UNIQUE (Firebase UID or `local-<random>`) |
| `email` | `text` | NOT NULL (case-insensitive uniqueness enforced in repository) |
| `name` | `text` | NOT NULL |
| `password_hash` | `text` | Nullable (`scrypt$<salt>$<hash>` for email+password accounts) |
| `auth_provider` | `text` | NOT NULL DEFAULT `'google'` (`'google' \| 'password' \| 'both'`) |
| `role` | `text` | NOT NULL DEFAULT `'user'` (`'admin' \| 'manager' \| 'specialist' \| 'user'`) |
| `station_id` | `text` | Nullable FK → `stations.id` (`ON DELETE SET NULL`) |
| `created_at` / `updated_at` | `timestamp` | NOT NULL DEFAULT `now()` |

#### `station_invitations`
| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `id` | `text` | PK |
| `station_id` | `text` | NOT NULL FK → `stations.id` (`ON DELETE CASCADE`) |
| `email` | `text` | NOT NULL — Target recipient email |
| `role` | `text` | NOT NULL DEFAULT `'user'` (`'manager' \| 'specialist' \| 'user'`) |
| `token` | `text` | NOT NULL UNIQUE — Random URL-safe invitation token |
| `status` | `text` | NOT NULL DEFAULT `'pending'` (`'pending' \| 'accepted' \| 'revoked'`) |
| `invited_by_uid` | `text` | Nullable FK → `users.uid` (`ON DELETE SET NULL`) |
| `invited_by_name` | `text` | NOT NULL DEFAULT `''` |
| `expires_at` | `timestamp` | NOT NULL (14 days from creation) |
| `accepted_at` | `timestamp` | Nullable |
| `created_at` | `timestamp` | NOT NULL DEFAULT `now()` |

#### `equipment_categories` *(Global Read-Only Catalog — Admin Write Only)*
| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `id` | `text` | PK |
| `name` | `text` | NOT NULL |
| `default_check_interval_days` | `integer` | NOT NULL DEFAULT `30` |
| `default_tasks` | `jsonb` (`PeriodicalCheckTask[]`) | NOT NULL DEFAULT `[]` |
| `default_maintenance_notes` | `text` | NOT NULL DEFAULT `''` |
| `created_at` / `updated_at` | `timestamp` | NOT NULL DEFAULT `now()` |

#### `global_models` *(Global Read-Only Catalog — Admin Write Only)*
| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `id` | `text` | PK |
| `category_id` | `text` | NOT NULL FK → `equipment_categories.id` (`ON DELETE RESTRICT`) |
| `name` | `text` | NOT NULL |
| `manufacturer` | `text` | Nullable |
| `check_interval_days` | `integer` | NOT NULL DEFAULT `30` |
| `periodical_checks` | `jsonb` (`PeriodicalCheckTask[]`) | NOT NULL DEFAULT `[]` |
| `maintenance_notes` | `text` | NOT NULL DEFAULT `''` |
| `needs_admin_review` | `boolean` | NOT NULL DEFAULT `false` |
| `created_at` / `updated_at` | `timestamp` | NOT NULL DEFAULT `now()` |

#### `equipment` *(Station-Scoped Inventory)*
| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `id` | `text` | PK — 6-character code (`[P1][P2][R1][R2][R3][K]` for new/renamed items; legacy codes preserved) |
| `station_id` | `text` | NOT NULL FK → `stations.id` (`ON DELETE CASCADE`) |
| `name` | `text` | NOT NULL — Unit label/designation |
| `inventory_number` | `text` | Nullable — Evidenční číslo (`ev.č.`) |
| `serial_number` | `text` | Nullable — Výrobní číslo |
| `category_id` | `text` | NOT NULL FK → `equipment_categories.id` (`ON DELETE RESTRICT`) |
| `model_id` | `text` | NOT NULL FK → `global_models.id` (`ON DELETE RESTRICT`) |
| `last_check_date` | `timestamp` | Nullable |
| `next_check_date` | `timestamp` | Nullable |
| `maintenance_frequency` | `integer` | NOT NULL DEFAULT `30` (days, 1–3650) |
| `location_id` | `text` | Nullable FK → `station_locations.id` (`ON DELETE SET NULL`) |
| `location` | `text` | NOT NULL DEFAULT `''` — Cached Place name (synced on Place rename) |
| `status` | `text` | NOT NULL DEFAULT `'Good'` (`Good \| Needs Check \| Overdue \| Needs Repair \| Out of Service`) |
| `notes` | `text` | NOT NULL DEFAULT `''` |
| `custom_checks` | `jsonb` (`PeriodicalCheckTask[] \| null`) | Nullable per-item override of global periodical checks |
| `created_at` / `updated_at` | `timestamp` | NOT NULL DEFAULT `now()` |

#### `maintenance_logs` *(Station-Scoped Inspection History)*
| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `id` | `text` | PK |
| `station_id` | `text` | NOT NULL FK → `stations.id` (`ON DELETE CASCADE`) |
| `equipment_id` | `text` | NOT NULL FK → `equipment.id` (`ON DELETE CASCADE`, `ON UPDATE CASCADE`) |
| `performed_by_uid` | `text` | Nullable FK → `users.uid` (`ON DELETE SET NULL`) |
| `performed_by` | `text` | NOT NULL — Inspector display name |
| `check_date` | `timestamp` | NOT NULL |
| `notes` | `text` | NOT NULL DEFAULT `''` |
| `status_after` | `text` | NOT NULL (`Good \| Needs Repair \| Out of Service`) |
| `completed_tasks` | `jsonb` (`string[]`) | NOT NULL DEFAULT `[]` |
| `created_at` | `timestamp` | NOT NULL DEFAULT `now()` |

---

## 5. REST API Reference

All endpoints are served from `server.ts`. Protected routes require `Authorization: Bearer <token>`.

### Public Authentication & Invitations
| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/auth/register` | Public | Register email+password account (auto-accepts matching invite or creates a new empty station as Manager) |
| `POST` | `/api/auth/login` | Public | Authenticate email+password account and issue HMAC Bearer token |
| `GET` | `/api/invitations/preview?token=...` | Public | Validate invite token and preview station name, role, and recipient email |

### Account, Bootstrap & Station Settings
| Method | Endpoint | Middleware | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/me` | `requireAuth` | Return current user profile & station settings |
| `GET` | `/api/bootstrap` | `requireAuth` | Load user, station settings (with Places + prefixes), global catalog, station inventory, logs, and pending user invitations |
| `POST` | `/api/account/create-station` | `requireAuth` | Create a new empty firestation for a disconnected user |
| `POST` | `/api/invitations/accept` | `requireAuth` | Accept a pending station invitation matching the authenticated user's email |
| `PUT` | `/api/settings` | `requireAuth, requireManager` | Update user profile, station metadata, warning days, and Places (with 2-char prefixes); marks `onboardingCompleted = true` |

### Firestation Team & Invitations
| Method | Endpoint | Middleware | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/station/team` | `requireAuth, requireManager` | List station members and pending invitations (with generated invite & `mailto:` URLs) |
| `POST` | `/api/station/members/invite` | `requireAuth, requireManager` | Immediately connect a disconnected user or create a 14-day invitation and dispatch SMTP email if configured |
| `PUT` | `/api/station/members/:uid/role` | `requireAuth, requireManager` | Change a station member's role (`manager`, `specialist`, `user`) |
| `DELETE` | `/api/station/members/:uid` | `requireAuth, requireManager` | Disconnect a member from the station (`station_id = null`) |
| `DELETE` | `/api/station/invitations/:id` | `requireAuth, requireManager` | Revoke a pending station invitation |

### Global Admin Management
| Method | Endpoint | Middleware | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/admin/users` | `requireAuth, requireAdmin` | List all users and station summaries across the platform |
| `PUT` | `/api/admin/users/:uid` | `requireAuth, requireAdmin` | Edit any user's name, global role, or assigned station |
| `DELETE` | `/api/admin/users/:uid` | `requireAuth, requireAdmin` | Permanently delete a user account |

### Global Catalog (Read: Authenticated · Write: Admin Only)
| Method | Endpoint | Middleware | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/categories` | `requireAuth` | Fetch all global equipment categories |
| `PUT` | `/api/categories/:id` | `requireAuth, requireAdmin` | Create or update a global equipment category |
| `GET` | `/api/models` | `requireAuth` | Fetch all global equipment models |
| `POST` | `/api/models/from-category` | `requireAuth, requireAdmin` | Create a global model inheriting category defaults |
| `PUT` | `/api/models/:id` | `requireAuth, requireAdmin` | Update a global model (optionally syncing intervals) |
| `DELETE` | `/api/models/:id` | `requireAuth, requireAdmin` | Delete an unused global model |
| `POST` | `/api/catalog/import-csv` | `requireAuth, requireAdmin` | Bulk upsert global categories and inspection rules from CSV |

### Station Inventory, Checks & Logs
| Method | Endpoint | Middleware | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/inventory` | `requireAuth, requireStation` | List all equipment belonging to the user's station |
| `PUT` | `/api/inventory/:id` | `requireAuth, requireSpecialist` | Create new equipment (enforces structured 6-char code) or update existing equipment (preserves legacy codes) |
| `PUT` | `/api/inventory/:oldId/rename` | `requireAuth, requireSpecialist` | Update equipment and rename its 6-character ID (enforces structured format, cascades to `maintenance_logs`) |
| `DELETE` | `/api/inventory/:id` | `requireAuth, requireSpecialist` | Delete equipment and cascade-delete its logs |
| `POST` | `/api/inventory/:id/check` | `requireAuth, requireStation` | Atomically record an individual inspection and update equipment timestamps/status (accessible to `user` role) |
| `GET` | `/api/logs` | `requireAuth, requireStation` | List station maintenance logs (optional `?equipmentId=`) |
| `POST` | `/api/logs` | `requireAuth, requireStation` | Append a maintenance log for an owned station equipment item |
| `POST` | `/api/checks/bulk` | `requireAuth, requireSpecialist` | Record a bulk inspection across multiple station items sharing the same maintenance interval |

---

## 6. Security Model & Safeguards

- **Password Storage**: Salted `scrypt` (`N=16384, r=8, p=1`, 64-byte derived key) verified with `crypto.timingSafeEqual`.
- **In-Memory Tokens**: Password session tokens are stored strictly in JS memory, avoiding XSS exfiltration from `localStorage`/`sessionStorage`.
- **Strict Tenant Scoping**: Every inventory, location, team, invitation, and log query filters by `req.dbUser.stationId` on the server; client-supplied station IDs are never trusted.
- **Parameterized Queries**: 100% of SQL queries go through Drizzle ORM bindings.
- **Email & Invitation Safety**: Invitation emails escape HTML entities before rendering; invitation acceptance validates token status, expiration, and case-insensitive recipient email match server-side.
- **Server-Side Code Integrity**: New and renamed 6-character equipment IDs are validated server-side against the 26-character safe alphabet and ISO 7064 Mod 27,26 check character, and verified globally unique before commit.

---

## 7. Environment Variables & CI/CD Deployment

### Environment Variables (`.env.example`)

| Variable | Required | Description |
| --- | --- | --- |
| `SQL_HOST`, `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD` | Yes | PostgreSQL / Cloud SQL runtime connection credentials |
| `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD` | Migrations | Admin credentials for Drizzle Kit schema pushes |
| `APP_URL` | Recommended | Public base URL used when generating invitation links (`https://...`) |
| `SESSION_SECRET` | Recommended | Secret for signing HMAC-SHA256 email+password session tokens (falls back to ephemeral random secret per process if unset) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Optional | SMTP server configuration for automatic outbound invitation emails |
| `PORT` | Optional | HTTP listen port (`3000` in dev, `8080` in Docker/Cloud Run) |

### Docker & GitHub Actions Auto-Deploy

- **`Dockerfile`**: Multi-step `node:22-slim` container that runs `npm ci`, builds the frontend via `npm run build`, sets `NODE_ENV=production` and `PORT=8080`, and boots `npm start` (`node server.ts`).
- **`.github/workflows/deploy.yml`**: Triggered on every push to `main` (and manual `workflow_dispatch`). Runs `npm ci`, `npm run lint` (`tsc --noEmit`), `npm run build`, authenticates via `GCP_SA_KEY`, and deploys from source (`source: .`) to Google Cloud Run using repository variables `GCP_PROJECT_ID`, `CLOUD_RUN_SERVICE`, and `CLOUD_RUN_REGION` (preserving existing Cloud Run env vars and Cloud SQL connections).

---

## 8. Key Source Layout Summary

- `server.ts` — Express server entry point, all REST API routes, static SPA / Vite dev middleware mounting.
- `src/db/schema.ts` — Drizzle PostgreSQL table definitions & relations.
- `src/db/index.ts` — PostgreSQL connection pool (supports Cloud SQL Unix sockets and TCP hosts).
- `src/db/repository.ts` — Transactional business logic, auth user CRUD, RBAC invariants, station isolation, location prefix backfill, and inventory/check persistence.
- `src/middleware/auth.ts` — Dual Bearer token verification (`fg1.*` HMAC & Firebase ID token) + RBAC middleware guards.
- `src/lib/authCrypto.ts` — `scrypt` password hashing, HMAC session signing/verification, random token generators.
- `src/services/mailer.ts` — Nodemailer SMTP transport and `mailto:` fallback builder.
- `src/utils.ts` — Shared 6-character equipment code engine (26-char safe alphabet, Place prefix suggestion, ISO 7064 Mod 27,26 check character, diagnostics), status computation, Czech formatting, CSV export.
- `src/services/googleAuth.ts` — Firebase Google OAuth popup + in-memory password session token store.
- `src/services/api.ts` — Typed frontend HTTP client.
- `src/App.tsx` & `src/components/*` — React views and modals (`LoginForm`, `StationOnboarding`, `UnassignedStationView`, `EquipmentForm`, `EquipmentCard`, `CheckForm`, `BulkCheckModal`, `QuickCheckModal`, `Scanner`, `QRCodeModal`, `MaintenanceHistory`, `GlobalCatalog`, `StationTeamView`, `AdminUsersView`, `SettingsModal`, `SettingsMenu`).
