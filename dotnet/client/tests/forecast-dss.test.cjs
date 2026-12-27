const test = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { spawn, spawnSync } = require('node:child_process');
const http = require('node:http');

const PORT = 5176;
const BASE_URL = `http://localhost:${PORT}`;

const owner = { name: 'Renan & Tina', email: 'owner@prophetops.com', role: 'Owner / Management', defaultPath: '/home' };
const staff = { name: 'Casey Staff', email: 'staff@prophetops.com', role: 'Staff', defaultPath: '/bookings' };

// Business date 13 October 2026. Bookings stop at July 2026, so August and September are
// unrecorded and the forecast runs August 2026 to January 2027, with October inside it.
const forecast = {
  method: 'Holt-Winters',
  seasonLength: 12,
  horizon: 6,
  ok: true,
  accuracy: 76,
  params: { alpha: 0.4, beta: 0.1, gamma: 0.3 },
  metrics: { mae: 250000, rmse: 310000, mape: 24.2, sampleSize: 25 },
  baselines: { seasonalNaiveMae: 300000, naiveMae: 320000 },
  insight: { direction: 'up', changePercent: 3, peakMonth: 'December 2026', peakValue: 2100000, notes: [] },
  dataSource: {
    status: 'live',
    usingLiveRecords: true,
    usingSample: false,
    label: 'Live booking history',
    liveMonthsAvailable: 37,
    recordedMonths: 37,
    minimumMonths: 24,
    filledMonths: 0,
    lastRecordedMonth: 'July 2026',
  },
  history: [
    { label: 'M-2', month: 'May', value: 2100000 },
    { label: 'M-1', month: 'Jun', value: 1200000 },
    { label: 'M0', month: 'Jul', value: 451500 },
  ],
  steps: [
    { step: 1, month: 'Aug', monthLabel: 'August 2026', value: 1370000, lower: 900000, upper: 1840000 },
    { step: 2, month: 'Sep', monthLabel: 'September 2026', value: 1140000, lower: 600000, upper: 1680000 },
    { step: 3, month: 'Oct', monthLabel: 'October 2026', value: 1310000, lower: 557000, upper: 2070000 },
    { step: 4, month: 'Nov', monthLabel: 'November 2026', value: 1610000, lower: 800000, upper: 2420000 },
    { step: 5, month: 'Dec', monthLabel: 'December 2026', value: 2100000, lower: 1120000, upper: 3070000 },
    { step: 6, month: 'Jan', monthLabel: 'January 2027', value: 1340000, lower: 300000, upper: 2380000 },
  ],
};

// The same months as counts. Passengers dip in September and November, so the January peak is a
// peak, not a steady climb; bookings fall after a December peak.
function countForecast(measure, values) {
  const counting = measure === 'bookings';
  return {
    ...forecast,
    measure,
    unit: measure,
    insight: { ...forecast.insight, notes: [] },
    metrics: { mae: counting ? 1.33 : 20.2, rmse: counting ? 1.8 : 26.4, mape: counting ? 31.8 : 35.2, sampleSize: 25 },
    baselines: { seasonalNaiveMae: counting ? 1.6 : 24.1, naiveMae: 2 },
    history: [
      { label: 'M-2', month: 'May', value: counting ? 9 : 139 },
      { label: 'M-1', month: 'Jun', value: counting ? 4 : 38 },
      { label: 'M0', month: 'Jul', value: counting ? 2 : 21 },
    ],
    steps: forecast.steps.map((s, i) => ({
      ...s,
      value: values[i],
      lower: Math.max(0, values[i] * 0.45),
      upper: values[i] * 1.6,
    })),
  };
}

const passengerForecast = countForecast('passengers', [77, 67, 100, 82, 97, 105]);
const bookingForecast = countForecast('bookings', [4.4, 3.9, 5.4, 4.2, 7.6, 6.1]);

const dashboard = {
  totalsScope: 'lifetime',
  excludesVoided: true,
  revenue: 54000000,
  costs: 36000000,
  estimatedProfit: 18000000,
  bookings: 197,
  packages: 4,
  expenses: 3,
  forecast: { method: 'Holt-Winters', horizon: 6, ok: true, status: 'live', accuracy: 76, mape: 24.2, nextValue: 1370000, direction: 'up', changePercent: 3, peakMonth: 'December 2026', peakValue: 2100000, dataSource: forecast.dataSource },
  thisMonth: {
    current: { from: '2026-10-01', to: '2026-10-13', revenue: 12000, bookings: 1, expenses: 0 },
    previous: { from: '2026-09-01', to: '2026-09-13', revenue: 0, bookings: 0, expenses: 0 },
  },
  lowStockPackages: [],
  pendingPayments: { count: 0, amount: 0 },
  recentBookings: [],
  lastUpdated: 'Oct 13, 2026',
};

