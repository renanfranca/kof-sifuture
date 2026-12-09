import { existsSync } from 'node:fs';
import path from 'node:path';

const REVIEWED = /^(src|test|tests|scripts)\//;
const PROSE = /\.md$/;

function present(root, files) {
  return [...new Set(files)].filter((file) => existsSync(path.join(root, file)));
}

export function reviewScope(root, files) {
  const here = present(root, files);
  return { source: here.filter((file) => REVIEWED.test(file)), prose: here.filter((file) => PROSE.test(file)) };
}
