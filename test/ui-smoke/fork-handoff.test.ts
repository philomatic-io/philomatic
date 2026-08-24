/**
 * Fork, one click: on an origin that also serves a workbench, the public
 * page's Fork button opens the workbench with the track imported and selected — no file
 * download, no manual import. (Everywhere else the button keeps downloading the bundle.)
 */
import { describe, it, expect, afterEach } from 'vitest';
import { uiSmokeReady } from './harness';
import { oneOriginStack, type OneOrigin } from './one-origin';
import { PhilomaticEngine } from '../../src/engine';

let stack: OneOrigin | undefined;
afterEach(() => stack?.close());

describe.runIf(uiSmokeReady())('fork hand-off', () => {
  it('the public page Fork opens the workbench with the track yours', async () => {
    stack = await oneOriginStack();
    const { url } = stack;
    // A community track on the registry, published by its (signed-in) author.
    const author = await stack.signIn('Author');
    const e = PhilomaticEngine.open(':memory:');
    e.captureSource({ url: 'https://ex.com/a', title: 'The Reading', track: 'Logic 101' });
    e.publish({ ref: 'Logic 101' });
    expect(
      (
        await fetch(`${url}/publish`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', cookie: `pm_session=${author}`, 'sec-fetch-site': 'same-origin' },
          body: JSON.stringify(e.publication('Logic 101')),
        })
      ).status,
    ).toBe(200);

    const { chromium } = await import('playwright-core');
    const { findChromium } = (await import('./harness')) as unknown as { findChromium?: () => string };
    const b = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM ?? findChromium?.(), headless: true, args: ['--no-sandbox'] });
    const ctx = await b.newContext({ viewport: { width: 1400, height: 900 } });
    await ctx.addInitScript(() => localStorage.setItem('pm.backend', 'browser'));
    const page = await ctx.newPage();
    await page.goto(`${url}/t/syl_logic-101`, { waitUntil: 'domcontentloaded' });
    // This origin serves a workbench, so the page offers the way back to it.
    await page.waitForSelector('.reg-mylib', { timeout: 15000 });
    expect(await page.locator('.reg-mylib').getAttribute('href')).toBe('/app');
    // The byline names the owner by handle and wears the registry's tallies — on the
    // registry's OWN page, where the bundle arrives inline and no track id is passed.
    await expect.poll(async () => await page.locator('.pub-owner').innerText().catch(() => ''), { timeout: 15000 }).toContain('by ');
    // The counts ride the buttons — signed OUT too, where Follow opens the sign-in.
    await expect.poll(async () => await page.locator('.pub-follow .pub-count').count(), { timeout: 15000 }).toBe(1);
    expect(await page.locator('.pub-fork.top .pub-count').count()).toBe(1);
    await page.waitForSelector('.pub-fork.top', { timeout: 15000 });
    // The probe needs a beat; then the button should NAVIGATE, not download.
    await page.waitForTimeout(800);
    await page.locator('.pub-fork.top').click();
    await page.waitForURL(/\/app/, { timeout: 15000 });
    // The workbench comes up with the fork done: the track is in the library, selected.
    await page.waitForSelector('.topbar', { timeout: 20000 });
    await expect.poll(async () => await page.locator('.item', { hasText: 'Logic 101' }).count(), { timeout: 15000 }).toBeGreaterThan(0);
    await expect.poll(async () => (await page.locator('.detail').innerText().catch(() => '')).includes('Logic 101'), { timeout: 15000 }).toBe(true);
    await b.close();
  }, 180000);
});
