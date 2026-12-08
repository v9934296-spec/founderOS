import { expect, test } from '@playwright/test';

test('missing credentials show a setup error and protect each workspace route', async ({ page }) => {
  for (const section of ['overview', 'projects', 'agents', 'tasks', 'approvals', 'activity', 'integrations', 'settings']) {
    await page.goto('http://localhost:3170/' + section);
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('main').getByRole('alert')).toContainText('Supabase setup required');
    await expect(page.getByRole('navigation')).toHaveCount(0);
  }
  for (const width of [375, 760, 1280]) {
    await page.setViewportSize({ width, height: 812 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: test.info().outputPath('setup-' + width + '.png') });
  }
});
