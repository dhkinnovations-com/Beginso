import { test, expect, type BrowserContext, type Page } from '@playwright/test';

/**
 * Moving the form builder's pages, in a real browser (dragging cannot be measured in jsdom): the last page is dragged to the front, the other
 * steps slide out of its way while it is held, a click still only selects, the new order is what is saved, and the keyboard can do it too.
 */
const FORM_ID = 'e2e-pages-form';
const NAMES = ['Film details', 'Synopsis', 'Contact'];

async function installBackend(context: BrowserContext) {
  await context.addCookies([{ name: 'beginso_session', value: 'e2e.jwt', url: 'http://localhost:3100' }]);
  const saved: { id: string; order: number }[][] = [];
  const form = {
    _id: FORM_ID, workspaceId: null, title: 'E2E pages', description: '', status: 'draft', schemaVersion: 1, responseCount: 0, contentVersion: 1,
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', branding: {}, settings: { honeypotEnabled: true },
    pages: NAMES.map((title, order) => ({ id: `p${order + 1}`, order, title })),
    fields: NAMES.map((name, i) => ({ fieldId: `f${i + 1}`, pageId: `p${i + 1}`, label: `${name} question`, type: 'short_text', required: false, deleted: false, order: 0 })),
  };
  await context.route('**/api/backend/**', async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace('/api/backend/', '');
    const json = (body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (path === 'api/auth/me') return json({ success: true, user: { id: 'e2e-user', name: 'E2E User', email: 'e2e@example.com', onboardingCompleted: true } });
    if (path === `api/forms/${FORM_ID}` && req.method() === 'PATCH') {
      saved.push((req.postDataJSON() as { pages: { id: string; order: number }[] }).pages.map(({ id, order }) => ({ id, order })));
      return json({ ...form, contentVersion: 2 });
    }
    if (path === `api/forms/${FORM_ID}`) return json(form);
    if (req.method() === 'GET' && /workspaces|notifications|members|stages|tags/.test(path)) return json([]);
    return json({});
  });
  return { saved };
}

const steps = (page: Page) => page.getByRole('group', { name: 'Pages' }).locator('[aria-pressed]');
const step = (page: Page, name: string) => steps(page).filter({ hasText: name });
const order = async (page: Page) => (await steps(page).allInnerTexts()).map((t) => t.replace(/\s+/g, ''));

async function open(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/forms/${FORM_ID}/edit`);
  await expect(step(page, 'Film details')).toBeVisible({ timeout: 60000 });
}

test('the last page is dragged to the front: the others make room while it is held, and the new order is saved', async ({ page, context }) => {
  const backend = await installBackend(context);
  await open(page);
  expect(await order(page)).toEqual(['1.Filmdetails', '2.Synopsis', '3.Contact']);

  // a click only selects
  await step(page, 'Synopsis').click();
  await expect(step(page, 'Synopsis')).toHaveAttribute('aria-pressed', 'true');
  expect(backend.saved).toEqual([]);

  const from = (await step(page, 'Contact').boundingBox())!;
  const to = (await step(page, 'Film details').boundingBox())!;
  const before = to.x;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 });
  // held over the first place: the first page has slid to the right and already reads 2
  await expect.poll(async () => (await step(page, 'Film details').boundingBox())!.x).toBeGreaterThan(before + 40);
  await expect(step(page, 'Film details')).toContainText('2.');
  await page.mouse.up();

  await expect.poll(() => order(page)).toEqual(['1.Contact', '2.Filmdetails', '3.Synopsis']);
  // the page that was open stays open, and each page kept its own question
  await expect(step(page, 'Synopsis')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Synopsis question').first()).toBeVisible();

  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible();
  expect(backend.saved.at(-1)).toEqual([{ id: 'p3', order: 0 }, { id: 'p1', order: 1 }, { id: 'p2', order: 2 }]);
});

test('Shift + arrow keys move the focused page, which keeps the focus', async ({ page, context }) => {
  await installBackend(context);
  await open(page);
  await step(page, 'Film details').focus();
  await page.keyboard.press('Shift+ArrowRight');
  await expect.poll(() => order(page)).toEqual(['1.Synopsis', '2.Filmdetails', '3.Contact']);
  await expect(step(page, 'Film details')).toBeFocused();
  await page.keyboard.press('Shift+ArrowRight');
  await expect.poll(() => order(page)).toEqual(['1.Synopsis', '2.Contact', '3.Filmdetails']);
});
