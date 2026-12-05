# PožárníEvidence — Firestation Equipment & Inspection Manager

**PožárníEvidence** is a multi-tenant web application for fire departments and volunteer firefighting units (JSDH / HZS) to manage station equipment inventory, track periodic safety inspections and maintenance logs, generate printable QR labels, and coordinate unit teams.

> **Full Technical Documentation:** See **[APP.md](./APP.md)** for a complete specification of the architecture, technology stack, business logic (including RBAC, authentication, and the 6-character equipment code standard), PostgreSQL database schema, REST API endpoints, and deployment pipeline.

---

## Key Features

- **Multi-Tenant Firestations**: Each firestation maintains isolated Places (vehicles, boats, garages, storage rooms), equipment inventory, custom periodic checks, and inspection history.
- **Dual Authentication**: Sign in or register with any **email + password** or via **Google OAuth**. New standalone registrants automatically become the Manager (`Správce`) of a brand-new firestation with a guided setup wizard.
- **4-Tier Role-Based Access Control (RBAC)**:
  - **Admin**: Manages all users globally and edits the shared global catalog of equipment categories, models, and default periodic checks.
  - **Manager (`Správce`)**: Configures station settings and Places, invites/connects/disconnects team members, assigns station roles, and manages station inventory.
  - **Specialist (`Technik`)**: Adds/edits/copies/deletes station equipment, customizes per-item periodic checks, and records individual or bulk inspections.
  - **User (`Uživatel`)**: Views station inventory and check schedules and records individual inspections.
- **Structured 6-Character Equipment Codes & QR Labels**:
  - Uses an ultra-strict 25-character alphabet allowing `L` and omitting lookalikes/undesirable characters (`0, O, 1, I, 2, Z, 5, S, 8, B, U`).
  - Starts with a customizable 2-character Place prefix (e.g., `CA` for CAS 30R, `DA` for Dopravní automobil, `CL` for Člun) followed by 3 semi-random characters and a **weighted Mod 25** check character for 100% single-character and adjacent/jump-swap typo detection.
  - Built-in camera QR scanner, manual lookup with typo diagnostics, canonical deep-link QR labels (`/item/XXXXXX` opening directly into the item's inspection view), printable QR label sheets, and CSV export.
- **PostgreSQL-Only Persistence & Paginated Audit History**: Powered by PostgreSQL (Cloud SQL) and Drizzle ORM with zero Firestore dependency (Firebase is used strictly for optional Google OAuth sign-in), cursor-paginated inspection history with server-side status/date filters, and set-based batched SQL bulk checks.

---

## Quick Start (Local Development)

### Prerequisites
- **Node.js 22+** (required for native TypeScript execution in production)
- **PostgreSQL** database (local or Google Cloud SQL)

### Setup

1. **Install dependencies**
   ```bash
   npm ci
   ```

2. **Configure environment variables**
   Copy `.env.example` to `.env` and fill in your PostgreSQL credentials (and optional SMTP settings for automatic invitation emails):
   ```bash
   cp .env.example .env
   ```

3. **Push database schema**
   ```bash
   npx drizzle-kit push --config=src/db/drizzle.config.ts
   ```

4. **Start the development server** (runs Express API + Vite dev middleware on port `3000`)
   ```bash
   npm run dev
   ```

### Available Scripts

| Script | Description |
| --- | --- |
| `npm run dev` | Starts Express + Vite dev server via `tsx server.ts` on port `3000` |
| `npm run build` | Builds the production React frontend bundle into `dist/` |
| `npm run start` | Runs the production Node.js 22 server (`node server.ts`) serving `dist/` and `/api/*` |
| `npm run clean` | Cross-platform removal of the `dist/` build output |
| `npm run lint` | Runs strict TypeScript (`"strict": true`) typechecking (`tsc --noEmit`) |
| `npm test` | Runs Vitest unit & PostgreSQL repository integration tests (`vitest run`) |

---

## Deployment

PožárníEvidence includes a multi-stage non-root `Dockerfile` (`node:22-slim` with `/healthz` healthcheck) and a GitHub Actions workflow (`.github/workflows/deploy.yml`) that automatically typechecks, runs unit tests, builds, and redeploys to **Google Cloud Run** on every push to `main`.

See **[APP.md](./APP.md)** for full environment variable documentation, Cloud Run CI/CD secrets/variables setup, database schema details, and system architecture.
