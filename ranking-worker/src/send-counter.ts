import { DurableObject } from 'cloudflare:workers';

const LIMIT = 10;
const MINUTE = 60_000;

export class SendCounter extends DurableObject {
  #recent = 0;

  accept(): boolean {
    if (this.#recent === LIMIT) return false;

    this.#recent++;
    setTimeout(() => this.#recent--, MINUTE);
    return true;
  }
}