const bookings = [
  { id: 'BKG-1', backendId: 1, revision: 1, ds: '2026-10-05', y: 2, client: 'Bravo Travel', package: 'Boracay', packageId: 'PKG-1', entryType: 'Package preset', destination: 'Boracay', grossRevenue: 12000, paymentStatus: 'Paid', bookingStatus: 'Confirmed', staffAssigned: null, source: 'Package preset', notes: null, voided: false },
  { id: 'BKG-2', backendId: 2, revision: 1, ds: '2026-10-06', y: 2, client: 'Voided Client', package: 'Boracay', packageId: 'PKG-1', entryType: 'Package preset', destination: 'Boracay', grossRevenue: 500000, paymentStatus: 'Paid', bookingStatus: 'Confirmed', staffAssigned: null, source: 'Package preset', notes: null, voided: true },
  { id: 'BKG-3', backendId: 3, revision: 1, ds: '2026-07-20', y: 3, client: 'Charlie Group', package: 'Boracay', packageId: 'PKG-1', entryType: 'Package preset', destination: 'Boracay', grossRevenue: 90000, paymentStatus: 'Paid', bookingStatus: 'Confirmed', staffAssigned: null, source: 'Package preset', notes: null, voided: false },
];

const packages = [
  { id: 'PKG-1', backendId: 1, revision: 1, packageName: 'Alpha Escape', destination: 'Palawan', duration: '3D2N', basePrice: 10000, inclusions: null, availableSlots: 2, soldCount: 40, reservedCount: 0, status: 'Critical', imageUrl: null },
  { id: 'PKG-2', backendId: 2, revision: 1, packageName: 'Beta Retreat', destination: 'Cebu', duration: '4D3N', basePrice: 18000, inclusions: null, availableSlots: 30, soldCount: 5, reservedCount: 0, status: 'Normal', imageUrl: null },
];

const lowStockPackages = [{ ...packages[0], code: packages[0].id }];
const onePayment = { count: 1, amount: 12000 };

const expenses = [
  { id: 'EXP-1', backendId: 1, date: '2025-12-04', category: 'Tour operations', amount: 300000, relatedPackage: 'Peak season', paymentStatus: 'Paid', notes: null, voided: false },
  { id: 'EXP-2', backendId: 2, date: '2026-01-06', category: 'Marketing', amount: 50000, relatedPackage: 'Flyers', paymentStatus: 'Paid', notes: null, voided: false },
  { id: 'EXP-3', backendId: 3, date: '2026-06-15', category: 'Overhead', amount: 40000, relatedPackage: 'Office', paymentStatus: 'Paid', notes: null, voided: false },
];

async function route(page, user = owner, dashboardReply = () => dashboard) {
  const forecastRequests = [];
  const json = (body) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  await page.route('**/api/auth/me', (r) => r.fulfill(json(user)));
  await page.route('**/api/app/config', (r) => r.fulfill(json({ today: '2026-10-13', timeZone: 'Asia/Manila' })));
  await page.route('**/api/dashboard', (r) => r.fulfill(json(dashboardReply())));
  await page.route('**/api/forecast**', (r) => {
    const url = r.request().url();
    forecastRequests.push(url);
    if (user.role === 'Staff') return r.fulfill({ status: 403, body: '' });
    const measure = new URL(url).searchParams.get('measure') ?? 'revenue';
    return r.fulfill(json(measure === 'passengers' ? passengerForecast : measure === 'bookings' ? bookingForecast : forecast));
  });
  await page.route('**/api/forecast/packages**', (r) => r.fulfill(json({ ok: false, packages: [] })));
  await page.route('**/api/forecast/scenario**', (r) => r.fulfill(json({ ok: false, reason: 'No expense history.' })));
  // The summary and details share this evaluation.
  await page.route('**/api/forecast/evaluation**', (r) => {
    if (user.role === 'Staff') return r.fulfill({ status: 403, body: '' });
    const measure = new URL(r.request().url()).searchParams.get('measure') ?? 'revenue';
    return r.fulfill(json({
      method: 'Rolling-origin test', measure, unit: measure === 'revenue' ? 'PHP' : measure, ok: false,
      reason: 'The test needs two full seasonal cycles to learn from and at least one later month to check.',
      seasonLength: 12, horizon: 6, monthsAvailable: 24, monthsRequired: 25, origins: 0,
      dataSource: forecast.dataSource, byHorizon: [], overall: null, points: [],
    }));
  });
  await page.route('**/api/activity**', (r) => r.fulfill(json([])));
  await page.route('**/api/bookings', (r) => r.fulfill(json({ bookings, packages })));
  await page.route('**/api/inventory', (r) => r.fulfill(json(packages)));
  await page.route('**/api/expenses', (r) => r.fulfill(json(expenses)));
  return forecastRequests;
}

function waitForServer(url, timeoutMs = 20000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    function ping() {
      http.get(url, () => resolve()).on('error', () => {
        if (Date.now() - start > timeoutMs) reject(new Error(`Server at ${url} did not start within ${timeoutMs}ms`));
        else setTimeout(ping, 300);
      });
    }
    ping();
  });
}

const squash = (text) => text.replace(/\s+/g, ' ').trim();

