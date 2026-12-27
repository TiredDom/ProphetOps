const test = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { spawn, spawnSync } = require('node:child_process');
const http = require('node:http');

const PORT = 5175;
const BASE_URL = `http://localhost:${PORT}`;

const owner = { name: 'Renan & Tina', email: 'owner@prophetops.com', role: 'Owner / Management', defaultPath: '/home' };
const staff = { name: 'Casey Staff', email: 'staff@prophetops.com', role: 'Staff', defaultPath: '/bookings' };

function booking(id, ds, client, paymentStatus, grossRevenue, y, extra = {}) {
  return {
    id,
    backendId: Number(id.replace(/\D/g, '')),
    revision: 1,
    ds,
    y,
    client,
    package: 'Boracay Group Package',
    packageId: 'PKG-1',
    entryType: 'Package preset',
    destination: 'Boracay',
    grossRevenue,
    paymentStatus,
    bookingStatus: 'Confirmed',
    staffAssigned: 'Staff User',
    source: 'Package preset',
    notes: null,
    voided: false,
    voidReason: null,
    ...extra,
  };
}

// Business date is 13 October 2026. One voided booking carries a large figure that must never count.
const bookings = [
  booking('BKG-1005', '2026-10-08', 'Echo Voided', 'Pending', 999000, 5, { voided: true, voidReason: 'Duplicate' }),
  booking('BKG-1002', '2026-10-05', 'Bravo Travel', 'Pending', 50000, 2),
  booking('BKG-1001', '2026-10-02', 'Alpha Tours', 'Paid', 100000, 4),
  booking('BKG-1003', '2026-09-20', 'Charlie Group', 'Partially Paid', 80000, 3, { bookingStatus: 'Reserved' }),
  booking('BKG-1004', '2026-09-10', 'Delta Agency', 'Paid', 250000, 10, { packageId: 'PKG-4', package: 'Delta Cruise' }),
];

function pkg(id, packageName, status, availableSlots, soldCount, reservedCount, basePrice) {
  return {
    id,
    backendId: Number(id.replace(/\D/g, '')),
    revision: 1,
    packageName,
    destination: 'Palawan',
    duration: '3D2N',
    basePrice,
    inclusions: null,
    availableSlots,
    soldCount,
    reservedCount,
    status,
    imageUrl: null,
  };
}

const packages = [
  pkg('PKG-1', 'Alpha Escape', 'Normal', 20, 10, 0, 10000),
  pkg('PKG-2', 'Beta Retreat', 'Low', 4, 30, 2, 18000),
  pkg('PKG-3', 'Gamma Tour', 'Critical', 1, 40, 1, 12000),
  pkg('PKG-4', 'Delta Cruise', 'Normal', 50, 5, 0, 30000),
];

function expense(id, date, category, amount, paymentStatus, extra = {}) {
  return {
    id,
    backendId: Number(id.replace(/\D/g, '')),
    date,
    category,
    amount,
    relatedPackage: 'Office operations',
    paymentStatus,
    notes: null,
    voided: false,
    voidReason: null,
    ...extra,
  };
}

const expenses = [
  expense('EXP-4', '2026-10-07', 'Marketing', 10000, 'Paid', { voided: true, voidReason: 'Entered twice' }),
  expense('EXP-2', '2026-10-06', 'Marketing', 50000, 'Pending'),
  expense('EXP-1', '2026-10-03', 'Tour operations', 300000, 'Paid'),
  expense('EXP-3', '2026-09-15', 'Overhead', 40000, 'Paid'),
];

const bookingHistory = [
  { at: '2026-10-12T07:40:00Z', actor: 'owner@prophetops.com', actorName: 'Renan & Tina', action: 'Updated', entityType: 'Booking', entityCode: 'BKG-1002', summary: 'Payment Partially Paid → Pending; Revenue 45000 → 50000' },
  { at: '2026-10-05T02:15:00Z', actor: 'staff@prophetops.com', actorName: 'Casey Staff', action: 'Created', entityType: 'Booking', entityCode: 'BKG-1002', summary: 'Bravo Travel, 2 pax, P45,000' },
];

async function routeRecords(page, user = owner) {
  const activityRequests = [];
  const json = (body) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  await page.route('**/api/auth/me', (route) => route.fulfill(json(user)));
  await page.route('**/api/app/config', (route) => route.fulfill(json({ today: '2026-10-13', timeZone: 'Asia/Manila' })));
  // These tests are about the lists; the forecast bands have their own suite.
  await page.route('**/api/forecast**', (route) => route.fulfill({ status: 404, contentType: 'application/json', body: '{}' }));
  await page.route('**/api/bookings', (route) => route.fulfill(json({ bookings, packages: packages.map((p) => ({ ...p })) })));
  await page.route('**/api/inventory', (route) => route.fulfill(json(packages)));
  await page.route('**/api/slot-alerts', (route) => route.fulfill(json(route.request().postDataJSON() ?? { low: 12, critical: 2 })));
  await page.route('**/api/expenses', (route) => route.fulfill(json(expenses)));
  await page.route('**/api/activity**', (route) => {
    activityRequests.push(route.request().url());
    route.fulfill(json(user.role === 'Staff' ? [] : bookingHistory));
  });
  return activityRequests;
}

/** The two figures at the top of a list page, as one line of text. */
async function stats(page) {
  return (await page.locator('.ledger-stats').innerText()).replace(/\s+/g, ' ');
}

