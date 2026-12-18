import { chromium, type BrowserContext, type BrowserContextOptions, type Page } from 'playwright';

export const SEEDED_RANDOM = `
(() => {
    let state = 0x5eed;
    const next = () => {
        state = (state + 0x6d2b79f5) | 0;
        let t = Math.imul(state ^ (state >>> 15), state | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return (t ^ (t >>> 14)) >>> 0;
    };
    crypto.getRandomValues = (array) => {
        const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
        for (let index = 0; index < bytes.length; index++) bytes[index] = next() & 255;
        return array;
    };
})();
`;

export type JourneyBrowser = {
  version(): string;
  close(): Promise<void>;
  newContext(options?: BrowserContextOptions): Promise<BrowserContext>;
  newPage(options?: BrowserContextOptions): Promise<Page>;
};

export async function launch(): Promise<JourneyBrowser> {
  const browser = await chromium.launch({ channel: 'chromium', args: ['--no-sandbox', '--disable-partial-raster'] });
  return {
    version: () => browser.version(),
    close: () => browser.close(),
    async newContext(options) {
      const context = await browser.newContext(options);
      await context.addInitScript(SEEDED_RANDOM);
      return context;
    },
    async newPage(options) {
      const page = await browser.newPage(options);
      await page.addInitScript(SEEDED_RANDOM);
      return page;
    },
  };
}

export function pageFunction<Result = any>(source: string): (argument?: any) => Result {
  const called = () => undefined;
  called.toString = () => source;
  return called as (argument?: any) => Result;
}
