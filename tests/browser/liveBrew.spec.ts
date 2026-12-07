import { expect, test } from '@playwright/test';

test('the tablet live brew shows locked targets, a large chart, and working controls', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 690 });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/api/v1/**', (route) => route.abort('failed'));
  await page.goto('/');
  await expect(page.locator('#stat-machine')).toHaveText('Demo');
  await page.getByRole('button', { name: 'Shot', exact: true }).click();

  const live = page.getByRole('main', { name: 'Live brew' });
  await expect(live.getByRole('complementary', { name: 'Brew setup' })).toBeVisible();
  await expect(page.getByRole('slider', { name: 'Dose' })).toHaveCount(0);
  await expect(live.locator('#live-temp')).not.toHaveText('--');
  await expect(live.locator('#live-stage-rail .current')).toHaveCount(1);
  await expect(live.locator('progress')).toHaveAttribute('max', /^\d/);
  const canvas = live.getByRole('img');
  const box = await canvas.boundingBox();
  expect(box?.width).toBeGreaterThan(600);
  expect(box?.height).toBeGreaterThan(320);

  const temperature = live.getByRole('button', { name: 'Temp', exact: true });
  await temperature.click();
  await expect(temperature).toHaveAttribute('aria-pressed', 'false');
  await temperature.click();
  await expect(temperature).toHaveAttribute('aria-pressed', 'true');

  const ghost = live.getByRole('button', { name: /reference overlay/ });
  await expect(ghost).toHaveAttribute('aria-pressed', 'true');
  await ghost.click();
  await expect(ghost).toHaveAttribute('aria-pressed', 'false');

  await live.getByRole('button', { name: 'Stop shot', exact: true }).click();
  await expect(live).toHaveCount(0);
  await expect(page.getByRole('slider', { name: 'Dose' })).toBeVisible();
  expect(errors).toEqual([]);
});
