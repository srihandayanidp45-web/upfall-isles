import { chromium } from 'playwright';

const scenes = [
  { name: '1-start', shot: 'start' },
  { name: '2-play', shot: 'play' },
  { name: '3-build', shot: 'build' },
  { name: '4-end', shot: 'end' },
];

async function takeScreenshots() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();

  for (const { name, shot } of scenes) {
    console.log(`Taking screenshot: ${name} (shot=${shot})`);
    await page.goto(`http://localhost:8080/?shot=${shot}&seed=7`);
    
    // Wait for __shotReady === true
    await page.waitForFunction(() => window.__shotReady === true, { timeout: 15000 });
    
    // Take screenshot
    await page.screenshot({
      path: `screenshots/${name}.jpg`,
      format: 'jpeg',
      quality: 80,
    });
    
    console.log(`Saved: screenshots/${name}.jpg`);
    
    // Reset __shotReady for next shot
    await page.evaluate(() => { window.__shotReady = false; });
  }

  await browser.close();
  console.log('All screenshots taken!');
}

takeScreenshots().catch(err => {
  console.error('Error:', err);
  process.exit(1);
});