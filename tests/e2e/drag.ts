import { expect, type Locator, type Page } from '@playwright/test';

// Real browser input: mouse events on desktop and a long-press touch sequence on mobile.
export async function dragMeal(
  page: Page,
  handle: Locator,
  target: Locator,
  touch: boolean,
  screenshot: string,
) {
  const from = await handle.boundingBox(),
    to = await target.boundingBox();
  if (!from || !to) throw new Error('Repas ou créneau invisible.');
  const start = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
  const end = { x: to.x + to.width / 2, y: to.y + to.height / 2 };
  const overlay = page.locator('.meal-drag-overlay');
  if (touch) {
    const session = await page.context().newCDPSession(page);
    try {
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ ...start, id: 0 }],
      });
      await page.waitForTimeout(300); // Explicitly exercise the 250ms touch activation delay.
      await expect(overlay).toBeVisible();
      for (let index = 1; index <= 12; index++)
        await session.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [
            {
              x: start.x + ((end.x - start.x) * index) / 12,
              y: start.y + ((end.y - start.y) * index) / 12,
              id: 0,
            },
          ],
        });
      await expect(target).toHaveClass(/is-drop-target/);
      const box = await overlay.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(-1);
      expect(box!.y).toBeGreaterThanOrEqual(-1);
      await page.screenshot({ path: screenshot, fullPage: false });
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } finally {
      await session.detach();
    }
  } else {
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + 9, start.y, { steps: 2 });
    await expect(overlay).toBeVisible();
    await page.mouse.move(end.x, end.y, { steps: 15 });
    await expect(target).toHaveClass(/is-drop-target/);
    const box = await overlay.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(-1);
    expect(box!.y).toBeGreaterThanOrEqual(-1);
    await page.screenshot({ path: screenshot, fullPage: false });
    await page.mouse.up();
  }
  await expect(overlay).toHaveCount(0);
}
