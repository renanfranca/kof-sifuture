declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
    GAME_ORIGIN: string;
  }

  interface GlobalProps {
    mainModule: typeof import('./src/index.ts');
  }
}
