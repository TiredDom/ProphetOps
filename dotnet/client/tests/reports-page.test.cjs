const test = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { spawn, spawnSync } = require('node:child_process');
const http = require('node:http');

const PORT = 5177;
const BASE_URL = `http://localhost:${PORT}`;

const owner = { name: 'Renan & Tina', email: 'owner@prophetops.com', role: 'Owner / Management', defaultPath: '/home' };

function report(from, to, through) {
  return {
    totalsScope: from || to ? 'period' : 'lifetime',
    excludesVoided: true,
    period: { from, to, through },
    revenue: 5100,
    costs: 700,
    profit: 4400,
    counts: { bookings: 4, passengers: 8, packages: 3, expenses: 2, users: 4 },
    previous: from ? { from: '2025-01-01', to: '2025-10-13', revenue: 3500, costs: 400, profit: 3100, bookings: 3, passengers: 6 } : null,
    monthly: [
      { month: '2026-01', label: 'Jan 2026', revenue: 1500, costs: 0, afterCosts: 1500, bookings: 1, passengers: 2 },
      { month: '2026-02', label: 'Feb 2026', revenue: 0, costs: 600, afterCosts: -600, bookings: 0, passengers: 0 },
      { month: '2026-03', label: 'Mar 2026', revenue: 3600, costs: 100, afterCosts: 3500, bookings: 3, passengers: 6 },
    ],
    bookingsByStatus: [{ label: 'Confirmed', value: 4 }],
    bookingsByPayment: [{ label: 'Paid', value: 3, revenue: 4300 }, { label: 'Pending', value: 1, revenue: 800 }],
    expensesByCategory: [{ label: 'Transport', value: 700, count: 2 }],
    revenueByPackage: [{ label: 'Boracay Group Package', value: 5100, count: 4 }],
    revenueByDestination: [{ label: 'Boracay', value: 5100, count: 4 }],
    generatedAt: 'Oct 13, 2026',
  };
}

