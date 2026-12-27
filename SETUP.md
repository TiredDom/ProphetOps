# ProphetOps Setup Guide

Setup for ProphetOps, an internal Decision Support System for Renan-Tina Travels &
Tours built on **ASP.NET Core 10 (C#) + Vue 3 + TypeScript**, with an in-house
**Holt-Winters** demand forecast. The whole system runs as one web process on one port:
the .NET API serves the built Vue SPA.

Application and test projects use .NET 10 pinned by `global.json`. The legacy
`ProphetOps.Setup` installer intentionally remains `net8.0` and was left unchanged.

The application and its detailed guide live in `dotnet/` — see **`dotnet/README.md`**.
This file is the quick top-level reference.

## Required tools

```text
.NET 10 SDK       (pinned by global.json)
Node.js 18+ and npm   (to build the SPA)
PowerShell 7       (for the demo launcher)
Git
```

No PHP, Composer, Laravel, or XAMPP — those belonged to the earlier prototype and have
been removed.

## One-pass setup

From the repository root in PowerShell:

```powershell
Set-Location (git rev-parse --show-toplevel)
cd dotnet\client
npm ci
npm run build
cd ..
$env:Storage__Root = (New-Item -ItemType Directory -Force .local-state).FullName
$env:Business__TimeZone = "Asia/Manila"
dotnet run --project ProphetOps.Api --urls http://localhost:5099
```

Open:

```text
http://localhost:5099/login
```

The SQLite database (`prophetops.db`) is created under `Storage__Root` on first launch,
along with upload, backup and authentication-key folders. Migrations run automatically,
but accounts and demonstration records are not created. Set up the first agency owner
using the one-shot command in `dotnet/README.md`.

## Development (live reload)

Two terminals, only when editing the front end:

```powershell
# Terminal 1 — API
$env:Storage__Root = (New-Item -ItemType Directory -Force dotnet\.local-state).FullName
$env:Business__TimeZone = "Asia/Manila"
dotnet run --project dotnet\ProphetOps.Api --urls http://localhost:5099

# Terminal 2 — SPA with hot reload (proxies /api to 5099)
cd dotnet\client ; npm run dev
```

Open http://localhost:5173.

## Test

```powershell
cd dotnet
dotnet test
cd client ; npx playwright install chromium ; npm test
```

Expected: all suites pass: forecasting, data layer, API + security, and the browser tests.
`dotnet/README.md` notes the few tests that need PostgreSQL or PowerShell 7.

## Publish / deploy

```powershell
cd dotnet
.\publish.ps1
.\publish\ProphetOps.Api.exe
```

Produces a self-contained win-x64 build (no .NET install needed on the target). See
`dotnet/README.md` for the legacy/local Windows Service release path and LAN / HTTPS
notes, and `dotnet/HOSTING.md` for the hosted copy (Render with Supabase PostgreSQL and
private storage). This quickstart does not change the hosted copy.

## Demo accounts (explicit development mode)

After building the client, run the following from the repository root in PowerShell 7.
Stop any previous instance on port 5099 first.

```powershell
pwsh -File .\dotnet\scripts\start-demo.ps1
```

The launcher uses a separate local database for each Manila calendar month.
Add `-Fresh` for another clean rehearsal. Existing records stay intact.
Use the [demo guide](DEMO.md) for the walkthrough and stop the app with Ctrl+C.

```text
owner@prophetops.local / owner123      Owner / Management — full access
admin@prophetops.local / admin123      Admin — every page except Team & access
staff@prophetops.local / staff123      Staff — Bookings + Packages only
```

Invalid-login test: `wrong@example.com / wrongpass`.

## Main routes

```text
/login  /home  /bookings  /packages  /expenses  /reports  /team
```

Older addresses still work: `/dashboard` opens Home, `/forecast` opens Home's model
details, `/analytics` opens Reports, `/inventory` opens Packages and `/users` opens
Team & access.

## Project rule

Keep ProphetOps an internal business Decision Support System. Do not turn it into a
public booking website, payment gateway, customer portal, or marketing site.