/** Where an element's edges sit on the screen, to the pixel. */
async function edges(locator) {
  return locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom) };
  });
}

/** Fourteen expenses, one a month from September 2025 to October 2026: more than a short list. */
function longHistory() {
  const list = [];
  for (let i = 0; i < 14; i += 1) {
    const year = 2025 + Math.floor((8 + i) / 12);
    const month = ((8 + i) % 12) + 1;
    list.push(expense(`EXP-${100 + i}`, `${year}-${String(month).padStart(2, '0')}-10`, 'Overhead', 10000 + i * 1000, 'Paid'));
  }
  return list;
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

test('Bookings, Packages and Expenses lists', async (t) => {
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

  await t.test('1. Voided bookings stay out of the list and the totals until asked for', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await routeRecords(page);
    await page.goto(`${BASE_URL}/bookings`);
    await page.waitForSelector('.records-table');

    assert.equal(await page.locator('.records-table .record-row').count(), 4, 'Four active bookings listed');
    const before = await stats(page);
    assert.ok(before.includes('Booked revenue ₱480,000 4 bookings'), 'Revenue is gross revenue without the voided booking: ' + before);
    assert.match(before, /Payment follow-up 2 bookings ₱130,000 in booked value Partial amounts aren’t tracked/);
    assert.ok(await page.getByRole('button', { name: /Bravo Travel, BKG-1002, booking confirmed, payment pending/i }).isVisible());

    // Voided bookings are listed from the options menu.
    await page.getByRole('button', { name: 'List options', exact: true }).click();
    await page.getByRole('menuitem', { name: /Show voided bookings \(1\)/ }).click();
    await page.waitForURL(/voided=1/);
    assert.equal(await page.locator('.records-table .record-row').count(), 5, 'The voided booking is listed on request');
    const after = await stats(page);
    assert.ok(after.includes('Booked revenue ₱480,000 4 bookings'), 'Listing a voided booking does not count it: ' + after);
    assert.ok(after.includes('1 not counted'), after);
    await page.close();
  });

  await t.test('1a. The options menu counts only the voided bookings of the package picked', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await routeRecords(page);
    const labels = async () => {
      await page.getByRole('button', { name: 'List options', exact: true }).click();
      const menu = page.getByRole('menu');
      await menu.waitFor();
      const texts = (await menu.getByRole('menuitem').allInnerTexts()).map((text) => text.split('\n')[0]);
      await page.keyboard.press('Escape');
      await menu.waitFor({ state: 'detached' });
      return texts;
    };

    // The voided booking is for Alpha Escape (PKG-1); Delta Cruise has none to show.
    await page.goto(`${BASE_URL}/bookings?pkg=PKG-4`);
    await page.waitForSelector('.records-table');
    const delta = await labels();
    assert.ok(!delta.some((text) => text.startsWith('Show voided')), 'Nothing voided to offer for Delta Cruise: ' + delta.join(' | '));

    await page.goto(`${BASE_URL}/bookings?pkg=PKG-1`);
    await page.waitForSelector('.records-table');
    assert.ok((await labels()).includes('Show voided bookings (1)'));
    await page.close();
  });

  await t.test('1b. Wide screens start with the list: the page name is for screen readers, and the add button ends the list\'s tools', async () => {
    for (const width of [1440, 1100]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      await routeRecords(page);
      for (const [path, name, add] of [['/bookings', 'Bookings', 'Add booking'], ['/expenses', 'Expenses', 'Add expense'], ['/packages', 'Packages', 'Add package']]) {
        await page.goto(`${BASE_URL}${path}`);
        await page.locator('.ledger').waitFor();
        const layout = await page.evaluate(() => {
          const box = (selector) => document.querySelector(selector).getBoundingClientRect();
          return {
            title: Math.round(box('h1.page-title').width),
            header: Math.round(box('.page-header').height),
            search: Math.round(box('.ledger-tools .search-field').top),
            actions: Math.round(box('.ledger .list-actions').top),
            actionsRight: Math.round(box('.ledger .list-actions').right),
            toolsRight: Math.round(box('.ledger-tools').right),
          };
        });
        assert.equal(await page.getByRole('heading', { level: 1, name }).count(), 1, `${path} still names the page for screen readers`);
        assert.ok(layout.title <= 1, `${path} at ${width}px shows no page title: ${JSON.stringify(layout)}`);
        assert.ok(layout.header <= 30, `${path} at ${width}px has no title row above the page: ${JSON.stringify(layout)}`);
        assert.ok(Math.abs(layout.actions - layout.search) <= 4, `${path} at ${width}px puts the actions on the search's row: ${JSON.stringify(layout)}`);
        assert.ok(Math.abs(layout.actionsRight - layout.toolsRight) <= 1, `${path} at ${width}px ends that row with the actions: ${JSON.stringify(layout)}`);
        assert.equal(await page.locator('.ledger-tools').getByRole('button', { name: add }).count(), 1, `${path} adds from the list's tools`);
      }
      await page.close();
    }
  });

  await t.test('1c. Tab and Shift+Tab follow each visible row of list controls across breakpoints', async () => {
    const actions = ['.list-actions .action-menu-trigger', '.list-actions .primary-button'];
    const search = '.search-field input';
    const sort = '.ledger-sort select';
    for (const path of ['/bookings', '/packages', '/expenses']) {
      const page = await browser.newPage({ viewport: { width: 375, height: 840 }, reducedMotion: 'reduce' });
      await routeRecords(page);
      await page.goto(`${BASE_URL}${path}`);
      const tools = page.locator('.ledger-tools');
      const period = path === '/packages' ? [] : ['.period-picker select'];
      const pkg = path === '/bookings' ? ['.ledger-pick select'] : [];
      const add = tools.locator(actions[1]);
      await add.focus();

      for (const [width, order] of [
        [375, [...actions, search, sort, ...period, ...pkg]],
        [768, [search, sort, ...actions, ...period, ...pkg]],
        [1280, [search, ...period, ...pkg, ...actions]],
        [1100, [search, ...period, ...actions, ...pkg]], // the package picker wraps below the actions
      ]) {
        await page.setViewportSize({ width, height: 840 });
        const context = `${path} at ${width}px`;
        await page.waitForFunction((order) => {
          const list = document.querySelector('.ledger-tools');
          const controls = list.querySelectorAll('input:enabled, select:enabled, button:enabled');
          return controls.length === order.length && order.every((selector, i) => list.querySelector(selector) === controls[i]);
        }, order, { timeout: 5000 });
        assert.ok(await add.evaluate((el) => el === document.activeElement), `${context} keeps focus while resizing`);

        const visibleOrder = await tools.evaluate((list, selectors) => selectors
          .map((selector) => ({ selector, box: list.querySelector(selector).getBoundingClientRect() }))
          .sort((a, b) => Math.abs(a.box.top - b.box.top) < 6 ? a.box.left - b.box.left : a.box.top - b.box.top)
          .map((item) => item.selector), order);
        assert.deepEqual(visibleOrder, order, context);

        await tools.locator(order[0]).focus();
        for (const [key, sequence] of [['Tab', order.slice(1)], ['Shift+Tab', order.slice(0, -1).reverse()]]) {
          for (const target of sequence) {
            await page.keyboard.press(key);
            assert.ok(await tools.locator(target).evaluate((el) => el === document.activeElement), `${context} ${key} reaches ${target}`);
          }
        }
        await add.focus();
      }
      await page.close();
    }
  });

  await t.test('2. Filters come from the address and survive a reload', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await routeRecords(page);
    await page.goto(`${BASE_URL}/bookings?payment=unpaid&period=month`);
    await page.waitForSelector('.records-table');

    assert.deepEqual(await page.locator('.records-table .row-open').allInnerTexts(), ['Bravo Travel']);
    const unpaid = page.locator('.ledger-stat', { hasText: 'Payment follow-up' });
    assert.ok(await unpaid.evaluate((el) => el.classList.contains('is-active')), 'The unpaid tile shows its filter is on');
    assert.ok(await unpaid.getByRole('button', { name: 'Show all' }).isVisible());
    assert.equal(await page.locator('.period-select select').inputValue(), 'month');
    assert.ok((await page.locator('.records-table tr.month-bar-row').innerText()).includes('October 2026'), 'The list is October 2026');

    await page.locator('.search-field input').fill('bravo');
    await page.waitForURL(/q=bravo/);
    await page.reload();
    await page.waitForSelector('.records-table');
    assert.equal(await page.locator('.search-field input').inputValue(), 'bravo');
    assert.deepEqual(await page.locator('.records-table .row-open').allInnerTexts(), ['Bravo Travel']);

    await page.locator('.ledger-stats').getByRole('button', { name: 'Clear filters' }).click();
    await page.waitForURL((url) => url.search === '');
    assert.equal(await page.locator('.records-table .record-row').count(), 4);
    await page.close();
  });

  await t.test('3. Sorting by a column orders the rows and says so', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await routeRecords(page);
    await page.goto(`${BASE_URL}/bookings`);
    await page.waitForSelector('.records-table');

    const bars = page.locator('.records-table tr.month-bar-row');
    assert.equal(await bars.count(), 2, 'Date order groups bookings by month');
    await page.getByRole('button', { name: 'Revenue', exact: true }).click();
    await page.waitForURL(/sort=revenue-desc/);
    assert.equal(await page.locator('th[aria-sort]').getAttribute('aria-sort'), 'descending');
    assert.equal(await page.locator('.records-table .row-open').first().innerText(), 'Delta Agency');
    assert.equal(await bars.count(), 0, 'Months only group the list in date order');

    await page.getByRole('button', { name: 'Revenue', exact: true }).click();
    await page.waitForURL(/sort=revenue-asc/);
    assert.equal(await page.locator('.records-table .row-open').first().innerText(), 'Bravo Travel');
    await page.close();
  });

  await t.test('4. A booking opens in a panel with its history for the owner', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const requests = await routeRecords(page);
    await page.goto(`${BASE_URL}/bookings`);
    await page.waitForSelector('.records-table');

    await page.getByRole('button', { name: 'Bravo Travel' }).click();
    const panel = page.getByRole('dialog', { name: 'Booking BKG-1002' });
    await panel.waitFor();
    await panel.locator('.history-item').first().waitFor();

    const summary = (await panel.locator('.detail-cells').innerText()).replace(/\s+/g, ' ');
    assert.ok(summary.includes('Payment Pending'), summary);
    assert.equal((await panel.locator('[aria-current="step"]').innerText()).trim(), 'Confirmed', 'The steps show where the booking is');
    assert.ok(await panel.getByRole('button', { name: 'Mark as paid' }).isVisible());
    assert.equal(await panel.getByRole('button', { name: 'Confirm booking' }).count(), 0, 'A confirmed booking offers no confirm');

    const changes = (await panel.locator('.history-changes').first().innerText()).replace(/\s+/g, ' ');
    assert.ok(changes.includes('Revenue ₱45,000 to ₱50,000'), 'Money in the history reads as pesos: ' + changes);
    assert.ok((await panel.locator('.history-note').last().innerText()).includes('₱45,000'));
    assert.ok(requests.some((url) => url.includes('entityType=Booking') && url.includes('entityCode=BKG-1002')));
    await page.close();
  });

  await t.test('5. Staff see the booking panel without the history, and nothing asks for it', async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const requests = await routeRecords(page, staff);
    await page.goto(`${BASE_URL}/bookings`);
    await page.waitForSelector('.record-item');

    await page.locator('.record-item').first().click();
    await page.getByRole('dialog', { name: /Booking BKG-/ }).waitFor();
    await page.waitForTimeout(300);
    assert.equal(await page.locator('.record-history').count(), 0);
    assert.equal(requests.length, 0, 'No request to the activity log, which Staff cannot read');
    await page.close();
  });

  await t.test('6. Phones get a stacked list, the actions stay reachable and nothing scrolls sideways', async () => {
    for (const width of [390, 320]) {
      const page = await browser.newPage({ viewport: { width, height: 760 } });
      await routeRecords(page);
      for (const path of ['/bookings', '/packages', '/expenses']) {
        await page.goto(`${BASE_URL}${path}`);
        await page.waitForSelector('.record-item');
        assert.equal(await page.locator('.records-table').count(), 0, `${path} at ${width}px uses the stacked list`);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        assert.ok(overflow <= 0, `${path} at ${width}px scrolls sideways by ${overflow}px`);
        // The title, search and account button share the first row; the list's options and add button
        // open its tools, on a row of their own above the search.
        const rows = await page.evaluate(() => {
          const box = (selector) => document.querySelector(selector).getBoundingClientRect();
          const top = (selector) => Math.round(box(selector).top);
          return {
            title: top('.page-title'),
            search: top('.header-search'),
            account: top('.account-button'),
            actions: top('.ledger .list-actions'),
            listSearch: top('.ledger-tools .search-field'),
            actionsWidth: Math.round(box('.ledger .list-actions').width),
            toolsWidth: Math.round(box('.ledger-tools').width),
          };
        });
        assert.ok(Math.abs(rows.account - rows.title) < 24 && Math.abs(rows.search - rows.title) < 24, `${path} at ${width}px keeps the header on one row: ${JSON.stringify(rows)}`);
        assert.ok(rows.actions > rows.title + 24 && rows.actions < rows.listSearch, `${path} at ${width}px puts the actions first in the list's tools: ${JSON.stringify(rows)}`);
        assert.ok(rows.actionsWidth >= rows.toolsWidth - 1, `${path} at ${width}px gives the actions the whole row: ${JSON.stringify(rows)}`);
      }

      await page.goto(`${BASE_URL}/bookings`);
      await page.waitForSelector('.record-item');
      const steps = page.locator('.ledger-split .split-card');
      assert.deepEqual(await steps.locator('.split-name').allInnerTexts(), ['Pending', 'Reserved', 'Confirmed', 'Completed']);
      const stageBounds = await edges(page.locator('.ledger-split'));
      for (const step of await steps.all()) {
        const box = await edges(step);
        assert.ok(box.left >= stageBounds.left && box.right <= stageBounds.right, `Stage fits without scrolling at ${width}px`);
      }
      const reserved = page.getByRole('button', { name: /Charlie Group.*Booking reserved.*Payment partially paid/ });
      assert.ok(await reserved.isVisible());
      assert.ok(await page.getByRole('button', { name: /Bravo Travel.*Booking confirmed.*Payment pending/ }).isVisible());
      await reserved.click();
      const detail = page.getByRole('dialog', { name: 'Booking BKG-1003' });
      await detail.waitFor();
      assert.match(await detail.innerText(), /Partial amounts aren’t tracked/);
      if (width === 320) {
        assert.equal(await detail.locator('[aria-current="step"]:visible').innerText(), 'Step 2 of 4 · Reserved');
        assert.ok(await detail.locator('.steps').isHidden());
      }
      await page.keyboard.press('Escape');
      await detail.waitFor({ state: 'detached' });
      await page.getByRole('button', { name: 'List options', exact: true }).click();
      const menu = page.getByRole('menu');
      await menu.waitFor();
      assert.deepEqual(
        (await menu.getByRole('menuitem').allInnerTexts()).map((text) => text.split('\n')[0]),
        ['Export bookings', 'Import from a file', 'Show voided bookings (1)', 'Select bookings', 'Fold all months'],
      );
      const box = await menu.boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= width, `The options menu at ${width}px runs from ${Math.round(box.x)} to ${Math.round(box.x + box.width)}`);
      await page.keyboard.press('Escape');
      await page.getByRole('menu').waitFor({ state: 'detached' });
      assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-haspopup')), 'menu', 'Focus returns to the options button');
      await page.close();
    }
  });

  await t.test('6a. Large totals keep the full month, year and drawer amounts on narrow screens', async () => {
    const page = await browser.newPage({ viewport: { width: 320, height: 640 }, reducedMotion: 'reduce' });
    await routeRecords(page);
    await page.route('**/api/expenses', (r) => r.fulfill({ json: [expense('EXP-3', '2026-09-15', 'Overhead', 1234567, 'Pending')] }));
    await page.route('**/api/inventory', (r) => r.fulfill({ json: [{ ...packages[0], basePrice: 1234567 }] }));
    await page.route('**/api/bookings', (r) => r.fulfill({ json: { bookings: [{ ...bookings[1], grossRevenue: 1234567 }], packages } }));
    for (const name of ['expenses', 'packages', 'bookings']) {
      await page.goto(`${BASE_URL}/${name}`);
      const record = page.locator('.record-item').first();
      await record.waitFor();
      await page.evaluate(() => document.fonts.ready);
      if (name === 'expenses') {
        const label = page.locator('.month-bar .month-bar-name');
        assert.equal(await label.textContent(), 'September 2026');
        assert.ok(await label.evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight));
      }
      await record.click();
      const amount = page.locator('.detail-cell-value').first();
      await amount.waitFor();
      assert.equal((await amount.innerText()).trim(), '₱1,234,567');
      for (const width of [320, 360]) {
        await page.setViewportSize({ width, height: 640 });
        const fits = await amount.evaluate((el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          const value = range.getBoundingClientRect();
          const box = el.getBoundingClientRect();
          const summary = el.closest('.detail-summary');
          return value.right <= box.right + 1 && value.height <= 31 && summary.scrollWidth <= summary.clientWidth;
        });
        assert.ok(fits, `${name} at ${width}px keeps the whole amount on one line inside its cell`);
      }
    }
    await page.close();
  });

  await t.test('8. Months fold to one line with their totals, and Bookings filter by step and package', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await routeRecords(page);
    await page.goto(`${BASE_URL}/bookings`);
    await page.waitForSelector('.records-table');

    // A month is one line: its name, how many bookings, and its totals under their columns.
    const bars = page.locator('.records-table tr.month-bar-row');
    assert.equal(await bars.count(), 2);
    const october = (await bars.first().innerText()).replace(/\s+/g, ' ');
    assert.ok(
      october.includes('October 2026') && october.includes('2 bookings') && october.includes('6 passengers') &&
        october.includes('₱150,000') && october.includes('1 unpaid'),
      `October counts its bookings only: ${october}`,
    );

    // Folding a month hides its rows and keeps its line, and the columns stay put.
    const widths = () =>
      page.locator('.records-table thead th').evaluateAll((ths) => ths.map((th) => Math.round(th.getBoundingClientRect().width)));
    const openWidths = await widths();
    const toggle = bars.first().getByRole('button', { name: 'October 2026' });
    assert.equal(await toggle.getAttribute('aria-expanded'), 'true', 'A short list starts open');
    await toggle.click();
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
    assert.equal(await page.locator('.records-table .record-row').count(), 2, 'Only September rows remain');
    assert.deepEqual(await widths(), openWidths, 'Folding a month leaves every column where it was');
    assert.equal(await bars.count(), 2, 'The folded month keeps its line');
    assert.equal(new URL(page.url()).search, '', 'Folding is not kept in the address');

    await page.getByRole('button', { name: 'List options', exact: true }).click();
    let items = (await page.getByRole('menu').getByRole('menuitem').allInnerTexts()).map((text) => text.split('\n')[0]);
    assert.ok(items.includes('Fold all months') && items.includes('Open all months'));
    await page.getByRole('menuitem', { name: /Fold all months/ }).click();
    assert.equal(await page.locator('.records-table .record-row').count(), 0);
    await page.getByRole('button', { name: 'List options', exact: true }).click();
    items = (await page.getByRole('menu').getByRole('menuitem').allInnerTexts()).map((text) => text.split('\n')[0]);
    assert.ok(items.includes('Open all months') && !items.includes('Fold all months'));
    await page.getByRole('menuitem', { name: /Open all months/ }).click();
    assert.equal(await page.locator('.records-table .record-row').count(), 4);

    // The step cards are the step filter.
    const reserved = page.locator('.split-card', { hasText: 'Reserved' });
    await reserved.click();
    await page.waitForURL(/step=Reserved/);
    assert.equal(await reserved.getAttribute('aria-pressed'), 'true');
    assert.deepEqual(await page.locator('.records-table .row-open').allInnerTexts(), ['Charlie Group']);
    assert.ok((await stats(page)).includes('1 booking'), await stats(page));
    await page.locator('.ledger-stats').getByRole('button', { name: 'Clear filters' }).click();
    await page.waitForURL((url) => url.search === '');
    assert.equal(await page.locator('.records-table .record-row').count(), 4);

    // The package picker, and the step cards follow it.
    await page.locator('.ledger-pick select').selectOption('PKG-4');
    await page.waitForURL(/pkg=PKG-4/);
    assert.deepEqual(await page.locator('.records-table .row-open').allInnerTexts(), ['Delta Agency']);
    assert.ok(await page.locator('.split-card', { hasText: 'Reserved' }).isDisabled(), 'The step cards follow the package');
    await page.locator('.ledger-stats').getByRole('button', { name: 'Clear filters' }).click();
    await page.waitForURL((url) => url.search === '');

    // A link from a package opens the list already filtered.
    await page.goto(`${BASE_URL}/bookings?pkg=PKG-4`);
    await page.waitForSelector('.records-table');
    assert.deepEqual(await page.locator('.records-table .row-open').allInnerTexts(), ['Delta Agency']);
    assert.equal(await page.locator('.ledger-pick select').inputValue(), 'PKG-4');
    await page.close();

    const phone = await browser.newPage({ viewport: { width: 390, height: 800 } });
    await routeRecords(phone);
    await phone.goto(`${BASE_URL}/bookings?pkg=PKG-4`);
    await phone.waitForSelector('.record-item');
    assert.equal(await phone.locator('.record-item').count(), 1);
    const bar = phone.locator('.ledger-months .month-bar');
    assert.equal(await bar.count(), 1);
    assert.ok((await bar.innerText()).startsWith('September 2026'), await bar.innerText());
    const overflow = await phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 0, `The phone filters scroll sideways by ${overflow}px`);
    await bar.click();
    assert.equal(await phone.locator('.record-item').count(), 0, 'A folded month hides its bookings');
    assert.equal(await bar.count(), 1, 'and keeps its line');
    await phone.close();
  });

  await t.test('8a. A long list of bookings shows the latest month immediately', async () => {
    const page = await browser.newPage({ viewport: { width: 1024, height: 720 } });
    await routeRecords(page);
    const older = Array.from({ length: 14 }, (_, i) => booking(`BKG-${i}`, '2026-07-02', 'Older group', 'Paid', 5000, 1));
    await page.route('**/api/bookings', (r) => r.fulfill({ json: { bookings: [...bookings, ...older], packages } }));
    await page.goto(`${BASE_URL}/bookings`);
    await page.locator('.records-table').waitFor();
    assert.deepEqual(await page.locator('.records-table .row-open').allInnerTexts(), ['Bravo Travel', 'Alpha Tours']);
    await page.close();
  });

  await t.test('9. Expenses months fold to one line with a labelled total, and a short list starts open', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await routeRecords(page);
    await page.goto(`${BASE_URL}/expenses`);
    await page.waitForSelector('.records-table');
    const bars = page.locator('.records-table tr.month-bar-row');
    assert.equal(await bars.count(), 2);
    const first = (await bars.first().innerText()).replace(/\s+/g, ' ');
    assert.ok(
      first.includes('October 2026') && first.includes('2 expenses') && first.includes('Total ₱350,000') && first.includes('1 pending'),
      first,
    );
    // Three expenses are a short list, so both months start open.
    assert.equal(await page.locator('.records-table .record-row').count(), 3);
    const toggle = bars.first().getByRole('button', { name: 'October 2026' });
    assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
    const widths = () =>
      page.locator('.records-table thead th').evaluateAll((ths) => ths.map((th) => Math.round(th.getBoundingClientRect().width)));
    const openWidths = await widths();
    await toggle.click();
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
    assert.deepEqual(await widths(), openWidths, 'Folding a month leaves every column where it was');
    assert.equal(await page.locator('.records-table .record-row').count(), 1, 'Folding October leaves September');
    assert.equal(await bars.count(), 2, 'A folded month keeps its line and total');
    await page.getByRole('button', { name: 'List options', exact: true }).click();
    await page.getByRole('menuitem', { name: /Fold all months/ }).click();
    assert.equal(await page.locator('.records-table .record-row').count(), 0);
    await page.getByRole('button', { name: 'List options', exact: true }).click();
    await page.getByRole('menuitem', { name: /Open all months/ }).click();
    assert.equal(await page.locator('.records-table .record-row').count(), 3);
    await page.close();
  });

  await t.test('9b. A long expense history opens the newest month, lists a year at a time and opens search results', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await routeRecords(page);
    await page.route('**/api/expenses', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(longHistory()) }),
    );
    await page.goto(`${BASE_URL}/expenses`);
    await page.waitForSelector('.records-table');
    const bars = page.locator('.records-table tr.month-bar-row');
    assert.equal(await bars.count(), 12, 'A year of months first');
    const rows = page.locator('.records-table .record-row');
    assert.equal(await rows.count(), 1, 'Only the first month starts open');
    assert.match(await rows.innerText(), /EXP-113/, 'The newest expense is visible');
    await bars.first().click();
    assert.equal(await rows.count(), 0, 'The first month can still be folded');
    assert.ok((await page.locator('.list-footer').innerText()).includes('Showing 12 of 14 months'));
    await page.locator('.list-footer').getByRole('button', { name: 'Show all' }).click();
    assert.equal(await bars.count(), 14);

    await bars.filter({ hasText: 'March 2026' }).click();
    assert.deepEqual(await page.locator('.records-table .row-open').allInnerTexts(), ['Overhead'], 'A click on the line opens the month');
    assert.ok((await stats(page)).includes('14 expenses'), 'The figures count folded months too');

    await page.getByPlaceholder('Search expenses').fill('EXP-11');
    await page.waitForURL(/q=EXP-11/);
    assert.equal(await page.locator('.records-table .record-row').count(), 4, 'EXP-110 to EXP-113 are on show');
    await page.close();
  });

  await t.test('7. Expenses split by category, filter by it, and export the chosen period', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await routeRecords(page);
    await page.goto(`${BASE_URL}/expenses`);
    await page.waitForSelector('.records-table');

    assert.ok((await stats(page)).includes('Total spent ₱390,000 3 expenses'), 'The voided expense is not counted');
    // Each figure comes before the button that changes it.
    assert.ok((await stats(page)).includes('Still owed ₱50,000 1 pending Show pending'), await stats(page));
    assert.equal(await page.locator('.ledger-stats').getByRole('button', { name: 'Clear filters' }).count(), 0, 'Nothing to clear yet');
    const marketing = page.locator('.split-card', { hasText: 'Marketing' });
    assert.ok((await marketing.innerText()).includes('13%'), 'Marketing is 50,000 of 390,000');

    await marketing.click();
    await page.waitForURL(/category=Marketing/);
    assert.equal(await marketing.getAttribute('aria-pressed'), 'true');
    assert.deepEqual(await page.locator('.records-table .row-open').allInnerTexts(), ['Marketing']);
    assert.ok((await stats(page)).includes('Total spent ₱50,000 1 expense Clear filters'), await stats(page));
    assert.equal(await page.locator('.split-card').count(), 4, 'Every category keeps its card');
    await page.locator('.ledger-stats').getByRole('button', { name: 'Show pending' }).click();
    await page.waitForURL(/pending=1/);
    const owed = page.locator('.ledger-stat', { hasText: 'Still owed' });
    assert.ok(await owed.evaluate((el) => el.classList.contains('is-active')), 'The tile shows its filter is on');
    assert.ok(await owed.getByRole('button', { name: 'Show all' }).isVisible());
    assert.equal(await page.locator('.split-card').count(), 4, 'and keeps it when only pending expenses are shown');
    assert.ok(await page.locator('.split-card', { hasText: 'Overhead' }).isDisabled(), 'A category with nothing pending cannot be picked');
    await owed.getByRole('button', { name: 'Show all' }).click();
    await page.waitForURL((url) => !url.search.includes('pending'));
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await page.waitForURL((url) => !url.search.includes('category'));
    assert.ok((await stats(page)).includes('Total spent ₱390,000'));

    await page.goto(`${BASE_URL}/expenses?period=month`);
    await page.waitForSelector('.records-table');
    await page.getByRole('button', { name: 'List options', exact: true }).click();
    const href = await page.getByRole('menuitem', { name: /Export expenses/ }).getAttribute('href');
    assert.equal(href, '/api/export/expenses.csv?from=2026-10-01&to=2026-10-31');
    assert.ok((await stats(page)).includes('Total spent ₱350,000'));
    await page.close();
  });

  await t.test('7b. Expenses show a period as its days in words, and check a range of one\'s own', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await routeRecords(page);
    await page.goto(`${BASE_URL}/expenses`);
    await page.waitForSelector('.records-table');
    const boxes = page.locator('.period-select input[type="date"]');
    const note = page.locator('.period-message');

    // A named period needs no date boxes: its days are said beside it. "Any time" runs up to now,
    // so it says only how far back the expenses go.
    assert.equal(await boxes.count(), 0);
    assert.equal(await page.locator('.period-caption').innerText(), 'Since Sep 15, 2026');

    // "Custom range" brings the boxes, filled with the days on show, and goes to the start date.
    await page.locator('.period-select select').selectOption('custom');
    await page.waitForURL(/period=custom/);
    const [from, to] = [boxes.nth(0), boxes.nth(1)];
    assert.equal(await from.inputValue(), '2026-09-15');
    assert.equal(await to.inputValue(), '2026-10-06');
    assert.equal(await from.getAttribute('min'), '2026-09-15', 'Days before the first expense cannot be picked');
    assert.equal(await to.getAttribute('max'), '2026-10-06', 'nor days after the latest one');
    const focused = (index) =>
      page.waitForFunction((i) => document.activeElement === document.querySelectorAll('.period-select input[type="date"]')[i], index);
    await focused(0); // The start date is ready to pick.

    // An end picked before the start is refused, with a note, and the list keeps its range.
    await to.fill('2026-09-30');
    await page.waitForURL(/to=2026-09-30/);
    await from.fill('2026-10-03');
    assert.equal(await to.inputValue(), '', 'A start after the end empties the end');
    await focused(1); // and the end date is next.
    assert.equal(await note.innerText(), 'Now pick the end date.');
    await to.fill('2026-09-20');
    assert.equal(await note.innerText(), 'The end date is before the start date.');
    assert.equal(await to.getAttribute('aria-invalid'), 'true');
    assert.ok(page.url().includes('from=2026-09-15&to=2026-09-30'), page.url());

    // A day with no records is refused too.
    await to.fill('2026-10-20');
    assert.equal(await note.innerText(), 'Pick an end date from Sep 15, 2026 to Oct 6, 2026, the days with records.');
    assert.ok(page.url().includes('to=2026-09-30'), page.url());

    // A good end puts the range to use, and the note goes.
    await to.fill('2026-10-05');
    await page.waitForURL(/from=2026-10-03&to=2026-10-05/);
    await note.waitFor({ state: 'detached' });
    assert.deepEqual(await page.locator('.records-table .row-open').allInnerTexts(), ['Tour operations']);
    assert.ok((await stats(page)).includes('Total spent ₱300,000 1 expense'), await stats(page));
    await page.close();
  });

  await t.test('7c. An empty period says where the latest expenses are, and goes there', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await routeRecords(page);
    await page.goto(`${BASE_URL}/expenses?period=custom&from=2026-08-01&to=2026-08-31`);
    const empty = page.locator('.records-empty');
    await empty.waitFor();

    // A whole month is named, not shown as two dates.
    assert.equal(await page.locator('.period-select select').evaluate((el) => el.selectedOptions[0].textContent.trim()), 'August 2026');
    assert.equal(await page.locator('.period-caption').innerText(), 'Aug 1–31, 2026');
    const text = (await empty.innerText()).replace(/\s+/g, ' ');
    assert.ok(text.includes('Nothing recorded for August 2026') && text.includes('The latest expense is from Oct 6, 2026.'), text);

    await empty.getByRole('button', { name: 'Show October 2026' }).click();
    await page.waitForURL(/period=month/);
    assert.equal(await page.locator('.records-table .record-row').count(), 2);
    await page.close();
  });

  await t.test('7d. The figures and the cards under them make one framed block, their dividers in line', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await routeRecords(page);
    await page.goto(`${BASE_URL}/expenses`);
    await page.waitForSelector('.records-table');

    // One frame holds both rows, with nothing between them, and a figure is a cell of it, not a card of its own.
    const summary = page.locator('.ledger-summary');
    const figures = await edges(summary.locator('.ledger-stats'));
    const cards = await edges(summary.locator('.ledger-split'));
    assert.equal(cards.top, figures.bottom, 'The cards start where the figures end');
    assert.equal(await summary.locator('.ledger-stat').first().evaluate((el) => getComputedStyle(el).borderTopLeftRadius), '0px');

    // The second figure starts where the third card does, so the dividers of the two rows make one line.
    const second = await edges(summary.locator('.ledger-stat').nth(1));
    const third = await edges(summary.locator('.split-card').nth(2));
    assert.ok(Math.abs(second.left - third.left) <= 1, `The second figure starts at ${second.left}, the third card at ${third.left}`);

    await page.close();

    // On a phone the block runs the full width of the list's panel, its sides on the panel's own edges.
    const phonePage = await browser.newPage({ viewport: { width: 375, height: 812 } });
    await routeRecords(phonePage);
    await phonePage.goto(`${BASE_URL}/expenses`);
    const phoneSummary = phonePage.locator('.ledger-summary');
    await phoneSummary.waitFor();
    const block = await edges(phoneSummary);
    const panel = await edges(phonePage.locator('.ledger'));
    assert.ok(block.left - panel.left <= 1 && panel.right - block.right <= 1, `The block spans ${block.left}–${block.right}, the panel ${panel.left}–${panel.right}`);
    await phonePage.close();
  });

  await t.test('8. A list that fails to load says so and offers to try again', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await routeRecords(page);
    let failing = true;
    await page.route('**/api/bookings', (route) =>
      failing
        ? route.fulfill({ status: 500, contentType: 'application/json', body: '{}' })
        : route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ bookings, packages: [] }) }),
    );
    await page.goto(`${BASE_URL}/bookings`);
    const alert = page.locator('.load-error');
    await alert.waitFor();
    assert.ok((await alert.innerText()).includes('The bookings could not be loaded'));
    assert.equal(await page.getByText('No bookings yet').count(), 0, 'A failed load is not an empty list');

    failing = false;
    await alert.getByRole('button', { name: 'Try again' }).click();
    await page.waitForSelector('.records-table');
    assert.equal(await page.locator('.records-table .record-row').count(), 4);
    await page.close();
  });

  await t.test('9. Packages list compactly, filter to low slots from the address, and sort by slots left', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await routeRecords(page);
    await page.goto(`${BASE_URL}/packages?stock=low`);
    await page.waitForSelector('.records-table');

    assert.deepEqual(await page.locator('.records-table .row-open').allInnerTexts(), ['Beta Retreat', 'Gamma Tour']);
    assert.equal(await page.locator('.package-figure, .package-thumb-space').count(), 0, 'No empty photo boxes');

    await page.getByRole('button', { name: 'Slots', exact: true }).click();
    await page.waitForURL(/sort=slots-asc/);
    assert.equal(await page.locator('.records-table .row-open').first().innerText(), 'Gamma Tour');
    assert.ok((await page.locator('.records-table .record-row').first().innerText()).includes('1 left'));
    await page.close();
  });

  await t.test('10. The slot levels explain and filter the statuses, and a manager can change them', async () => {
    const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
    await routeRecords(page);
    await page.goto(`${BASE_URL}/packages`);
    await page.locator('.level-range').first().waitFor();
    assert.deepEqual(await page.locator('.level-range').allInnerTexts(), ['0–2 left', '3–12 left', '13+ left']);

    await page.getByRole('button', { name: /^Critical/ }).click();
    await page.waitForURL(/stock=critical/);
    assert.deepEqual(await page.locator('.record-item-title').allInnerTexts(), ['Gamma Tour']);

    await page.getByRole('button', { name: 'List options' }).click();
    await page.getByRole('menuitem', { name: /Set slot levels/ }).click();
    const panel = page.getByRole('dialog', { name: 'Set slot levels' });
    await panel.getByLabel('Critical', { exact: false }).and(page.locator('input')).fill('20');
    await panel.getByRole('button', { name: 'Raise the Low level' }).click();
    assert.equal(await panel.locator('#slot-level-low').inputValue(), '22', 'Low is pushed above Critical, then raised');

    const request = page.waitForRequest((r) => r.url().endsWith('/api/slot-alerts') && r.method() === 'PUT');
    await panel.getByRole('button', { name: 'Save levels' }).click();
    assert.deepEqual((await request).postDataJSON(), { low: 22, critical: 20 });
    await panel.waitFor({ state: 'detached' });
    await page.close();

    const staffPage = await browser.newPage({ viewport: { width: 375, height: 812 } });
    await routeRecords(staffPage, { ...owner, role: 'Staff' });
    await staffPage.goto(`${BASE_URL}/packages`);
    await staffPage.locator('.level-range').first().waitFor();
    await staffPage.getByRole('button', { name: 'List options' }).click();
    assert.equal(await staffPage.getByRole('menuitem', { name: /Set slot levels/ }).count(), 0);
    await staffPage.close();
  });
});
