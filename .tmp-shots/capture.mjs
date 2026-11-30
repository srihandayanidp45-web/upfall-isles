import { chromium } from 'playwright';

const scenes = process.argv.slice(2);
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const page = await context.newPage();
page.on('console', (m) => console.log('[console]', m.type(), m.text()));
page.on('pageerror', (e) => console.log('[pageerror]', e.message));

for (const shot of scenes) {
  await page.goto(`http://localhost:8080/?shot=${shot}&seed=7`);
  await page.waitForFunction(() => window.__shotReady === true, { timeout: 20000 });
  await page.screenshot({ path: `.tmp-shots/test-${shot}.jpg`, type: 'jpeg', quality: 85 });
  console.log('saved', shot);
  await page.evaluate(() => { window.__shotReady = false; });
}
await browser.close();
