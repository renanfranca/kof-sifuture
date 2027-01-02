import { writeFileSync } from 'node:fs';
import path from 'node:path';

import { spriteFile } from './pixels.ts';
import { artSheet } from './sheet.ts';
import { lettersSource } from './story-letters.ts';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const ASSETS = path.join(ROOT, 'assets');

for (const [name, picture] of Object.entries(artSheet())) writeFileSync(path.join(ASSETS, name), spriteFile(picture));
writeFileSync(path.join(ROOT, 'src/main/kof/sifuture/StoryLetters.kf'), lettersSource());
