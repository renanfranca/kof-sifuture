export const MAX_STEPS = 30000;
const SHIP_RIGHT_BOUND = 138;
const HEADER_HEIGHT = 30;
const SHIP_BOTTOM_BOUND = 204;
const STEP_MS = 30;
const REAL_TIME_MARGIN = 0.85;
const BASE_SCORE_MARGIN = 3000;
const SCORE_PER_STEP = 2;

export interface Replay {
  steps: number;
  events: number[];
}

function inRange(value: unknown, min: number, max: number): boolean {
  return typeof value === 'number' && value >= min && value <= max;
}

function wholeInRange(value: unknown, min: number, max: number): boolean {
  return Number.isInteger(value) && Number(value) >= min && Number(value) <= max;
}

function validEvents(events: unknown[], maxSteps: number): boolean {
  let step = 0;
  let index = 0;
  while (index < events.length) {
    const delta = events[index++];
    if (!Number.isInteger(delta) || Number(delta) < 0 || step + Number(delta) > maxSteps) return false;
    step += Number(delta);

    const kind = events[index++];
    if (!wholeInRange(kind, 1, 8)) return false;

    if (kind === 1) {
      if (!inRange(events[index++], 0, SHIP_RIGHT_BOUND) || !inRange(events[index++], HEADER_HEIGHT, SHIP_BOTTOM_BOUND)) return false;
    } else if (kind === 2) {
      if (!wholeInRange(events[index++], 0, 3) || !wholeInRange(events[index++], 0, 1)) return false;
    }
  }
  return true;
}

export function acceptedReplay(value: unknown): Replay | undefined {
  if (!value) return undefined;
  const { steps, events } = value as { steps?: unknown; events?: unknown };
  if (!wholeInRange(steps, 1, MAX_STEPS) || !Array.isArray(events)) return undefined;
  if (!validEvents(events, Number(steps))) return undefined;
  return { steps: Number(steps), events: events as number[] };
}

export function plausibleTiming(steps: number, elapsedMs: number): boolean {
  return elapsedMs >= steps * STEP_MS * REAL_TIME_MARGIN;
}

export function plausibleScore(score: number, steps: number): boolean {
  return score <= BASE_SCORE_MARGIN + steps * SCORE_PER_STEP;
}
