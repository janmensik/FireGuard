# FireGuard

Inventory and maintenance tracking web application for fire stations with QR code scanning and printable QR labels.

## Features

- **Station Dashboard**: Operational overview of total equipment, overdue inspections, items needing check/repair, readiness rate, and recent maintenance logs.
- **Inventory Management**: Add, edit, rename, delete, search, filter (by status and category), sort, and export equipment to Excel-compatible CSV.
- **Automatic Schedule Tracking**: Dynamically flags items approaching inspection or past due while preserving manual repair and out-of-service holds.
- **QR Code Scanning & Printable Labels**: Built-in camera QR scanner with manual 6-character ID fallback, individual QR label download/print, and batch station QR label sheets.
- **Inspection History**: Per-item and station-wide chronological maintenance logs with search and outcome filtering.

## Development

```bash
npm install
npm run dev
```

Build for production:

```bash
npm run build
```
