declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
    GAME_ORIGIN: string;
    RULES_VERSION: string;
    SESSION_SECRET: string;
    VERIFIER_TOKEN: string;
    SEND_COUNTER: DurableObjectNamespace<import('./src/send-counter.ts').SendCounter>;
  }

  interface GlobalProps {
    mainModule: typeof import('./src/index.ts');
    durableNamespaces: 'SendCounter';
  }
}
