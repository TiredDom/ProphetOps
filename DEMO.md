# ProphetOps IAS Demo Guide

Use this guide for the Information Assurance and Security demo and the test case tracker walkthrough.

## Demo URL

From the main checkout, run these commands in PowerShell 7 with the .NET 10 SDK and Node.js installed.
The first command uses the repository's physical path to avoid Vite build errors on Windows folder junctions.

```powershell
Set-Location (git rev-parse --show-toplevel)
Set-Location dotnet\client
npm ci
npm run build
Set-Location ..
pwsh -File .\scripts\start-demo.ps1
```

Open [the local sign-in page](http://localhost:5099/login).

The launcher keeps demo data in `%LOCALAPPDATA%\ProphetOps\Demo\yyyy-MM`, using the Manila
calendar month. A new demo starts with 36 complete months of bookings plus two bookings this
month. Restarting in the same month keeps your changes.

To rehearse from scratch, stop the app with Ctrl+C and run
`pwsh -File .\scripts\start-demo.ps1 -Fresh` from `dotnet`. This uses a separate folder
and leaves the previous demo intact.

## Demo Accounts

Use demo mode only with isolated development data. Stop the app with Ctrl+C after the walkthrough.
The launcher sets demo mode only for its own process.

Use Owner for the main walkthrough:

```text
owner@prophetops.local / owner123
```

Other accounts:

```text
admin@prophetops.local / admin123
staff@prophetops.local / staff123
```

Invalid login test:

```text
wrong@example.com / wrongpass
```

## Smooth Demo Order

1. Open `/login`.
2. Show invalid login rejection.
3. Log in as Owner.
4. On **Home**, read the forecast period, total booking revenue, peak month and amount, and the 80% range for that month. Open **Payment follow-up** or **Packages low on slots** from the header. A shortcut appears only when its count is positive. **All clear** means both counts are zero.
5. Compare the average errors below the chart. Choose **View test** for the [forecast check](#demand-forecast).
6. In **Bookings**, [add a booking](#booking-add) and mark it as reserved.
7. Rebook it for a later date, then confirm the replacement.
8. In **Packages**, review **Agency demand** and **May run short**. Open **Cebu and Bohol Combo**. Compare **Stock today** with the three-month **Expected demand** range below the seat bar.
9. Select **Add package**. Try the [invalid inputs](#invalid-package) before [saving a valid package](#package-add).
10. In **Expenses**, select **Adjust estimate** above the list. Try a 120% spending share to show the estimated loss, then restore the recorded share. Under **Compare recorded expenses**, show spending for the same month a year earlier.
11. Choose **Clear filters** to leave the previous year’s records, then [add an expense](#expense-add).
12. Open **Reports** for the current month.
13. Open **Team & access** from the account area.
14. Log out.
15. Log in as Staff and [check access](#role-restriction-check) using the confirmed replacement.
16. Run or show ZAP results.

## Test Case Inputs

### Booking Add

Select **Add booking** and use **Ready-made package**. A fresh form starts at
**Choose a package**. Selecting a package fills in its price.

| Field | Value |
| --- | --- |
| Booking date | Today in Manila (default) |
| Travel date | Two weeks from today |
| Passengers | 4 |
| Client or agency partner | Assurance Travel Group |
| Package | Cebu and Bohol Combo (PKG-104) |
| Total price | Keep the calculated ₱86,000 (4 × ₱21,500) |
| Payment status | Pending |

1. Select **Save booking**, then **Open** in the confirmation. The booking starts as **Pending** and holds four seats.
2. Select **Mark as reserved**. Close the panel and check the row. The booking is **Reserved**, payment is **Pending** and the same four seats remain on hold. The ₱86,000 counts toward booked value. Check receipts for any payments already made.
3. Reopen the booking. Choose **Rebook or cancel**, then **Rebook**. Select **Client asked to move**, set **New travel date** one week after the original trip and keep the same package. Select **Rebook** at the bottom to save the change.
4. The replacement opens with a **Rebooked from** link. Select **Confirm booking** to move its four seats from held to sold. Only the replacement contributes ₱86,000 to revenue. On fresh demo data, PKG-104 has 14 of its original 18 open slots left.

### Package Add

| Field | Value |
| --- | --- |
| Package name | Demo Bohol Package |
| Package ID | Keep the suggested ID |
| Duration | 2D1N |
| Destination | Bohol |
| Price per passenger | 12000 |
| Open slots | 10 |
| Sold slots | 0 |

Select **Save package** and open the new record. Its 10 open slots give it **Low** status
with the default alerts (Low at 12 or fewer, Critical at 5 or fewer). Pending and Reserved
bookings put seats on hold automatically.

### Invalid Package

Leave **Package name** and **Destination** blank and select **Save package**.
The form flags both required fields and stays open for corrections.

### Expense Add

| Field | Value |
| --- | --- |
| Date | Today in Manila (default) |
| Category | Tour operations |
| Amount | 5000 |
| Payment status | Pending |
| Related package or operation | Cebu and Bohol Combo |
| Notes | Demo expense for IAS test case. |

Select **Save expense**. The new expense gets the next ID and appears in the list as **Pending**.

### Demand Forecast

On **Home** as Owner, review **Revenue forecast** before adding records.

- Point out the peak on the chart. Choose another month in the row below it, then use the arrows to step back through the forecast. Show how the monthly figure and 80% range change together while the six-month total stays fixed. Beside **Decisions to review**, point out the link to spending from the same month a year before the forecast peak.
- Below the chart, compare the average error for Holt-Winters with the error from repeating the same month last year. Report which had the smaller error or whether they were about equal. These results describe the demonstration records only.
- Choose **View test** to open **Accuracy on months it had not seen**. The table shows errors by the number of months ahead. **Download the test as CSV** includes each comparison.
- In **Monthly figures and model details**, scroll up to **In plain words**. On a fresh demo, **Monthly breakdown** shows six months of booking revenue starting this month, with an 80% prediction range.
- **Fit on recorded months** measures how closely the model reproduced the months it learned from. The accuracy check above it tests later months that the model had yet to see.

## Role Restriction Check

As Staff, verify that only **Bookings** and **Packages** appear in navigation and package
details are read-only. Find **Assurance Travel Group**, open the confirmed booking and select
**Edit booking**. The package, passenger count and price are locked. A direct request to
`/api/expenses` in the same signed-in session returns HTTP 403 Forbidden.

## ZAP Scan Notes

Scan only:

```text
http://localhost:5099/login
```

Do not scan the Vite development addresses (only present when running `npm run dev`):

```text
http://localhost:5173
http://[::1]:5173
```

## Expected ZAP Explanation

The .NET build already applies a hardened security posture, so these are handled at the source:

```text
Antiforgery / CSRF: unsafe API requests require the XSRF-TOKEN cookie echoed in the X-XSRF-TOKEN header.
Security headers: Content-Security-Policy, X-Content-Type-Options, X-Frame-Options: DENY, Referrer-Policy: no-referrer.
Server banner: the Kestrel "Server" response header is disabled, so the stack is not advertised.
Auth cookie: HttpOnly and SameSite=Strict.
```

Informational alerts may remain:

```text
Modern Web Application
Session Management Response Identified
```

These are informational observations and can be marked as accepted or noted in the tracker if they appear.

## Presentation Tips

- Use the Owner account for most screens.
- Use the Staff account only when proving role restrictions.
- Do not improvise random data during the demo.
- Keep ZAP pointed at `http://localhost:5099/login`.
- Use the [demo launcher](#demo-url) to serve the built app and API together on port 5099.
