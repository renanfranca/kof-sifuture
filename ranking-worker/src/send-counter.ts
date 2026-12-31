import { DurableObject } from 'cloudflare:workers';

const LIMITS = { entry: 10, seeds: 30 } as const;
const MINUTE = 60_000;

export type LimitKind = keyof typeof LIMITS;

export class SendCounter extends DurableObject {
  #recent = { entry: 0, seeds: 0 };

  accept(kind: LimitKind): boolean {
    if (this.#recent[kind] === LIMITS[kind]) return false;

    this.#recent[kind]++;
    setTimeout(() => this.#recent[kind]--, MINUTE);
    return true;
  }
}
