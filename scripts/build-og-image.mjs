// Draws scripts/og-image.html into src/app/opengraph-image.png (1200x630), the share picture of every page.
import { chromium } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.goto(new URL('og-image.html', import.meta.url).href, { waitUntil: 'networkidle' });
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: fileURLToPath(new URL('../src/app/opengraph-image.png', import.meta.url)) });
await browser.close();
