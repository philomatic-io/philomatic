/**
 * The drag gesture matrix, driven end-to-end. One test per gesture
 * family, each proving the WRITE and its UNDO — the throwaway verification scripts that
 * built the wave, made permanent. Real DragEvents with a DataTransfer (the harness lesson:
 * synthetic mouse moves silently do nothing for `draggable` elements).
 */
import { describe, it, afterEach, expect } from 'vitest';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { uiSmokeReady } from './harness';

const S: Server[] = [];
afterEach(() => { for (const s of S.splice(0)) s.close(); });

async function stack() {
  const { createIngestServer } = await import('../../src/server/ingest');
  const srv = createIngestServer({ db: ':memory:' });
  S.push(srv);
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  const app = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  const post = (path: string, body: unknown) =>
    fetch(app + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  await post('/import', {
    version: 2,
    concepts: [{ name: 'Model Theory' }],
    sources: [
      { title: 'Alpha Book', modality: 'text' },
      { title: 'Beta Book', modality: 'text' },
      { title: 'Gamma Book', modality: 'text' },
      { title: 'Loose Book', modality: 'text', explains: ['Model Theory'] },
    ],
    tracks: [{ title: 'Drag Track', includes: ['Model Theory'], includeSources: ['Alpha Book', 'Beta Book', 'Gamma Book', 'Loose Book'] }],
  });
  const snap = (await (await fetch(`${app}/snapshot`)).json()) as { sources: { id: string; title: string }[]; tracks: { id: string }[] };
  const idOf = (t: string) => snap.sources.find((x) => x.title.startsWith(t))!.id;
  // One in-context pair and one GLOBAL pair — the two stored shapes cuts must honour.
  await post('/link', { srcType: 'source', srcId: idOf('Alpha'), type: 'PRECEDES', dstType: 'source', dstId: idOf('Beta'), trackContextId: snap.tracks[0]!.id });
  await post('/link', { srcType: 'source', srcId: idOf('Beta'), type: 'PRECEDES', dstType: 'source', dstId: idOf('Gamma') });
  const edges = async () => {
    const g = (await (await fetch(`${app}/graph`)).json()) as { edges: { srcId: string; dstId: string; type: string }[] };
    return g.edges.filter((e) => e.type === 'PRECEDES').map((e) => `${e.srcId}>${e.dstId}${(e as { trackContextId?: string }).trackContextId !== undefined ? ':ctx' : ''}`).sort();
  };
  const abouts = async (sid: string) => {
    const g = (await (await fetch(`${app}/graph`)).json()) as { edges: { srcId: string; type: string }[] };
    return g.edges.filter((e) => e.type === 'ABOUT' && e.srcId === sid).length;
  };
  return { app, idOf, edges, abouts };
}

async function openEditing(app: string) {
  const { chromium } = await import('playwright-core');
  const { findChromium } = (await import('./harness')) as unknown as { findChromium?: () => string };
  const b = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM ?? findChromium?.(), headless: true, args: ['--no-sandbox'] });
  const page = await (await b.newContext({ viewport: { width: 1500, height: 1100 } })).newPage();
  await page.goto(app, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.topbar', { timeout: 20000 });
  await page.locator('.item', { hasText: 'Drag Track' }).first().click();
  await page.waitForSelector('.detail .edit-toggle', { timeout: 15000 });
  await page.locator('.detail .edit-toggle').click();
  await page.waitForTimeout(200);
  return { b, page };
}

