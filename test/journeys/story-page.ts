import assert from 'node:assert/strict';

import type { Page } from 'playwright';

export type StoryScene = { steps: number; sentence: string };

export const STORY: StoryScene[] = [
  { steps: 167, sentence: 'Usando a inteligência\nartificial como desculpa,' },
  { steps: 167, sentence: 'todos os recursos do planeta\nTerra foram consumidos' },
  { steps: 150, sentence: 'para alimentar a ganância\ne o lucro excessivo.' },
  { steps: 250, sentence: 'E não parou na Terra:\nos planetas próximos\ntambém foram explorados,' },
  { steps: 183, sentence: 'o que acabou causando\num desequilíbrio na galáxia.' },
  { steps: 150, sentence: 'Estamos em completo caos.' },
];

const LABELS = '[id^="story-caption-"] > .kof-label';

export const wholeSentence = (page: Page): Promise<string> => page.locator(LABELS).evaluateAll((labels) => labels.map((label) => label.textContent).join(''));

export const typedSentence = (page: Page): Promise<string> => page.locator(LABELS).evaluateAll((labels) =>
  labels.filter((label) => getComputedStyle(label).visibility === 'visible').map((label) => label.textContent).join(''));

export async function sceneIs(page: Page, scene: number): Promise<void> {
  assert.equal(await wholeSentence(page), STORY[scene - 1]!.sentence);
}
