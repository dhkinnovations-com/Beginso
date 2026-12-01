import { test, expect, type BrowserContext } from '@playwright/test';

/**
 * The + under the last question, in a real browser (focus and scrolling cannot be measured in jsdom): one click adds a short text at the
 * end, it is on screen with its label selected, typing names it, and it is saved.
 */
const FORM_ID = 'e2e-add-text';

async function installBackend(context: BrowserContext) {
  await context.addCookies([{ name: 'beginso_session', value: 'e2e.jwt', url: 'http://localhost:3100' }]);
  const saved: { type: string; label: string; order: number }[][] = [];
  const form = {
    _id: FORM_ID, workspaceId: null, title: 'E2E add', description: '', status: 'draft', schemaVersion: 1, responseCount: 0, contentVersion: 1,
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', branding: {}, settings: { honeypotEnabled: true },
    pages: [{ id: 'p1', order: 0, title: 'About you' }],
    // enough questions for the + to start below the fold
    fields: Array.from({ length: 8 }, (_, i) => ({ fieldId: `f${i}`, pageId: 'p1', label: `Question ${i + 1}`, type: 'email', required: false, deleted: false, order: i })),
  };
  await context.route('**/api/backend/**', async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace('/api/backend/', '');
    const json = (body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (path === 'api/auth/me') return json({ success: true, user: { id: 'e2e-user', name: 'E2E User', email: 'e2e@example.com', onboardingCompleted: true } });
    if (path === `api/forms/${FORM_ID}` && req.method() === 'PATCH') {
      saved.push((req.postDataJSON() as { fields: { type: string; label: string; order: number }[] }).fields.map(({ type, label, order }) => ({ type, label, order })));
      return json({ ...form, contentVersion: 2 });
    }
    if (path === `api/forms/${FORM_ID}`) return json(form);
    if (req.method() === 'GET' && /workspaces|notifications|members|stages|tags/.test(path)) return json([]);
    return json({});
  });
  return { saved };
}

for (const viewport of [{ width: 1440, height: 800 }, { width: 390, height: 780 }]) {
  test(`${viewport.width}px: the + adds a short text at the end, ready to type its question`, async ({ page, context }) => {
    const backend = await installBackend(context);
    await page.setViewportSize(viewport);
    await page.goto(`/forms/${FORM_ID}/edit`);
    const add = page.getByRole('button', { name: 'Add short text' });
    await expect(add).toBeVisible({ timeout: 60000 });

    await add.scrollIntoViewIfNeeded();
    await add.click();
    // the label that has the cursor (a card that is still folding away keeps its own for a moment)
    const label = page.locator('input[placeholder="Field label"]:focus');
    await expect(label).toHaveValue('Short Text');
    await expect(label).toBeInViewport();
    await page.keyboard.type('Your city');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'Select Your city field' })).toBeVisible();

    // again, straight away: the next one goes under it
    await add.click();
    await expect(label).toHaveValue('Short Text');
    await page.keyboard.type('Your role');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: /^Select .* field$/ })).toHaveCount(10);

    await page.keyboard.press('Control+s');
    await expect.poll(() => backend.saved.length).toBeGreaterThan(0);
    expect(backend.saved.at(-1)!.slice(-2)).toEqual([
      { type: 'short_text', label: 'Your city', order: 8 },
      { type: 'short_text', label: 'Your role', order: 9 },
    ]);
  });
}
