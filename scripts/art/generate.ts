import { writeFileSync } from 'node:fs';
import path from 'node:path';

import { spriteFile } from './pixels.ts';
import { artSheet } from './sheet.ts';

const ASSETS = path.resolve(import.meta.dirname, '..', '..', 'assets');

for (const [name, picture] of Object.entries(artSheet())) writeFileSync(path.join(ASSETS, name), spriteFile(picture));