describe.runIf(uiSmokeReady())('drag gestures (DR-S5)', () => {
  it('gap strips: an untouched source drops in cleanly, folding hints, no-nav, one-undo', async () => {
    const { app, idOf, edges } = await stack();
    const { b, page } = await openEditing(app);
    const before = await edges();

    // Edit mode kills navigation: clicking a row stays on the track.
    await page.locator('.detail .rail-topic-source', { hasText: 'Alpha Book' }).first().click();
    await page.waitForTimeout(250);
    expect((await page.locator('.detail').innerText()).includes('Drag Track'), 'no navigation while editing').toBe(true);

    // Drag Loose: hints fold; only gaps with a sayable strip glow; hovering unfolds LIVE only.
    const row = page.locator('.detail .rail-topic-source', { hasText: 'Loose Book' }).first();
    const dt = await page.evaluateHandle(() => new DataTransfer());
    await row.dispatchEvent('dragstart', { dataTransfer: dt });
    await page.waitForTimeout(150);
    expect(await page.locator('.detail .gap-strip').count(), 'strips folded until hover').toBe(0);
    expect(await page.locator('.detail .gap-hint.live').count()).toBeGreaterThan(0);
    const hint = page.locator('.detail .gap-hint.live').first();
    await hint.dispatchEvent('dragover', { dataTransfer: dt });
    await page.waitForTimeout(200);
    expect(await page.locator('.detail .gap-strip.off').count(), 'inert strips never render').toBe(0);

    // Drop on the first live strip; a source with no relations has nothing to move, so
    // exactly the strip's edges land and everything else stands.
    const strip = page.locator('.detail .gap-strip').first();
    await strip.dispatchEvent('dragover', { dataTransfer: dt });
    await strip.dispatchEvent('drop', { dataTransfer: dt });
    await row.dispatchEvent('dragend', { dataTransfer: dt });
    await page.waitForTimeout(600);
    const after = await edges();
    expect(after.length, 'the drop asserted; nothing to retract').toBeGreaterThan(before.length);
    expect(before.every((e) => after.includes(e)), 'old pairs survive an untouched drop').toBe(true);
    expect(after.some((e) => e.includes(idOf('Loose'))), 'the dragged source gained the relation').toBe(true);

    // ONE Ctrl+Z reverts the whole gesture.
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(600);
    expect(await edges(), 'undo restores the exact prior state').toEqual(before);
    await b.close();
  }, 120000);

  it('a drop MOVES: the old in-track relation goes with the drag, the every-track one stays, one undo', async () => {
    const { app, idOf, edges } = await stack();
    const { b, page } = await openEditing(app);
    const before = await edges(); // Alpha>Beta in-context, Beta>Gamma every-track

    // The order ledger stays out of the way until a row is hovered — the move IS the
    // correction; the chips are for seeing and pruning, never a prerequisite of the drag.
    expect(await page.locator('.order-chips').first().evaluate((el) => getComputedStyle(el).opacity)).toBe('0');

    const beta = page.locator('.detail .rail-topic-source', { hasText: 'Beta Book' }).first();
    const dt = await page.evaluateHandle(() => new DataTransfer());
    await beta.dispatchEvent('dragstart', { dataTransfer: dt });
    await page.waitForTimeout(150);
    const hint = page.locator('.detail .gap-hint.live').first();
    await hint.dispatchEvent('dragover', { dataTransfer: dt });
    await page.waitForTimeout(200);
    const strip = page.locator('.detail .gap-strip').first();
    await strip.dispatchEvent('dragover', { dataTransfer: dt });
    await strip.dispatchEvent('drop', { dataTransfer: dt });
    await beta.dispatchEvent('dragend', { dataTransfer: dt });
    await page.waitForTimeout(600);

    const after = await edges();
    expect(after, 'the drop wrote a move').not.toEqual(before);
    expect(after.includes(`${idOf('Alpha')}>${idOf('Beta')}:ctx`), 'the old in-track relation went with the move — no chip hunt first').toBe(false);
    expect(after.includes(`${idOf('Beta')}>${idOf('Gamma')}`), 'the every-track relation stays — the source page manages those').toBe(true);

    // ONE Ctrl+Z restores the exact prior order, retractions and all.
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(600);
    expect(await edges()).toEqual(before);
    await b.close();
  }, 120000);

  it('the order ledger: hover a row in edit mode → every relation as ↑/↓ chips; × cuts one, as stored; one undo', async () => {
    const { app, edges } = await stack();
    const { b, page } = await openEditing(app);
    const before = await edges(); // Alpha>Beta in-context, Beta>Gamma every-track

    // Beta reads after Alpha (↑1) and before Gamma (↓3): both directions, on hover only.
    const beta = page.locator('.detail .rail-topic-source', { hasText: 'Beta Book' }).first();
    expect(await beta.locator('.order-chips').count(), 'the ledger is in the row').toBe(1);
    expect(await beta.locator('.order-chips').evaluate((el) => getComputedStyle(el).opacity), 'hidden until hovered').toBe('0');
    await beta.hover();
    await expect.poll(async () => await beta.locator('.order-chips').evaluate((el) => getComputedStyle(el).opacity), { timeout: 5000 }).toBe('1');
    expect(await beta.locator('.gut-rel.after').count(), 'one predecessor').toBe(1);
    expect(await beta.locator('.gut-rel.before').count(), 'one successor').toBe(1);

    // The × on the every-track chip cuts that pair AS STORED (context-free), nothing else.
    await beta.locator('.gut-rel.before').hover();
    await beta.locator('.gut-rel.before .gut-x').click();
    await page.waitForTimeout(600);
    const cut = await edges();
    expect(cut.length, 'exactly one pair gone').toBe(before.length - 1);
    expect(cut.every((e) => before.includes(e)), 'and nothing else changed').toBe(true);
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(600);
    expect(await edges(), 'undo restores the pair in its stored shape').toEqual(before);
    await b.close();
  }, 120000);

  it('ABOUT gestures: source → concept heading, chip → row; repeats no-op', async () => {
    const { app, idOf, abouts } = await stack();
    const { b, page } = await openEditing(app);

    // Source onto the concept-group heading.
    const alpha = page.locator('.detail .rail-topic-source', { hasText: 'Alpha Book' }).first();
    const dt = await page.evaluateHandle(() => new DataTransfer());
    await alpha.dispatchEvent('dragstart', { dataTransfer: dt });
    const head = page.locator('.detail .rail-topic-head', { hasText: 'Model Theory' }).first();
    await head.dispatchEvent('dragover', { dataTransfer: dt });
    await head.dispatchEvent('drop', { dataTransfer: dt });
    await alpha.dispatchEvent('dragend', { dataTransfer: dt });
    await page.waitForTimeout(600);
    expect(await abouts(idOf('Alpha')), 'source→heading wrote ONE about').toBe(1);

    // Concept chip off Loose's row onto Beta's row.
    const chip = page.locator('.detail .rail-topic-source', { hasText: 'Loose Book' }).locator('.outline-cchip', { hasText: 'Model Theory' }).first();
    const dt2 = await page.evaluateHandle(() => new DataTransfer());
    await chip.dispatchEvent('dragstart', { dataTransfer: dt2 });
    const beta = page.locator('.detail .rail-topic-source', { hasText: 'Beta Book' }).first();
    await beta.dispatchEvent('dragover', { dataTransfer: dt2 });
    await beta.dispatchEvent('drop', { dataTransfer: dt2 });
    await page.waitForTimeout(600);
    expect(await abouts(idOf('Beta')), 'chip→row wrote ONE about').toBe(1);

    // A repeat drop is a silent no-op — still one edge.
    const dt3 = await page.evaluateHandle(() => new DataTransfer());
    await alpha.dispatchEvent('dragstart', { dataTransfer: dt3 });
    await head.dispatchEvent('dragover', { dataTransfer: dt3 });
    await head.dispatchEvent('drop', { dataTransfer: dt3 });
    await alpha.dispatchEvent('dragend', { dataTransfer: dt3 });
    await page.waitForTimeout(500);
    expect(await abouts(idOf('Alpha')), 'repeat drop no-ops').toBe(1);

    // Undo unwinds the LAST write (Beta's about), one gesture at a time.
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(600);
    expect(await abouts(idOf('Beta')), 'undo removed the chip-drop about').toBe(0);
    expect(await abouts(idOf('Alpha')), 'the earlier gesture untouched').toBe(1);
    await b.close();
  }, 120000);
});
