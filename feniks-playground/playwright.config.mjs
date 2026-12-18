import { defineConfig } from '@playwright/test';

export default defineConfig({
    testDir: './tests/browser',
    workers: 1,
    retries: 0,
    reporter: 'list',
    outputDir: './artifacts/playwright',
    use: {
        headless: true,
        serviceWorkers: 'block',
        launchOptions: { chromiumSandbox: true }
    }
});
