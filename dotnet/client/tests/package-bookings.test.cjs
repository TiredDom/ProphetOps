const test = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { spawn, spawnSync } = require('node:child_process');
const http = require('node:http');

const PORT = 5185;
const BASE_URL = `http://localhost:${PORT}`;
const owner = { name: 'Renan & Tina', email: 'owner@prophetops.com', role: 'Owner / Management', defaultPath: '/home' };

function booking(n, client, y, extra = {}) {
  return {
    id: `BKG-${n}`, backendId: n, revision: 1, ds: `2026-10-${String(n - 1000).padStart(2, '0')}`, y, client,
    package: 'Alpha Escape', packageId: 'PKG-1', entryType: 'Package preset', destination: 'Palawan',
    grossRevenue: y * 10000, paymentStatus: 'Paid', bookingStatus: 'Confirmed', staffAssigned: null,
    source: 'Package preset', notes: null, voided: false, voidReason: null, ...extra,
  };
}

// Ten active bookings on PKG-1 (newest is BKG-1010), plus one voided, one cancelled, one on another package.
const many = [];
for (let n = 1; n <= 10; n += 1) many.push(booking(1000 + n, `Client ${n}`, 2));
many[9].travelDate = '2026-12-20';
const extras = [
  booking(1011, 'Voided Vera', 9, { voided: true }),
  booking(1012, 'Closed Carl', 7, { closed: true, bookingStatus: 'Cancelled' }),
  booking(1013, 'Other Olga', 3, { packageId: 'PKG-2' }),
];
const pkg = (id, name, avail, sold, reserved) => ({
  id, backendId: Number(id.replace(/\D/g, '')), revision: 1, packageName: name, destination: 'Palawan', duration: '3D2N',
  basePrice: 10000, inclusions: null, availableSlots: avail, soldCount: sold, reservedCount: reserved, status: 'Normal', imageUrl: null,
});
const packages = [pkg('PKG-1', 'Alpha Escape', 30, 20, 0), pkg('PKG-2', 'Beta Retreat', 10, 3, 0), pkg('PKG-3', 'Gamma Tour', 10, 0, 0)];

async function route(page, { bookings = [...many, ...extras], fail = 0 } = {}) {
  const json = (body) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  const state = { calls: 0 };
  await page.route('**/api/auth/me', (r) => r.fulfill(json(owner)));
  await page.route('**/api/app/config', (r) => r.fulfill(json({ today: '2026-10-13', timeZone: 'Asia/Manila' })));
  await page.route('**/api/forecast**', (r) => r.fulfill({ status: 404, contentType: 'application/json', body: '{}' }));
  await page.route('**/api/inventory', (r) => r.fulfill(json(packages)));
  await page.route('**/api/slot-alerts', (r) => r.fulfill(json({ low: 12, critical: 2 })));
  await page.route('**/api/activity**', (r) => r.fulfill(json([])));
  await page.route('**/api/bookings', (r) => {
    state.calls += 1;
    if (state.calls <= fail) return r.fulfill({ status: 500, contentType: 'application/json', body: '{}' });
    return r.fulfill(json({ bookings, packages }));
  });
  return state;
}

function waitForServer(url, timeoutMs = 20000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    function ping() {
      http.get(url, () => resolve()).on('error', () => {
        if (Date.now() - start > timeoutMs) reject(new Error(`Server at ${url} did not start`));
        else setTimeout(ping, 300);
      });
    }
    ping();
  });
}

test('Who booked, in the package panel', async (t) => {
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
        try { spawnSync('taskkill', ['/pid', String(serverProcess.pid), '/f', '/t'], { stdio: 'ignore' }); } catch (_) {}
      }
      try { serverProcess.stdout?.destroy(); serverProcess.stderr?.destroy(); serverProcess.kill('SIGKILL'); } catch (_) {}
    }
    setTimeout(() => process.exit(process.exitCode || 0), 100);
  });

  await t.test('lists active bookings, newest first, with counts and links', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const state = await route(page);
    await page.goto(`${BASE_URL}/packages?open=PKG-1`);
    const section = page.locator('.who-booked');
    await section.waitFor();
    await page.locator('.who-row').first().waitFor();

    const text = (await section.innerText()).replace(/\s+/g, ' ');
    assert.ok(text.includes('10 bookings · 20 passengers in all'), text);
    assert.ok(text.includes('2 cancelled or removed bookings not counted'), text);
    assert.ok(!text.includes('Voided Vera') && !text.includes('Closed Carl') && !text.includes('Other Olga'), text);
    assert.equal(await page.locator('.who-row').count(), 8, 'At most eight rows');
    assert.equal(await page.locator('.who-client').first().innerText(), 'Client 10', 'Newest first');
    assert.ok((await page.locator('.who-row').first().innerText()).includes('Travels Dec 20, 2026'));
    assert.ok((await page.locator('.who-row').nth(1).innerText()).includes('Booked Oct 9, 2026'));

    assert.equal(await page.locator('.who-open').first().getAttribute('href'), '/bookings?open=BKG-1010');
    assert.equal(await page.locator('.who-client').first().getAttribute('href'), '/bookings?q=Client+10');
    assert.equal(await page.getByRole('link', { name: 'See all 10 bookings' }).getAttribute('href'), '/bookings?pkg=PKG-1');
    assert.equal(await page.locator('a[href="/bookings?pkg=PKG-1"]').count(), 1, 'One link to the filtered booking list');

    // Opening another package does not load the bookings again.
    assert.equal(state.calls, 1);
    await page.close();
  });

  await t.test('a booking row opens that booking and Back returns to the package', async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 800 } });
    await route(page);
    await page.goto(`${BASE_URL}/packages?open=PKG-1`);
    await page.locator('.who-row').first().waitFor();
    const open = page.locator('.who-meta').first();
    await open.click({ position: { x: 300, y: 8 } });
    await page.waitForURL(/\/bookings(\?|$)/);
    await page.getByText('BKG-1010').first().waitFor();
    assert.equal(await page.getByText('Client 10').count() > 0, true, 'The booking panel for that booking is showing');
    await page.goBack();
    await page.waitForURL(/\/packages\?open=PKG-1/);
    await page.locator('.who-booked').waitFor();
    await page.close();
  });

  await t.test('empty, and error with retry', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const state = await route(page, { fail: 1 });
    await page.goto(`${BASE_URL}/packages?open=PKG-3`);
    await page.getByRole('alert').filter({ hasText: 'could not load the bookings' }).waitFor();
    await page.getByRole('button', { name: 'Try again' }).click();
    await page.getByText('No one has booked this package yet.').waitFor();
    assert.equal(await page.getByRole('link', { name: /See its bookings/ }).getAttribute('href'), '/bookings?pkg=PKG-3');
    assert.equal(state.calls, 2);
    assert.equal(await page.locator('.who-row').count(), 0);
    await page.close();
  });
});
