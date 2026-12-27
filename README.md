# ProphetOps

An internal decision support system for **Renan-Tina Travels & Tours**, a
business-to-business wholesale travel agency. It replaces a workflow spread across
messaging apps, spreadsheets, email and paper notebooks with one private web
application, and pairs that record-keeping with an in-house demand forecast.

The application is private by design, and it runs as one web process: the API serves
the built single-page client. The agency's hosted copy runs on Render (free tier,
Singapore) with its records in Supabase PostgreSQL and package photos in private
Supabase storage; staff sign in with their ProphetOps accounts. A self-contained
Windows build for an office machine remains available as the legacy/local path.

## What it does

| Page | Purpose |
| --- | --- |
| **Home** | Forecast dates, total booking revenue for six months, peak month and amount, and the peak month’s 80% range. The header links to unpaid bookings and packages low on slots. |
| **Bookings** | Ready-made and tailored trips with separate booking stages and payment statuses, seat holds, payment follow-up, cancellations and rebooking |
| **Packages** | Prices, photos and current seats (open, sold or on hold), plus expected passenger demand against available slots over the next three months |
| **Expenses** | Costs by category and package, an adjustable estimate of revenue after costs and monthly spending comparisons with the previous year |
| **Reports** | Revenue, costs and revenue after costs for any period, compared like for like with the period before, broken down by package, destination, spending category and payment |
| **Team & access** | Accounts and role assignment (Owner only) |

Booking records drive the forecast. Reports compare booked revenue with recorded expenses.
Payment follow-up shows the full booked value of pending and partially paid bookings.
ProphetOps tracks payment status only, so staff need receipts to determine the balance.
The browser can install ProphetOps on a phone or computer. Records and forecasts require
a connection to the server.

### Forecasting

The analytical core is an in-house implementation of **Holt-Winters additive triple
exponential smoothing**, which separates a monthly series into level, trend and
seasonality. Its three smoothing constants are tuned by grid search against a held-out
window, and each forecast is compared with naive and seasonal-naive baselines. The
forecasting service projects booking revenue, booking counts and passenger counts six
months ahead, each with an 80% prediction range. **Home** shows the revenue forecast.
**Bookings** compares this month's figures with expected bookings and revenue.
**Packages** uses the passenger forecast to help managers review capacity.

- **Accuracy on unseen months:** a rolling-origin test reruns the forecast from each past
  month using only the months before it, and compares every forecast with what was then
  recorded and with repeating the same month last year. Below the chart on Home, compare
  both average errors. Choose **View test** for results by forecast horizon or the CSV.
  `ProphetOps.Evaluation` runs the same test offline on a CSV of monthly totals.
- The link beside **Decisions to review** below the Home chart opens spending from the
  same month a year before the forecast peak.
- **Decision aids built on the forecast:** a cost scenario (what the coming months could
  leave after costs under a stated spending assumption), each package's expected demand
  against its open slots, and prices to consider. A suggested price only fills in the
  package form; a person reviews and saves it.
- **In plain words:** ProphetOps words the forecast by rules from its own figures. Where
  the agency sets a Gemini API key, Gemini can reword the same figures, trying its models
  strongest first and stepping down when one is busy, at its limit or failing. It is given
  only monthly totals, the forecast and its accuracy test, and its wording is shown only if
  every figure in it is one of the forecast's own.

The forecast itself is deterministic classical statistics: no machine learning and no
network call. The same inputs always produce the same forecast, and the arithmetic can be
followed by hand. Gemini, when set up, only rewords; it never produces a figure.

### Access

Three roles, enforced on the server for every request:

| Role | Sees |
| --- | --- |
| **Owner / Management** | Everything, including Team & access |
| **Admin** | Everything except Team & access; can refund, void and restore, and change packages and agreed prices |
| **Staff** | Bookings, and Packages to look at. Records, moves along, cancels and rebooks bookings |

The forecast, expenses and reports stay closed to Staff. Every create, edit, cancel, void and
restore is written to an audit trail with its author.

## Built with

- **ASP.NET Core 10 (C#)**: REST/JSON API, authentication, authorisation, business logic
- **Vue 3 + TypeScript**: single-page client built with Vite and served by the API,
  installable as a progressive web app
- **Entity Framework Core**: SQLite for local and office installations, PostgreSQL when hosted
- **Kestrel** as one web process, in a Docker container when hosted

Security is layered rather than bolted on: hashed passwords, sign-in throttling with
escalating lockouts, antiforgery/CSRF validation, a strict Content-Security-Policy,
hardened response headers, and role checks applied server-side.

Application and test projects target .NET 10 and are pinned through `global.json`.
The legacy `ProphetOps.Setup` installer intentionally remains `net8.0`.

## Running it

The application lives in [`dotnet/`](dotnet/). After cloning:

```powershell
Set-Location (git rev-parse --show-toplevel)
cd dotnet\client
npm ci
npm run build
cd ..
pwsh -File .\scripts\start-demo.ps1
```

Open http://localhost:5099 and sign in with `owner@prophetops.local` / `owner123`.

The PowerShell 7 launcher uses a separate SQLite demo database for each Manila
calendar month. Each new database has three complete years of history, so the
six-month forecast starts this month. Restarts within the month keep your edits.
Add `-Fresh` to rehearse in another empty folder without overwriting earlier demos.
Normal startup does not create accounts or sample records, and Production rejects demo mode.
For an agency installation, follow the first-owner setup in `dotnet/README.md` instead.

See **[dotnet/README.md](dotnet/README.md)** for development, testing, the forecast
endpoints and settings, publishing and deployment, **[SETUP.md](SETUP.md)** for a
first-time setup walkthrough, and **[DEMO.md](DEMO.md)** for the demonstration script.

## Hosting

- **[dotnet/HOSTING.md](dotnet/HOSTING.md)** is the operator guide for the hosted copy:
  Render (Docker, free tier, Singapore), Supabase PostgreSQL and private Supabase storage,
  sign-in through ProphetOps itself, offline migrations and owner setup, and the checks to
  run after a deploy. **[dotnet/BACKUP.md](dotnet/BACKUP.md)** covers encrypted backups
  and restores.
- `render.yaml` describes that hosted shape. Its secrets are marked `sync: false` and are
  entered only in the Render dashboard. Deploys are manual, and scheduled backups are off
  while the free service sleeps.
- `render.preview.yaml` and `render.preview.singapore.yaml` describe earlier disposable
  previews that keep a SQLite database in `/tmp`. They are not durable and must not be
  represented as production.
- No real domains, staff identities, bucket names, account IDs, credentials or public
  evaluator accounts are committed.

## Scope

ProphetOps is an internal operations and decision-support tool for one agency. It is not
a public booking site, a payment gateway, or a customer-facing portal, and it does not
attempt to be a general-purpose product.
