import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test('seed: synthetic application loads', async ({ context, page }) => {
    await context.route('**/*', route => route.abort());
    const html = await readFile(new URL('../../fixtures/expert-register.html', import.meta.url), 'utf8');
    await page.setContent(html);
    await expect(page.getByRole('heading', { name: 'Expert Register' })).toBeVisible();
});
