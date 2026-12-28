import { readFileSync } from 'node:fs';
import path from 'node:path';

export function shapeRows(name: string): string[] {
  return readFileSync(path.join(import.meta.dirname, 'shapes', `${name}.txt`), 'utf8').trimEnd().split('\n');
}
