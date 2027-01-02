import { readFileSync } from 'node:fs';
import path from 'node:path';

export const PACK_NAME = 'pictures.pack';

const SHOWN_FIRST = /^(kof-|star-\d|logo|swoosh|selector-flame|\dlives|stealth-icon)/;
const STORY_BEGINNING = /^story-(earth-born|earth-\d|eye|iris|orbit|signal)/;
const HANGAR = /^(hangar|take-off|Middle|stealth|flame-)/;
const MATCH = /^(?!story-)/;
const TURNS = [SHOWN_FIRST, STORY_BEGINNING, HANGAR, MATCH];

const turn = (name: string): number => {
  const shown = TURNS.findIndex((pictures) => pictures.test(name));
  return shown < 0 ? TURNS.length : shown;
};

export function picturePack(files: string[]): Buffer {
  const pictures = files.filter((file) => file.endsWith('.png')).map((file) => ({ name: path.basename(file), bytes: readFileSync(file) }))
    .sort((one, other) => turn(one.name) - turn(other.name));
  const index = Buffer.from(JSON.stringify({
    first: pictures.filter(({ name }) => turn(name) === 0).length,
    pictures: pictures.map(({ name, bytes }) => [name, bytes.length]),
  }));
  const size = Buffer.alloc(4);
  size.writeUInt32BE(index.length);
  return Buffer.concat([size, index, ...pictures.map(({ bytes }) => bytes)]);
}