test('The forecast leads Home and follows into the record pages', async (t) => {
  let serverProcess = null;
  let browser = null;

  t.before(async () => {
    serverProcess = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], {
      shell: true,
      cwd: __dirname + '/..',
      stdio: 'pipe',
    });
    await waitForServer(BASE_URL);
    browser = await chromium.launch({ headless: true });
  });

  t.after(async () => {
    if (browser) await browser.close();
    if (serverProcess) {
      if (process.platform === 'win32') {
        try {
          spawnSync('taskkill', ['/pid', String(serverProcess.pid), '/f', '/t'], { stdio: 'ignore' });
        } catch (_) {}
      }
      try {
        serverProcess.stdout?.destroy();
        serverProcess.stderr?.destroy();
        serverProcess.kill('SIGKILL');
      } catch (_) {}
    }
    setTimeout(() => process.exit(process.exitCode || 0), 100);
  });

  await t.test('1. Home says what the forecast expects, how it was made, and what is missing from it', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await route(page);
    await page.goto(`${BASE_URL}/home`);
    const figures = page.locator('.forecast-figures');
    await figures.waitFor();
    const total = figures.locator('.forecast-total');
    const month = figures.locator('.forecast-month');
    const range = figures.locator('.forecast-range');
    assert.equal(squash(await total.innerText()), '6-month total ₱8.87M');
    assert.equal(squash(await month.innerText()), 'Peak · December 2026 ₱2.10M');
    assert.equal(squash(await range.innerText()), '80% range for December ₱1.12M – ₱3.07M');

    const months = page.locator('.month-controls .forecast-choice');
    assert.equal(await months.count(), 6);
    assert.match(squash(await months.first().innerText()), /Aug 2026/);
    assert.doesNotMatch(await months.first().getAttribute('aria-label'), /above|below|Level with/);
    const selected = page.locator('.forecast-choice[aria-pressed="true"]');
    assert.match(await selected.getAttribute('aria-label'), /December 2026.*2,100,000/);
    assert.equal(await page.locator('.peak-marker').count(), 1);
    await page.getByRole('button', { name: 'Previous month' }).click();
    assert.match(await selected.getAttribute('aria-label'), /November 2026/);
    assert.equal(squash(await month.innerText()), 'November 2026 ₱1.61M');
    await months.last().click();
    assert.match(await selected.getAttribute('aria-label'), /January 2027.*36.2% below Dec 2026/);
    assert.match(await page.locator('.chart-tooltip-group').textContent(), /36.2% below Dec 2026/);
    await page.keyboard.press('ArrowLeft');
    assert.equal(await months.nth(4).evaluate(el => document.activeElement === el), true);
    assert.match(await selected.getAttribute('aria-label'), /30.4% above Nov 2026/);
    await page.keyboard.press('ArrowRight');
    assert.equal(squash(await range.innerText()), '80% range for January ₱300k – ₱2.38M');
    assert.equal(await page.getByRole('button', { name: 'Next month' }).getAttribute('aria-disabled'), 'true');
    await page.keyboard.press('Escape');
    assert.match(await selected.getAttribute('aria-label'), /December 2026/);

    // The chart drives both month-specific figures. The total and period stay fixed.
    const august = page.locator('.month-target').nth(forecast.history.length);
    await august.hover();
    assert.equal(squash(await month.innerText()), 'August 2026 ₱1.37M');
    assert.equal(squash(await range.innerText()), '80% range for August ₱900k – ₱1.84M');
    await august.click();
    await page.getByRole('button', { name: 'Next month' }).click();
    assert.equal(squash(await month.innerText()), 'September 2026 ₱1.14M');
    assert.equal(squash(await range.innerText()), '80% range for September ₱600k – ₱1.68M');
    assert.equal(squash(await total.innerText()), '6-month total ₱8.87M');
    await page.keyboard.press('Escape');
    assert.equal(squash(await month.innerText()), 'Peak · December 2026 ₱2.10M');
    assert.ok((await page.locator('.overview-subtitle').innerText()).includes('Holt-Winters'), 'The method is named');
    assert.ok((await page.locator('.overview-subtitle').innerText()).includes('37 months of bookings to July 2026'));
    assert.match(await page.locator('.details-chip').innerText(), /December 2026 · ₱2\.10M/);
    assert.match(await page.locator('.overview-period').innerText(), /August 2026 – January 2027/);
    const gap = squash(await page.locator('.forecast-gap').innerText());
    assert.ok(gap.includes('No bookings are recorded for August–September 2026'), gap);
    assert.ok(gap.includes('so the forecast is based on bookings up to July 2026'), gap);
    await page.close();
  });

  await t.test('Forecast arrows follow the focused button even when a different month is selected', async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await route(page);
    await page.goto(BASE_URL + '/home');
    const choices = page.locator('.forecast-choice');
    const summary = page.locator('.forecast-month');
    const focused = page.locator('.forecast-choice:focus');
    await page.getByRole('button', { name: 'Previous month' }).focus();
    await page.keyboard.press('Tab');
    assert.match(await focused.getAttribute('aria-label'), /August 2026/);
    assert.match(await summary.innerText(), /December 2026/);

    await page.keyboard.press('ArrowRight');
    assert.match(await focused.getAttribute('aria-label'), /September 2026/);
    assert.equal(await focused.getAttribute('aria-pressed'), 'true');
    assert.equal(squash(await summary.innerText()), 'September 2026 ₱1.14M');
    assert.match(await page.locator('.forecast-range').innerText(), /₱600k – ₱1.68M/);
    await page.keyboard.press('ArrowLeft');
    assert.match(await focused.getAttribute('aria-label'), /August 2026/);

    // Even a preview under the mouse must not move the keyboard's starting point.
    await choices.nth(3).focus();
    await page.locator('.month-target').last().hover();
    await page.keyboard.press('ArrowLeft');
    assert.match(await focused.getAttribute('aria-label'), /October 2026/);
    assert.match(await summary.innerText(), /October 2026/);
    await choices.first().focus();
    await page.keyboard.press('ArrowLeft');
    await page.locator('.month-target:focus').waitFor();
    assert.match(await page.locator('.month-target:focus').getAttribute('aria-label'), /July 2026/);
    await page.close();
  });

  await t.test('A flat projection has no false peak and its range follows the selected month on touch', async () => {
    const page = await browser.newPage({ viewport: { width: 375, height: 812 }, hasTouch: true });
    await route(page);
    const steps = forecast.steps.map(item => ({ ...item, value: 1710000 }));
    await page.route('**/api/forecast', r => r.fulfill({ json: { ...forecast, steps } }));
    await page.goto(BASE_URL + '/home');
    const figures = page.locator('.forecast-figures');
    await figures.waitFor();
    assert.doesNotMatch(await figures.innerText(), /peak/i);
    assert.equal(await page.locator('.peak-marker').count(), 0);
    await page.locator('.forecast-choice').nth(3).tap();
    assert.match(await figures.innerText(), /Nov 2026/);
    assert.match(await page.locator('.chart-tooltip-group').textContent(), /Level with Oct 2026/);
    assert.match(await figures.innerText(), /₱800k – ₱2.42M/);
    await page.locator('.month-target').nth(forecast.history.length + 4).tap();
    assert.match(await figures.innerText(), /Dec 2026/);
    assert.match(await figures.innerText(), /₱1.12M – ₱3.07M/);
    assert.match(await figures.innerText(), /₱10.26M/);
    await page.close();
  });

  await t.test('2. Each forecast month links to spending a year earlier exactly once', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await route(page);
    await page.goto(`${BASE_URL}/home`);
    await page.waitForSelector('.rec-next');

    assert.ok((await page.locator('.rec-section-title').innerText()).includes('Decisions to review'));
    const links = page.locator('.brief-action, .rec-next');
    assert.equal(await links.count(), 2);
    assert.equal(await links.last().getAttribute('href'), '/expenses?period=custom&from=2026-01-01&to=2026-01-31');
    const peakLink = links.first();
    assert.equal(squash(await peakLink.innerText()), 'Compare with December 2025 spending');
    assert.equal(await peakLink.getAttribute('href'), '/expenses?period=custom&from=2025-12-01&to=2025-12-31');

    // The decision heading is a real button, so the chart highlight works from the keyboard.
    const toggle = page.locator('.rec-toggle').first();
    await toggle.focus();
    await page.keyboard.press('Enter');
    assert.equal(await toggle.getAttribute('aria-pressed'), 'true');

    await peakLink.click();
    await page.waitForURL('**/expenses?period=custom&from=2025-12-01&to=2025-12-31');
    await page.waitForSelector('.records-table');
    assert.deepEqual(await page.locator('.records-table .row-open').allInnerTexts(), ['Tour operations']);
    await page.close();
  });

  await t.test('3. The sidebar keeps this month\'s forecast in view for the owner', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await route(page);
    await page.goto(`${BASE_URL}/packages`);
    const pulse = page.locator('.forecast-pulse');
    await pulse.waitFor();
    const text = squash(await pulse.innerText());
    assert.ok(text.includes('This month') && text.includes('₱1.31M'), text);
    assert.ok(text.includes('Peak December 2026'), text);
    await pulse.click();
    await page.waitForURL('**/home');
    await page.locator('.overview-tool').waitFor();
    assert.equal(await page.locator('.forecast-pulse').count(), 0, 'Home is the forecast itself, so the sidebar does not repeat it');
    await page.close();
  });

  await t.test('4. Bookings compares this month with its forecast, without counting voided bookings', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await route(page);
    await page.goto(`${BASE_URL}/bookings`);
    const band = page.locator('.forecast-band');
    // Wide screens show the band whole, with nothing to open first.
    await band.locator('.pace-row', { hasText: 'Expected this month' }).waitFor();
    const text = squash(await band.innerText());
    assert.ok(text.includes('How October is going'), text);
    // Two plain lines: what has come in so far, and what the forecast expects for the whole month.
    assert.ok(text.includes('So far ₱12k from 1 booking'), "Only this month's active booking counts: " + text);
    assert.ok(text.includes('Expected this month ₱1.31M from about 5 bookings'), text);
    assert.ok(!text.includes('likely'), 'No range to decode in the band: ' + text);
    // The day of the month says how far in the month is.
    assert.match(text, /Day \d+ of 31/);
    assert.ok(
      text.includes('No bookings are recorded for August–September 2026, so the forecast is based on bookings up to July 2026.'),
      text,
    );
    await page.close();
  });

  await t.test('5. Staff see no forecast anywhere, and nothing asks for one', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const requests = await route(page, staff);
    for (const path of ['/bookings', '/packages']) {
      await page.goto(`${BASE_URL}${path}`);
      await page.waitForSelector('.records-table');
      await page.waitForTimeout(300);
      assert.equal(await page.locator('.forecast-band, .forecast-pulse').count(), 0, `${path} shows no forecast to Staff`);
    }
    assert.equal(requests.length, 0, 'Staff never request the forecast');
    await page.close();
  });

  await t.test('6. Packages shows the outlook beside the slots, one fact a line', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await route(page);
    await page.goto(`${BASE_URL}/packages`);
    const band = page.locator('.forecast-band');
    await band.getByText('Busiest month', { exact: true }).waitFor();
    const text = squash(await band.innerText());
    assert.ok(text.includes('Agency demand'), text);
    assert.ok(text.includes('Busiest month January 2027 About 105 passengers expected'), text);
    assert.ok(!text.includes('Open slots'), text);
    assert.match(await band.locator('.outlook-note').innerText(), /whole agency/);
    assert.match(squash(await page.locator('.ledger-stat', { hasText: 'Open slots today' }).innerText()), /Open slots today 32/);
    assert.equal(await band.locator('.outlook-month').count(), 6);
    assert.equal(squash(await band.locator('.outlook-month.peak .outlook-month-label').innerText()), 'Jan 27');
    assert.equal(squash(await band.locator('.outlook-month.current .outlook-month-label').innerText()), 'Oct');
    await page.close();
  });

  await t.test('7. Expenses lists the spending decisions and opens last year\'s month in place', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await route(page);
    await page.goto(`${BASE_URL}/expenses`);
    const band = page.locator('.forecast-band');
    await band.locator('.guide-total').waitFor();
    assert.equal(await band.locator('.guide').isVisible(), false);
    await band.getByRole('button', { name: /Adjust estimate|Show comparisons/ }).click();
    await band.locator('.guide-list').waitFor();
    assert.match(squash(await band.innerText()), /same month a year earlier/);
    assert.deepEqual(
      (await band.locator('.guide-list .guide-action').allInnerTexts()).map(squash),
      ['December 2026', 'January 2027'],
    );
    // Two suggestions about December share one button, on the first of them.
    assert.deepEqual(
      (await band.locator('.guide-list .guide-button').allInnerTexts()).map(squash),
      ['Show December 2025', 'Show January 2026'],
    );
    const link = band.getByRole('link', { name: 'See the forecast' });
    assert.equal(await link.getAttribute('href'), '/home');

    const button = band.locator('.guide-button', { hasText: 'January 2026' });
    assert.equal(squash(await button.innerText()), 'Show January 2026');
    await button.click();
    await page.waitForURL(/from=2026-01-01&to=2026-01-31/);
    assert.equal(await button.getAttribute('aria-pressed'), 'true');
    assert.deepEqual(await page.locator('.records-table .row-open').allInnerTexts(), ['Marketing']);
    await page.close();
  });

  await t.test('7b. A month from the suggestions shows all of that month, whatever was searched before', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await route(page);
    // A search and the pending filter that would hide January's only expense.
    await page.goto(`${BASE_URL}/expenses?q=Overhead&pending=1`);
    const band = page.locator('.forecast-band');
    await band.getByRole('button', { name: /Adjust estimate|Show comparisons/ }).click();
    await band.locator('.guide-list').waitFor();
    await band.locator('.guide-button', { hasText: 'January 2026' }).click();
    await page.waitForURL(/from=2026-01-01&to=2026-01-31/);
    const query = new URL(page.url()).searchParams;
    assert.equal(query.get('q'), null, page.url());
    assert.equal(query.get('pending'), null, page.url());
    assert.equal(await page.locator('.ledger-tools .search-field input').inputValue(), '');
    assert.deepEqual(await page.locator('.records-table .row-open').allInnerTexts(), ['Marketing']);
    await page.close();
  });

  await t.test('9. Home keeps the two daily queues near the revenue forecast, with no data switcher', async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const requests = await route(page, owner, () => ({
      ...dashboard, pendingPayments: { count: 10, amount: 1789900 }, lowStockPackages,
    }));
    await page.goto(`${BASE_URL}/home?measure=passengers`);
    await page.locator('.overview-title', { hasText: 'Revenue forecast' }).waitFor();
    assert.equal(await page.getByRole('group', { name: 'What to forecast' }).count(), 0);
    assert.ok(requests.every((url) => !url.includes('measure=passengers')));
    const nav = page.locator('.overview-brief .attention-links');
    assert.equal(await nav.getByRole('link').count(), 2);
    const payments = nav.getByRole('link', { name: /10 unpaid bookings/ });
    assert.equal(await payments.getAttribute('href'), '/bookings?payment=unpaid');
    assert.equal(await nav.getByRole('link', { name: /1 package low on slots/i }).getAttribute('href'), '/packages?stock=low');
    for (const width of [1280, 390, 320]) {
      await page.setViewportSize({ width, height: 720 });
      assert.ok(await page.locator('.forecast-choice').evaluateAll(els => els.length === 6 && els.every(el => {
        const rect = el.getBoundingClientRect();
        return rect.width >= 44 && rect.height >= 44 && rect.right <= innerWidth && rect.left >= 0;
      })), 'All six forecast months are directly reachable at ' + width);
      const box = await nav.boundingBox();
      const figures = await page.locator('.forecast-figures').boundingBox();
      assert.ok(figures.y + figures.height < 305, JSON.stringify(figures));
      assert.ok(await page.locator('.forecast-figures dd').evaluateAll(els => els.every(el =>
        el.scrollWidth <= el.clientWidth + 1 && el.clientHeight <= parseFloat(getComputedStyle(el).lineHeight) + 1
      )), 'Each forecast value stays on one line');
      assert.ok(box.y + box.height < 340 && box.x >= 0 && box.x + box.width <= width, JSON.stringify(box));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    }
    await page.setViewportSize({ width: 1280, height: 720 });
    await payments.focus();
    assert.ok(await payments.evaluate(el => el === document.activeElement));
    await page.keyboard.press('Enter');
    await page.waitForURL('**/bookings?payment=unpaid');
    await page.close();
  });

  await t.test('9b. Only a queue with work opens from Home, including a single booking or package', async () => {
    const page = await browser.newPage({ viewport: { width: 320, height: 720 }, hasTouch: true });
    let reply;
    await route(page, owner, () => reply);
    const nav = page.locator('.overview-brief .attention-links');
    for (const [counts, name, href] of [
      [{ pendingPayments: onePayment }, /1 unpaid booking\b/i, '/bookings?payment=unpaid'],
      [{ lowStockPackages }, /1 package low on slots/i, '/packages?stock=low'],
    ]) {
      reply = { ...dashboard, ...counts };
      await page.goto(`${BASE_URL}/home`);
      const link = nav.getByRole('link', { name });
      await link.waitFor();
      assert.equal(await nav.locator('a').count(), 1);
      assert.equal(await link.getAttribute('href'), href);
      const box = await link.boundingBox();
      assert.ok(box.height >= 44 && box.x >= 0 && box.x + box.width <= 320, JSON.stringify(box));
      await link.tap();
      await page.waitForURL(BASE_URL + href);
    }
    await page.close();
  });

  await t.test('9c. No outstanding work and no records are distinct states without inactive links', async () => {
    const page = await browser.newPage();
    let reply;
    await route(page, owner, () => reply);
    for (const [records, status, unexpected] of [
      [dashboard, /All clear/i, /No bookings or packages yet/i],
      [{ ...dashboard, bookings: 0, packages: 0, expenses: 0 }, /No bookings or packages yet/i, /All clear/i],
    ]) {
      reply = records;
      await page.goto(`${BASE_URL}/home`);
      const nav = page.locator('.overview-brief .attention-links');
      await nav.waitFor();
      for (const width of [1280, 320]) {
        await page.setViewportSize({ width, height: 720 });
        assert.match(squash(await nav.innerText()), status);
        assert.match(squash(await page.locator('.inbox-panel').innerText()), status);
        assert.equal(await page.locator('.inbox-start a[href="/packages?new=1"]').count(), records === dashboard ? 0 : 1);
        assert.doesNotMatch(await nav.innerText(), unexpected);
        assert.equal(await nav.locator('a, [role="link"]').count(), 0);
        assert.ok(await nav.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
      }
    }
    await page.close();
  });

  await t.test('9d. Incomplete counts preserve known shortcuts and recover from the dashboard on Retry', async () => {
    const page = await browser.newPage({ hasTouch: true });
    let reply;
    await route(page, owner, () => reply);
    const nav = page.locator('.overview-brief .attention-links');
    for (const [missing, width, known, href] of [
      ['pendingPayments', 320, { lowStockPackages }, '/packages?stock=low'],
      ['lowStockPackages', 1280, { pendingPayments: onePayment }, '/bookings?payment=unpaid'],
      ['pendingPayments', 1280, {}, null],
      ['lowStockPackages', 320, {}, null],
    ]) {
      reply = { ...dashboard, ...known, [missing]: undefined };
      await page.setViewportSize({ width, height: 720 });
      await page.goto(`${BASE_URL}/home`);
      await nav.waitFor();
      assert.match(await nav.innerText(), /unavailable/i);
      assert.doesNotMatch(await nav.innerText(), /All clear/i);
      assert.equal(await nav.getByRole('link').count(), href ? 1 : 0);
      if (href) assert.equal(await nav.getByRole('link').getAttribute('href'), href);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));

      reply = { ...dashboard, pendingPayments: onePayment, lowStockPackages };
      const retry = nav.getByRole('button', { name: /Retry/i });
      assert.ok(await retry.evaluate(el => getComputedStyle(el).whiteSpace === 'nowrap'), 'Retry stays on one line');
      const response = page.waitForResponse('**/api/dashboard');
      if (width === 320) await retry.tap();
      else await retry.press('Enter');
      await response;
      await nav.getByRole('link').nth(1).waitFor();
      assert.equal(await nav.getByRole('link').count(), 2);
      assert.doesNotMatch(await nav.innerText(), /unavailable|Retry|All clear/i);
    }
    await page.close();
  });

  await t.test('9e. A failed refresh retires a previous all-clear until a fresh check succeeds', async () => {
    const page = await browser.newPage();
    await route(page);
    await page.goto(BASE_URL + '/home');
    await page.locator('.feed-empty').waitFor();
    const nav = page.locator('.attention-links');
    assert.match(await nav.innerText(), /All clear/);
    await page.route('**/api/activity**', r => r.fulfill({ json: [{
      at: '2026-10-12T07:40:00Z', actor: owner.email, action: 'Created', entityType: 'Booking', entityCode: 'BKG-4',
    }] }));
    await page.route('**/api/dashboard', r => r.fulfill({ status: 503, json: { message: 'Unavailable' } }), { times: 1 });
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await nav.getByText(/outdated/).waitFor();
    assert.doesNotMatch(await page.locator('.inbox-panel').innerText(), /All clear/);
    await page.locator('.inbox-panel').getByRole('button', { name: 'Retry' }).click();
    await nav.getByText(/All clear/).waitFor();
    assert.equal(await page.locator('.inbox-warning').count(), 0);
    await page.close();
  });

  await t.test('9f. Invalid queues never imply a zero balance, and wide counts still fit on phones', async () => {
    const page = await browser.newPage({ viewport: { width: 320, height: 760 } });
    let reply;
    await route(page, owner, () => reply);
    for (const pendingPayments of [null, { count: -1 }, { count: '0' }, { count: 1, amount: null }]) {
      reply = { ...dashboard, pendingPayments };
      await page.goto(BASE_URL + '/home');
      await page.locator('.attention-links').waitFor();
      assert.match(await page.locator('.inbox-panel').innerText(), /unavailable/i);
      assert.doesNotMatch(await page.locator('.inbox-panel').innerText(), /All clear|₱0/);
    }
    reply = { ...dashboard, bookings: 12345, pendingPayments: { count: 12345, amount: 5000000 },
      lowStockPackages: [{ ...lowStockPackages[0], packageName: 'Cebu and Bohol Combo with island hopping' }] };
    await page.goto(BASE_URL + '/home');
    await page.locator('.attention-links').waitFor();
    assert.match(await page.locator('.attention-links').innerText(), /12,345/);
    assert.ok(await page.locator('.inbox-main').evaluateAll(items =>
      items.length === 2 && items.every(el => el.scrollWidth <= el.clientWidth + 1)), 'Package names fit beside the chevron');
    assert.ok(await page.locator('.attention-links a').evaluateAll(links =>
      links.length === 2 && links.every(a => a.scrollWidth <= a.clientWidth + 1 && a.clientHeight >= 44)));
    await page.close();
  });

  await t.test('10. The monthly breakdown uses revenue even on an older count link', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await route(page);
    await page.goto(`${BASE_URL}/home?measure=bookings#forecast-details`);
    await page.waitForSelector('#forecast-details[open] .step-panel');
    const details = squash(await page.locator('#forecast-details').innerText());
    assert.ok(details.includes('Forecast revenue'), details);
    assert.ok(details.includes('Booking revenue (₱)'), details);
    assert.ok(details.includes('Average miss in pesos (MAE) ₱250,000'), details);
    assert.ok(details.includes('not profit, cash received or passenger numbers'), details);
    await page.close();
  });

  await t.test('11. On phones the bands fold to one line and open on request', async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await route(page);
    await page.goto(`${BASE_URL}/expenses`);
    const band = page.locator('.forecast-band');
    await band.waitFor();
    await band.locator('.guide-total').waitFor();
    assert.equal(await band.locator('.guide').isVisible(), false, 'Folded by default');
    await band.getByRole('button', { name: /Adjust estimate|Show comparisons/ }).click();
    assert.equal(await band.locator('.guide').isVisible(), true);
    assert.equal(await band.locator('.guide-button').count(), 2);
    assert.equal(await page.locator('.forecast-pulse').isVisible(), false, 'No sidebar forecast at phone width');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 0, `Scrolls sideways by ${overflow}px`);
    await page.close();
  });

  await t.test('12. Wide screens show each band whole; a phone folds it to one line until it is opened', async () => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    await route(page);
    for (const [path, content] of [['/packages', '.outlook-facts dt'], ['/bookings', '.pace']]) {
      await page.goto(`${BASE_URL}${path}`);
      const band = page.locator('.forecast-band');
      await band.locator(content).first().waitFor();
      assert.equal(await band.getByRole('button', { name: /Show details|Hide details/ }).count(), 0, `${path}: nothing to open`);
      assert.equal(await band.locator('.band-summary').count(), 0, `${path}: no folded line`);
    }

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${BASE_URL}/packages`);
    const band = page.locator('.forecast-band');
    const summary = band.locator('.band-summary');
    await summary.waitFor();
    assert.ok(squash(await summary.innerText()).startsWith('Peak January 2027, about 105 passengers'), await summary.innerText());
    assert.equal(await band.locator('.outlook').isVisible(), false, 'Folded on a phone, so the list comes first');
    await band.getByRole('button', { name: 'Show details' }).click();
    assert.equal(await band.locator('.outlook').isVisible(), true);
    await context.close();
  });

  await t.test('Short desktop windows keep every page and Log out fully reachable in both sidebar modes', async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 460 }, reducedMotion: 'reduce' });
    await route(page);
    await page.goto(BASE_URL + '/bookings');
    const sidebar = page.locator('#app-sidebar');
    await sidebar.locator('.forecast-pulse').waitFor();
    const links = sidebar.locator('.sidebar-nav a, .sidebar-logout');
    assert.equal(await links.count(), 6);
    for (const collapsed of [false, true]) {
      if (collapsed) {
        await sidebar.getByRole('button', { name: 'Collapse sidebar' }).click();
        await page.waitForFunction(() => document.querySelector('#app-sidebar').offsetWidth === 68);
      }
      for (const height of [460, 500]) {
        await page.setViewportSize({ width: 1280, height });
        for (const item of await links.all()) {
          const rect = await item.evaluate(el => {
            el.focus();
            el.scrollIntoView({ block: 'nearest', behavior: 'instant' });
            const r = el.getBoundingClientRect();
            const nav = el.closest('nav') ?? el.closest('aside');
            const bounds = nav.getBoundingClientRect();
            return {
              name: el.textContent.trim(), height: r.height,
              visible: Math.min(r.bottom, bounds.bottom, innerHeight) - Math.max(0, r.top, bounds.top),
              focus: document.activeElement === el,
              width: r.width, within: r.left >= 0 && r.right <= el.closest('aside').getBoundingClientRect().right + 1,
            };
          });
          assert.ok(rect.focus && rect.height >= 40 && rect.visible >= rect.height - 1, JSON.stringify(rect));
          assert.ok(rect.within && rect.width >= 36, JSON.stringify(rect));
        }
      }
    }
    await page.close();
  });

  await t.test('14. On wide screens the sidebar folds to its icons, names each on hover, and stays folded', async () => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    const name = 'Maria Alejandra de la Cruz Santos-Rivera';
    await route(page, { ...owner, name });
    await page.goto(`${BASE_URL}/expenses`);
    await page.locator('.forecast-pulse').waitFor();
    const sidebar = page.locator('#app-sidebar');
    const width = async () => Math.round((await sidebar.boundingBox()).width);
    const mainWidth = async () => Math.round((await page.locator('#main-content').boundingBox()).width);
    assert.equal(await width(), 232);
    const before = await mainWidth();

    const fold = page.getByRole('button', { name: 'Collapse sidebar' });
    assert.equal(await fold.getAttribute('aria-expanded'), 'true');
    await fold.click();
    const unfold = page.getByRole('button', { name: 'Expand sidebar' });
    assert.equal(await unfold.getAttribute('aria-expanded'), 'false');
    await page.waitForFunction(() => document.querySelector('#app-sidebar').getBoundingClientRect().width === 68);
    assert.ok((await mainWidth()) > before, 'The page gets the room the sidebar gave up');

    // The words go, the names stay: every link and button still says what it is.
    const bookings = page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Bookings' });
    assert.ok(await bookings.isVisible());
    const labelWidths = await page.locator('.sidebar .nav-label').evaluateAll((labels) => labels.map((l) => l.getBoundingClientRect().width));
    assert.ok(labelWidths.length > 0 && labelWidths.every((w) => w <= 1), `Labels still show: ${labelWidths}`);
    assert.ok(await page.locator('.sidebar').getByRole('button', { name: 'Log out' }).isVisible());
    assert.ok(squash(await page.locator('.forecast-pulse').innerText()).includes('₱1.3M'), 'This month’s figure stays in view');

    await bookings.hover();
    const tip = page.locator('.rail-tip');
    await tip.waitFor();
    assert.equal(squash(await tip.innerText()), 'Bookings');
    await sidebar.locator('.sidebar-account-identity').hover();
    await tip.filter({ hasText: name }).waitFor();
    assert.equal(squash(await tip.innerText()), `${name} · Owner`);
    assert.ok(await tip.evaluate((el) => {
      const bounds = el.getBoundingClientRect();
      return el.scrollWidth <= el.clientWidth && bounds.top >= 0 && bounds.bottom <= innerHeight;
    }), 'The entire account name and role fit in the sidebar label');
    await page.locator('.sidebar-search').focus();
    await tip.filter({ hasText: 'Search' }).waitFor();
    await page.mouse.move(700, 500);
    await page.locator('#main-content').focus();
    await tip.waitFor({ state: 'detached' });

    // Kept for the next visit on this device, and never in the way of the tab bar on narrow screens.
    await page.reload();
    await page.locator('.forecast-pulse').waitFor();
    assert.equal(await width(), 68);
    await page.setViewportSize({ width: 800, height: 900 });
    await page.waitForFunction(() => !document.querySelector('.app-shell.sidebar-collapsed'));
    assert.ok(await page.locator('.tab-bar').isVisible());
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByRole('button', { name: 'Expand sidebar' }).click();
    await page.waitForFunction(() => document.querySelector('#app-sidebar').getBoundingClientRect().width === 232);
    assert.ok(await page.locator('.sidebar .nav-label', { hasText: 'Bookings' }).isVisible());
    await context.close();
  });
});
