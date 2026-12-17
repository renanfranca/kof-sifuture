import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { crc32, deflateRawSync } from 'node:zlib';

const LOCAL_HEADER = 0x04034b50;
const CENTRAL_HEADER = 0x02014b50;
const END_OF_CENTRAL_DIRECTORY = 0x06054b50;
const VERSION = 20;
const DEFLATED = 8;
const JANUARY_1980 = (1 << 5) | 1;

type Entry = { name: Buffer; crc: number; size: number; data: Buffer; offset: number };

function header(signature: number, entry: Entry, central: boolean): Buffer {
  const fields = central ? 46 : 30;
  const buffer = Buffer.alloc(fields);
  let at = buffer.writeUInt32LE(signature, 0);
  if (central) at = buffer.writeUInt16LE(VERSION, at);
  at = buffer.writeUInt16LE(VERSION, at);
  at = buffer.writeUInt16LE(0, at);
  at = buffer.writeUInt16LE(DEFLATED, at);
  at = buffer.writeUInt16LE(0, at);
  at = buffer.writeUInt16LE(JANUARY_1980, at);
  at = buffer.writeUInt32LE(entry.crc, at);
  at = buffer.writeUInt32LE(entry.data.length, at);
  at = buffer.writeUInt32LE(entry.size, at);
  at = buffer.writeUInt16LE(entry.name.length, at);
  at = buffer.writeUInt16LE(0, at);
  if (central) {
    at = buffer.writeUInt16LE(0, at);
    at = buffer.writeUInt16LE(0, at);
    at = buffer.writeUInt16LE(0, at);
    at = buffer.writeUInt32LE(0, at);
    buffer.writeUInt32LE(entry.offset, at);
  }
  return Buffer.concat([buffer, entry.name]);
}

export function writeArchive(destination: string, directory: string, names: string[]): void {
  const entries: Entry[] = [];
  const parts: Buffer[] = [];
  let offset = 0;
  for (const name of names) {
    const bytes = readFileSync(path.join(directory, name));
    const entry = { name: Buffer.from(name), crc: crc32(bytes), size: bytes.length, data: deflateRawSync(bytes), offset };
    const local = header(LOCAL_HEADER, entry, false);
    parts.push(local, entry.data);
    offset += local.length + entry.data.length;
    entries.push(entry);
  }
  const central = Buffer.concat(entries.map((entry) => header(CENTRAL_HEADER, entry, true)));
  const end = Buffer.alloc(22);
  end.writeUInt32LE(END_OF_CENTRAL_DIRECTORY, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(offset, 16);
  writeFileSync(destination, Buffer.concat([...parts, central, end]));
}