async function route(page) {
  const requests = [];
  const json = (body) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  await page.route('**/api/auth/me', (r) => r.fulfill(json(owner)));
  await page.route('**/api/app/config', (r) => r.fulfill(json({ today: '2026-10-13', timeZone: 'Asia/Manila' })));
  await page.route('**/api/forecast**', (r) => r.fulfill({ status: 404, contentType: 'application/json', body: '{}' }));
  await page.route('**/api/reports**', (r) => {
    const url = new URL(r.request().url());
    requests.push(url.search);
    const from = url.searchParams.get('from');
    const to = url.searchParams.get('to');
    r.fulfill(json(report(from, to, to && to > '2026-10-13' ? '2026-10-13' : to)));
  });
  return requests;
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

test('Reports', async (t) => {
  let serverProcess = null;
  let browser = null;

  t.before(async () => {
    serverProcess = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { shell: true, cwd: __dirname + '/..', stdio: 'pipe' });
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

  await t.test('1. Reports opens on this year, compared with the same days last year', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const requests = await route(page);
    await page.goto(`${BASE_URL}/reports`);
    await page.waitForSelector('.statement-table');

    assert.ok(requests.includes('?from=2026-01-01&to=2026-12-31'), JSON.stringify(requests));
    const period = squash(await page.locator('.report-period-text').innerText());
    assert.equal(period, 'Jan 1 – Oct 13, 2026, compared with Jan 1 – Oct 13, 2025');

    const revenueRow = squash(await page.locator('.statement-table tbody tr').first().innerText());
    assert.ok(revenueRow.includes('₱5,100') && revenueRow.includes('₱3,500') && revenueRow.includes('+45.7%'), revenueRow);
    const findings = (await page.getByRole('list', { name: 'In short' }).locator('li').allInnerTexts()).map(squash);
    assert.deepEqual(findings, [
      'Costs exceeded revenue by ₱600 in February 2026.',
      'All revenue came from Boracay Group Package.',
      'Revenue was highest in March 2026, at ₱3,600.',
    ]);

    // A month that lost money reads with the sign before the peso.
    assert.ok((await page.locator('.month-table').innerText()).includes('−₱600'));
    assert.equal(
      await page.locator('a[href*="/api/export/report.csv"]').getAttribute('href'),
      '/api/export/report.csv?from=2026-01-01&to=2026-12-31',
    );
    await page.close();
  });

  await t.test('2. A different period is asked for, kept in the address, and exported', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const requests = await route(page);
    await page.goto(`${BASE_URL}/reports`);
    await page.waitForSelector('.statement-table');

    await page.locator('.period-select select').selectOption('last-month');
    await page.waitForURL(/period=last-month/);
    await page.waitForFunction(() => document.querySelector('a[href*="report.csv"]')?.getAttribute('href')?.includes('2026-09-01'));
    assert.ok(requests.includes('?from=2026-09-01&to=2026-09-30'), JSON.stringify(requests));
    assert.equal(
      await page.locator('a[href*="/api/export/report.csv"]').getAttribute('href'),
      '/api/export/report.csv?from=2026-09-01&to=2026-09-30',
    );

    await page.reload();
    await page.waitForSelector('.statement-table');
    assert.equal(await page.locator('.period-select select').inputValue(), 'last-month');
    await page.close();
  });

  await t.test('2a. A pending or failed period change retires the old figures and both report actions until retry succeeds', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await route(page);
    await page.goto(`${BASE_URL}/reports`);
    await page.waitForSelector('.statement-table');
    const print = page.getByRole('button', { name: 'Print' });
    const csv = page.getByRole('link', { name: 'Export CSV' });
    const checkUnavailable = async () => {
      assert.equal(await page.locator('.band-tile, .statement-table, .month-chart').count(), 0);
      assert.ok(await print.isDisabled());
      assert.ok(await csv.isDisabled());
      assert.equal(await csv.getAttribute('href'), null);
      assert.equal(squash(await page.locator('.report-period-text').innerText()), 'October 2026');
    };

    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    await page.route('**/api/reports**', async (request) => {
      await gate;
      await request.fulfill({ status: 500, json: { message: 'Report data unavailable.' } });
    }, { times: 1 });
    await page.locator('.period-select select').selectOption('month');
    await page.waitForSelector('.band-wait');
    try {
      await checkUnavailable();
    } finally {
      release();
    }
    await page.waitForSelector('.report-error');
    await checkUnavailable();

    await page.getByRole('button', { name: 'Try again' }).click();
    await page.waitForSelector('.statement-table');
    assert.equal(await page.locator('.band-tile').count(), 5);
    assert.ok(await print.isEnabled());
    assert.ok(await csv.isEnabled());
    assert.equal(await csv.getAttribute('href'), '/api/export/report.csv?from=2026-10-01&to=2026-10-31');
    await page.close();
  });

  await t.test('2b. An incomplete custom range leaves room for its hint and disables both actions on a narrow phone', async () => {
    const page = await browser.newPage({ viewport: { width: 320, height: 568 } });
    const requests = await route(page);
    await page.goto(`${BASE_URL}/reports?period=custom&from=2026-01-01&to=2026-01-26`);
    await page.waitForSelector('.statement-table');
    const from = page.locator('.period-date input').first();
    const print = page.getByRole('button', { name: 'Print' });
    const csv = page.getByRole('link', { name: 'Export CSV' });
    await from.press('Backspace');
    await page.locator('.period-select select').focus();
    const hint = page.locator('.period-message');
    assert.equal(await hint.innerText(), 'Pick a start date.');
    const note = await hint.boundingBox();
    const actions = await page.locator('.band-actions').boundingBox();
    assert.ok(note.y + note.height <= actions.y, 'The date hint must end before the action buttons');
    assert.ok(await print.isDisabled());
    assert.equal(await csv.getAttribute('href'), null);
    assert.deepEqual(requests, ['?from=2026-01-01&to=2026-01-26']);

    await from.fill('2026-01-02');
    await page.waitForSelector('a[href*="from=2026-01-02"]');
    assert.equal(await hint.count(), 0);
    assert.ok(await print.isEnabled());
    assert.equal(await csv.getAttribute('href'), '/api/export/report.csv?from=2026-01-02&to=2026-01-26');
    await page.close();
  });

  await t.test('3. The old Analytics address opens Reports', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await route(page);
    await page.goto(`${BASE_URL}/analytics`);
    await page.waitForURL('**/reports');
    await page.waitForSelector('.statement-table');
    await page.close();
  });

  await t.test('4. Print hands the page to the browser, and phones see a narrow summary', async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await route(page);
    await page.addInitScript(() => {
      window.__printed = 0;
      window.print = () => { window.__printed += 1; };
    });
    await page.goto(`${BASE_URL}/reports`);
    await page.waitForSelector('.statement-table');

    await page.getByRole('button', { name: 'Print' }).click();
    assert.equal(await page.evaluate(() => window.__printed), 1);

    const header = squash(await page.locator('.statement-table thead').innerText());
    assert.ok(header.includes('This period') && !header.includes('Change'), header);
    // The change and the earlier figure sit under this period's figure instead of in columns of their own.
    const revenueRow = squash(await page.locator('.statement-table tbody tr').first().innerText());
    assert.ok(revenueRow.includes('₱5,100') && revenueRow.includes('+45.7%') && revenueRow.includes('from ₱3.5k'), revenueRow);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 0, `Scrolls sideways by ${overflow}px`);
    const tableOverflow = await page.evaluate(() => {
      const box = document.querySelector('.statement-table').parentElement;
      return box.scrollWidth - box.clientWidth;
    });
    assert.ok(tableOverflow <= 1, `The summary table is wider than its panel by ${tableOverflow}px`);
    await page.close();
  });

  await t.test('5. On the narrowest phones costs fold under revenue, and no table scrolls sideways', async () => {
    const page = await browser.newPage({ viewport: { width: 320, height: 568 } });
    await route(page);
    await page.goto(`${BASE_URL}/reports`);
    await page.waitForSelector('.month-table');

    const headings = (await page.locator('.month-table thead th:visible').allInnerTexts()).map((h) => h.trim());
    assert.deepEqual(headings, ['Month', 'Revenue', 'After costs']);
    const rows = await page.locator('.month-table tbody tr').allInnerTexts();
    assert.equal(squash(rows[1]), 'Feb 2026 ₱0 costs ₱600 −₱600');
    const total = squash(await page.locator('.month-table tfoot').innerText());
    assert.ok(total.includes('₱5.1k costs ₱700'), total);

    for (const table of ['.statement-table', '.month-table']) {
      const extra = await page.evaluate((selector) => {
        const box = document.querySelector(selector).parentElement;
        return box.scrollWidth - box.clientWidth;
      }, table);
      assert.ok(extra <= 1, `${table} is wider than its panel by ${extra}px`);
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 0, `Scrolls sideways by ${overflow}px`);
    await page.close();
  });

  await t.test('6. Revenue reads by package or by destination with each share, and bookings sit in one panel', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await route(page);
    await page.goto(`${BASE_URL}/reports`);
    const sources = page.getByRole('region', { name: 'Where revenue came from' });
    await sources.waitFor();

    assert.equal(squash(await sources.locator('.report-bar-row').innerText()), 'Boracay Group Package ₱5,100 100% · 4 bookings');
    const destinations = sources.getByRole('button', { name: 'Destinations' });
    await destinations.click();
    assert.equal(await destinations.getAttribute('aria-pressed'), 'true');
    assert.equal(squash(await sources.locator('.report-bar-row').innerText()), 'Boracay ₱5,100 100% · 4 bookings');

    const spending = page.getByRole('region', { name: 'Spending by category' });
    assert.equal(squash(await spending.locator('.report-bar-row').innerText()), 'Transport ₱700 100% · 2 expenses');

    const bookings = page.getByRole('region', { name: 'Bookings', exact: true });
    assert.deepEqual((await bookings.locator('h3').allInnerTexts()).map(squash), ['Payment status', 'Booking status']);
    assert.deepEqual(
      (await bookings.locator('.report-bar-row').allInnerTexts()).map(squash),
      ['Paid 3 75% · worth ₱4,300', 'Pending 1 25% · worth ₱800', 'Confirmed 4 100%'],
    );
    // A bar fills its share of the whole: three of four bookings paid fills three quarters.
    const fills = await bookings.locator('#breakdown-payment .report-bar-track i').evaluateAll((bars) => bars.map((bar) => bar.style.width));
    assert.deepEqual(fills, ['75%', '25%']);
    // Every bar in a list is drawn on the same full length, whatever the width of its figures.
    const tracks = await bookings.locator('#breakdown-payment .report-bar-track').evaluateAll((bars) => bars.map((bar) => Math.round(bar.getBoundingClientRect().width)));
    assert.equal(new Set(tracks).size, 1, `Bars of different lengths: ${tracks.join(', ')}`);
    await page.close();
  });

  await t.test('7. On a phone each name sits whole on its own line, and a tap reads a month out', async () => {
    const page = await browser.newPage({ viewport: { width: 320, height: 568 }, hasTouch: true });
    await route(page);
    await page.goto(`${BASE_URL}/reports`);
    const row = page.getByRole('region', { name: 'Where revenue came from' }).locator('.report-bar-row').first();
    await row.waitFor();

    const layout = await row.evaluate((element) => {
      const label = element.querySelector('.report-bar-label');
      const track = element.querySelector('.report-bar-track').getBoundingClientRect();
      return { cut: label.scrollWidth - label.clientWidth, gap: track.top - label.getBoundingClientRect().bottom, bar: Math.round(track.width) };
    });
    assert.ok(layout.cut <= 0 && layout.gap >= 0 && layout.bar >= 100, JSON.stringify(layout));

    // A tap on the chart reads out the month under the finger, on screen; a tap elsewhere puts it away.
    const chart = page.locator('.month-chart');
    const size = await chart.boundingBox();
    await chart.tap({ position: { x: size.width - 20, y: size.height / 2 } });
    assert.equal(await page.locator('.month-tip-title').innerText(), 'March 2026');
    const tip = await page.locator('.month-tip').boundingBox();
    assert.ok(tip.x >= 0 && tip.x + tip.width <= 320, JSON.stringify(tip));
    const plot = await chart.boundingBox();
    assert.ok(tip.y >= plot.y + plot.height, 'The tapped readout sits below the plot');
    assert.equal(await page.locator('.period-select select').inputValue(), 'year');
    await page.locator('#months-title').tap();
    assert.equal(await page.locator('.month-tip').count(), 0);

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 0, `Scrolls sideways by ${overflow}px`);
    await page.close();
  });

  await t.test('7b. A long package name and eight-figure costs stay inside the narrow report', async () => {
    const page = await browser.newPage({ viewport: { width: 320, height: 568 } });
    await route(page);
    const body = report('2026-01-01', '2026-12-31', '2026-10-13');
    body.revenueByPackage[0].label = 'B'.repeat(60);
    Object.assign(body.monthly[1], { revenue: 11200000, costs: 12000000, afterCosts: -800000 });
    await page.route('**/api/reports**', (r) => r.fulfill({ json: body }));
    await page.goto(`${BASE_URL}/reports`);
    const summary = page.locator('.report-findings');
    await summary.waitFor();
    await page.evaluate(() => document.fonts.ready);
    assert.ok((await summary.innerText()).includes(body.revenueByPackage[0].label));
    assert.ok(await summary.evaluate((el) => el.scrollWidth <= el.clientWidth), 'Every summary line fits');

    const chart = page.locator('.month-chart');
    await chart.focus();
    await page.keyboard.press('ArrowRight');
    const readout = page.locator('.month-tip');
    assert.equal(await readout.locator('.month-tip-title').innerText(), 'February 2026');
    const box = await chart.boundingBox();
    const tip = await readout.boundingBox();
    assert.ok(tip.y >= box.y + box.height, 'Revenue and cost columns stay visible');
    assert.ok(await readout.evaluate((el) => el.scrollWidth <= el.clientWidth));
    assert.deepEqual(await readout.locator('strong').allInnerTexts(), ['₱11,200,000', '₱12,000,000', '−₱800,000']);
    await page.close();
  });

  await t.test('8. The month chart reads out the month under the pointer, or stepped to with the arrow keys', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const requests = await route(page);
    await page.goto(`${BASE_URL}/reports`);
    const chart = page.locator('.month-chart');
    await chart.waitFor();
    const title = page.locator('.month-tip-title');
    const figures = () => page.locator('.month-tip-row strong').allInnerTexts();

    // The last of the three months fills the right-hand end of the chart.
    await chart.scrollIntoViewIfNeeded();
    const box = await chart.boundingBox();
    await page.mouse.move(box.x + box.width - 30, box.y + box.height / 2);
    assert.equal(await title.innerText(), 'March 2026');
    assert.deepEqual(await figures(), ['₱3,600', '₱100', '₱3,500']);
    await page.mouse.move(box.x + box.width / 2, box.y - 60);
    assert.equal(await page.locator('.month-tip').count(), 0);

    // From the keyboard the chart starts on its first month; the arrows step and Escape closes.
    await chart.focus();
    assert.equal(await title.innerText(), 'January 2026');
    await page.keyboard.press('ArrowRight');
    assert.equal(await title.innerText(), 'February 2026');
    assert.deepEqual(await figures(), ['₱0', '₱600', '−₱600']);
    assert.equal(await page.locator('.month-tip-net.is-loss').count(), 1);
    const status = page.locator('.month-chart-box').getByRole('status');
    assert.ok((await status.innerText()).includes('February 2026'));
    assert.equal(await status.getAttribute('aria-atomic'), 'true');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.month-tip').count(), 0);
    await page.keyboard.press('Enter');
    await page.keyboard.press('Space');
    assert.equal(await page.locator('.period-select select').inputValue(), 'year');
    assert.equal(requests.length, 1, 'A dismissed month cannot open a report');

    await page.keyboard.press('End');
    assert.equal(await title.innerText(), 'March 2026');
    await page.keyboard.press('Enter');
    await page.waitForURL(/from=2026-03-01/);
    await page.waitForSelector('.report-period-text:focus');
    await page.keyboard.press('Tab');
    assert.ok(await page.locator('.band-controls :focus').isVisible(), 'Tab continues at the report controls');
    await page.close();
  });
  await t.test('9. The navy band shows five headline figures, each against the earlier period', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await route(page);
    await page.goto(`${BASE_URL}/reports`);
    await page.waitForSelector('.band-tile');

    const tiles = page.locator('.band-tile');
    assert.deepEqual(await tiles.locator('.tile-label').allInnerTexts(), ['Gross revenue', 'Recorded costs', 'After costs', 'Bookings', 'Passengers']);
    assert.deepEqual(await tiles.locator('.tile-value .figure-full').allInnerTexts(), ['₱5,100', '₱700', '₱4,400', '4', '8']);

    // More revenue is good, but more costs are not.
    const moods = await tiles.locator('.tile-change').evaluateAll((els) => els.map((el) => el.className.match(/mood-(\w+)/)[1]));
    assert.deepEqual(moods, ['good', 'bad', 'good', 'good', 'good']);
    const revenueNote = squash(await tiles.nth(0).locator('.tile-change').innerText());
    assert.ok(revenueNote.includes('45.7%') && revenueNote.includes('from'), revenueNote);
    assert.ok(squash(await tiles.nth(1).locator('.tile-change').innerText()).includes('75'), 'costs rose 75%');

    // The band is navy, and the period controls sit inside it.
    const band = page.locator('.report-band');
    assert.notEqual(await band.evaluate((el) => getComputedStyle(el).backgroundColor), 'rgba(0, 0, 0, 0)');
    assert.equal(await band.locator('.period-select').count(), 1);

    // Each finding has its own marker.
    assert.equal(await page.locator('.report-findings li .finding-mark').count(), 3);
    assert.match(await band.locator('.band-basis').innerText(), /full booking values/);
    assert.equal(await page.locator('.report-findings li.bad').count(), 1);
    const size = await page.locator('.report-findings li').first().evaluate((el) => getComputedStyle(el).fontSize);
    assert.equal(size, '16px');
    await page.close();
  });

  await t.test('9b. Loss comparisons use a peso difference even when the earlier result was zero', async () => {
    const page = await browser.newPage({ viewport: { width: 320, height: 760 } });
    await route(page);
    for (const [previous, current, change, mood] of [
      [-1200, 4400, '+₱5,600', 'good'],
      [4400, -1200, '−₱5,600', 'bad'],
      [0, -1200, '−₱1,200', 'bad'],
      [-1200, -200, '+₱1,000', 'good'],
    ]) {
      const body = report('2026-01-01', '2026-12-31', '2026-10-13');
      body.previous.profit = previous;
      body.previous.costs = body.previous.revenue - previous;
      body.profit = current;
      body.costs = body.revenue - current;
      await page.route('**/api/reports**', r => r.fulfill({ json: body }), { times: 1 });
      await page.goto(BASE_URL + '/reports');
      const tile = page.locator('.tile-left .tile-change');
      assert.equal(squash(await tile.innerText()), change);
      assert.ok(await tile.evaluate((el, expected) => el.classList.contains(expected), 'mood-' + mood));
      assert.equal(squash(await page.locator('.statement-table tr.is-total .change-inline .change').innerText()), change);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    }
    await page.close();
  });

  await t.test('10. A month in the table or the chart switches the report to that month', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const requests = await route(page);
    await page.goto(`${BASE_URL}/reports`);
    await page.waitForSelector('.month-link');

    await page.locator('.month-link', { hasText: 'Mar 2026' }).click();
    await page.waitForURL(/period=custom/);
    await page.waitForFunction(() => document.querySelector('a[href*="report.csv"]')?.getAttribute('href')?.includes('2026-03-31'));
    assert.ok(requests.includes('?from=2026-03-01&to=2026-03-31'), JSON.stringify(requests));
    assert.ok(page.url().includes('from=2026-03-01') && page.url().includes('to=2026-03-31'), page.url());
    assert.equal(await page.locator('.period-select select').inputValue(), 'custom');
    assert.ok((await page.locator('.report-period-text').innerText()).includes('March 2026'));
    assert.ok(await page.locator('.report-period-text:focus').isVisible());

    // The chart does the same for the month under a mouse click.
    await page.locator('.period-select select').selectOption('year');
    await page.waitForSelector('.month-chart.is-pickable');
    const box = await page.locator('.month-chart').boundingBox();
    await page.mouse.click(box.x + box.width - 30, box.y + box.height / 2);
    await page.waitForURL(/period=custom/);
    assert.ok(page.url().includes('from=2026-03-01') && page.url().includes('to=2026-03-31'), page.url());
    await page.close();
  });

  await t.test('11. On a phone the band stacks, and the tiles fit without sideways scrolling', async () => {
    const page = await browser.newPage({ viewport: { width: 375, height: 800 } });
    await route(page);
    await page.goto(`${BASE_URL}/reports`);
    await page.waitForSelector('.band-tile');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    const shown = await page.locator('.band-tile .tile-value .figure-short').first().isVisible();
    assert.equal(shown, true);
    const columns = await page.locator('.band-tiles').evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length);
    assert.equal(columns, 2);
    await page.close();
  });

  await t.test('12. A range of days says what it is compared with, backwards dates are turned round, and dates keep to the records from the start', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await route(page);
    // As the server does: a range of days is compared with as many days just before it, and every
    // report says which days have records.
    const asked = [];
    const day = 86_400_000;
    const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
    await page.route('**/api/reports**', (r) => {
      const url = new URL(r.request().url());
      asked.push(url.search);
      const from = url.searchParams.get('from');
      const to = url.searchParams.get('to');
      const body = report(from, to, to && to > '2026-10-13' ? '2026-10-13' : to);
      const wholeMonths = from && to && from.endsWith('-01') && iso(Date.parse(`${to}T00:00:00Z`) + day).endsWith('-01');
      if (from && to && !wholeMonths) {
        const start = Date.parse(`${from}T00:00:00Z`);
        const days = (Date.parse(`${to}T00:00:00Z`) - start) / day + 1;
        body.monthly = [{ ...body.monthly[0], month: from.slice(0, 7), revenue: body.revenue, costs: body.costs, afterCosts: body.profit }];
        body.previous = { ...body.previous, from: iso(start - days * day), to: iso(start - day) };
      }
      body.records = { first: '2025-03-04', last: '2026-10-10' };
      r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    });

    // Opening the page asks for its report once.
    await page.goto(`${BASE_URL}/reports`);
    await page.waitForSelector('.statement-table');
    await page.waitForTimeout(400);
    assert.deepEqual(asked, ['?from=2026-01-01&to=2026-12-31']);

    // The dates keep to the months with records without "Any time" being opened first.
    await page.locator('.period-select select').selectOption('custom');
    await page.waitForSelector('.period-date input');
    const limits = await page.locator('.period-date input').evaluateAll((els) => els.map((el) => [el.min, el.max]));
    assert.deepEqual(limits[0], ['2025-03-01', '2026-10-31']);

    // One day reads as that day, set against the day before.
    await page.goto(`${BASE_URL}/reports?period=custom&from=2026-10-06&to=2026-10-06`);
    await page.waitForFunction(() => document.querySelector('.report-period-text')?.textContent.includes('day before'));
    assert.equal(squash(await page.locator('.report-period-text').innerText()), 'Oct 6, 2026, compared with the day before, Oct 5, 2026');
    const findings = (await page.getByRole('list', { name: 'In short' }).locator('li').allInnerTexts()).map(squash);
    assert.ok(findings[0].endsWith('more than the day before.'), findings[0]);

    // Dates written the wrong way round mean the days between them, in the boxes as in the report.
    asked.length = 0;
    await page.goto(`${BASE_URL}/reports?period=custom&from=2026-10-08&to=2026-10-07`);
    await page.waitForFunction(() => document.querySelector('.report-period-text')?.textContent.includes('days before'));
    assert.ok(asked.includes('?from=2026-10-07&to=2026-10-08'), JSON.stringify(asked));
    assert.equal(squash(await page.locator('.report-period-text').innerText()), 'Oct 7–8, 2026, compared with the 2 days before, Oct 5–6, 2026');
    assert.deepEqual(await page.locator('.period-date input').evaluateAll((els) => els.map((el) => el.value)), ['2026-10-07', '2026-10-08']);
    assert.equal(await page.getByText('The report could not be loaded').count(), 0);
    await page.close();
  });
});
