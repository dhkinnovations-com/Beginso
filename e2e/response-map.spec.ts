import { test, expect, type BrowserContext } from '@playwright/test';

/**
 * The map of where responses come from, with the real map library (the unit tests stand one in): it draws its tiles, a pin and an
 * approximate area for each place, and raises no error. The backend and the map tiles are faked in the browser.
 */
const BLANK_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const place = (city: string, lat: number, lng: number, count: number) => ({ country: 'India', region: 'MH', city, lat, lng, count, accuracyKm: 5 });

async function install(context: BrowserContext, locations: ReturnType<typeof place>[]) {
  await context.addCookies([{ name: 'beginso_session', value: 'e2e.jwt', url: 'http://localhost:3100' }]);
  await context.route('https://tile.openstreetmap.org/**', (route) => route.fulfill({ status: 200, contentType: 'image/png', body: BLANK_PNG }));
  await context.route('**/api/backend/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/backend/', '');
    const json = (body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (path === 'api/auth/me') return json({ success: true, user: { id: 'u1', name: 'E2E User', email: 'e2e@example.com', onboardingCompleted: true } });
    if (path === 'api/workspaces') return json({ success: true, workspaces: [], total: 0 });
    if (path === 'api/dashboard/analytics') {
      return json({ success: true, analytics: { totalForms: 1, publishedForms: 1, totalResponses: 89, responsesThisMonth: 2, recentActivity: [], locations } });
    }
    // Home shows its figures only to someone who has a form
    const form = { _id: 'f1', workspaceId: null, title: 'Form', description: '', status: 'published', schemaVersion: 1, responseCount: 89, contentVersion: 1, createdAt: '2026-10-01T00:00:00.000Z', updatedAt: '2026-10-20T00:00:00.000Z', pages: [], branding: {}, settings: {}, fields: [] };
    if (path === 'api/forms') return json({ success: true, forms: [form], total: 1, page: 1, limit: 20, pages: 1, totalPages: 1 });
    if (route.request().method() === 'GET' && /notifications|members|stages|tags|views|activity|dashboards|trends/.test(path)) return json([]);
    return json({});
  });
}

for (const [name, locations] of [
  ['one place', [place('Mumbai', 18.99, 72.83, 2)]],
  ['two places', [place('Mumbai', 18.99, 72.83, 12), place('Delhi', 28.6, 77.2, 8)]],
] as const) {
  test(`the response map draws ${name}, each with its approximate area`, async ({ page, context }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await install(context, [...locations]);
    await page.goto('/dashboard');

    const map = page.getByRole('application', { name: 'Map of where responses came from' });
    await map.scrollIntoViewIfNeeded({ timeout: 60000 });
    await expect(map.locator('img.leaflet-tile').first()).toBeAttached();
    await expect(map.locator('.leaflet-overlay-pane path')).toHaveCount(locations.length * 2); // an area and a pin
    await expect(map.locator('.leaflet-control-attribution')).toContainText('OpenStreetMap');
    await expect(map.locator('.leaflet-control-attribution')).toContainText('GeoLite by MaxMind');

    // with one place the map is close enough for the area to show around its pin (places far apart are seen from further away)
    if (locations.length === 1) {
      const widths = await map.locator('.leaflet-overlay-pane path').evaluateAll((paths) => paths.map((p) => p.getBoundingClientRect().width));
      expect(Math.max(...widths)).toBeGreaterThan(60);
    }
    expect(errors).toEqual([]);

    await page.getByRole('button', { name: 'View map full screen' }).click();
    await expect(page.getByRole('dialog').locator('.leaflet-overlay-pane path')).toHaveCount(locations.length * 2);
    expect(errors).toEqual([]);
  });
}
