import { connect } from './client.js';
import type { Selection } from './contracts.js';

export async function inspect(
  url: string,
  selector: string,
  viewport?: { width: number; height: number },
): Promise<Selection> {
  const api = await connect(url);
  const { chromium } = await import('playwright');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport });
    await page.goto(url);
    const locator = page.locator(selector);
    await locator.waitFor({ timeout: 10000 });
    if (new URL(page.url()).origin !== new URL(url).origin) throw Error('ORIGIN_CHANGED');
    return await locator.evaluate(
      async (el, m) => {
        const lib = await import('/__ivdni/browser.js' as string);
        return lib.createInspector(m).inspect(el);
      },
      await api.manifest(),
    );
  } finally {
    await browser.close();
  }
}

