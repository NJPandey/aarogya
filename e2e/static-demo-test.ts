import { test as base, expect, type BrowserContext, type Page } from '@playwright/test';

/**
 * The Next/Docker suite gets a fresh browser context per test; its API state
 * lives in the server's SQLite DB, so tests still form one serial journey.
 * In the GitHub Pages demo the database lives in localStorage. This fixture
 * therefore shares one browser context (and its localStorage) across the
 * serial file, while clearing only the session id after each test so loginAs()
 * starts signed out just like the cookie-based suite.
 */
export const test =
  process.env.E2E_STATIC_DEMO === '1'
    ? base.extend<{ page: Page }, { demoContext: BrowserContext }>({
        demoContext: [
          async ({ browser }, use) => {
            const context = await browser.newContext({
              viewport: { width: 1440, height: 1000 },
            });
            await use(context);
            await context.close();
          },
          { scope: 'worker' },
        ],
        page: async ({ demoContext }, use) => {
          const page = await demoContext.newPage();
          await page.setViewportSize({ width: 1440, height: 1000 });
          await use(page);
          await page
            .evaluate(() => localStorage.removeItem('aarogya-pages-demo-session-v1'))
            .catch(() => undefined);
          await page.close();
        },
      })
    : base;

export { expect };
