import { test, expect, type BrowserContext } from '@playwright/test';

/**
 * "Add field" under the last question, in a real browser (focus, scrolling and where the menu opens cannot be measured in jsdom): the list of
 * types opens on screen, the chosen one is added at the end with its label selected, typing names it, and it is saved.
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

for (const viewport of [{ width: 1440, height: 800 }, { width: 768, height: 800 }]) {
  test(`${viewport.width}px: "Add field" adds the chosen type at the end, ready to type its question`, async ({ page, context }) => {
    const backend = await installBackend(context);
    await page.setViewportSize(viewport);
    await page.goto(`/forms/${FORM_ID}/edit`);
    const add = page.locator('button[aria-haspopup="menu"]').filter({ hasText: 'Add field' });
    // A menu closes when the page scrolls, and a scroll's event arrives a frame later: bring the button into view first, as a person does.
    const open = async () => {
      await add.scrollIntoViewIfNeeded();
      await page.waitForTimeout(600);
      await add.click();
    };
    const pick = async (type: string) => {
      await open();
      const choice = page.getByRole('menuitem', { name: type, exact: true });
      await expect(choice).toBeInViewport();
      await choice.click();
    };
    await expect(add).toBeVisible({ timeout: 60000 });

    await pick('Short Text');
    // the label that has the cursor (a card that is still folding away keeps its own for a moment)
    const label = page.locator('input[placeholder="Field label"]:focus');
    await expect(label).toHaveValue('Short Text');
    await expect(label).toBeInViewport();
    await page.keyboard.type('Your city');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'Select Your city field' })).toBeVisible();

    // again, straight away: the next one goes under it, of another type, found by typing
    await open();
    await page.getByRole('searchbox', { name: 'Search field types' }).last().fill('phone');
    await page.keyboard.press('Enter');
    await expect(label).toHaveValue(/Phone/);
    await page.keyboard.type('Your role');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: /^Select .* field$/ })).toHaveCount(10);

    await page.keyboard.press('Control+s');
    await expect.poll(() => backend.saved.length).toBeGreaterThan(0);
    expect(backend.saved.at(-1)!.slice(-2)).toEqual([
      { type: 'short_text', label: 'Your city', order: 8 },
      { type: 'phone', label: 'Your role', order: 9 },
    ]);
  });
}

test('a choice question: each option arrives selected, and a click on a default one selects it, in a real browser', async ({ page, context }) => {
  await installBackend(context);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/forms/${FORM_ID}/edit`);
  const add = page.locator('button[aria-haspopup="menu"]').filter({ hasText: 'Add field' });
  await expect(add).toBeVisible({ timeout: 60000 });
  await add.scrollIntoViewIfNeeded();
  await page.waitForTimeout(600);
  await add.click();
  await page.getByRole('menuitem', { name: 'Dropdown', exact: true }).click();
  const focused = page.locator('input:focus');
  await expect(focused).toHaveValue('Dropdown');
  await page.keyboard.type('Colour');
  await page.keyboard.press('Enter');

  const selection = () => page.evaluate(() => {
    const el = document.activeElement as HTMLInputElement;
    return el.value.slice(el.selectionStart ?? 0, el.selectionEnd ?? 0);
  });
  // the option a new question starts with: one click selects it (the mouse-up must not undo that)
  await page.locator('input[value="Option 1"]').click();
  await expect.poll(selection).toBe('Option 1');
  await page.keyboard.type('Red');
  await page.getByRole('button', { name: 'Add option' }).click();
  await expect.poll(selection).toBe('Option 2');
  await page.keyboard.type('Blue');
  await page.keyboard.press('Enter');
  await expect.poll(selection).toBe('Option 3');
  await page.keyboard.type('Green');
  for (const name of ['Red', 'Blue', 'Green']) await expect(page.locator(`input[value="${name}"]`)).toBeVisible();
});

test('390px: there is one "Add field" button, the bar at the bottom', async ({ page, context }) => {
  await installBackend(context);
  await page.setViewportSize({ width: 390, height: 780 });
  await page.goto(`/forms/${FORM_ID}/edit`);
  await expect(page.getByRole('button', { name: 'Select Question 1 field' })).toBeVisible({ timeout: 60000 });
  await expect(page.getByRole('button', { name: 'Add field' }).filter({ visible: true })).toHaveCount(1);
});
