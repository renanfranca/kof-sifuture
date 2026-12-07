import path from 'node:path';

export const repositoryRoot = path.resolve(import.meta.dirname, '..');

const OPTIONS = new Set(['--root', '--since']);

export function sensorArguments(argv = process.argv.slice(2)) {
  const options = {};
  const paths = [];
  for (let at = 0; at < argv.length; at += 1) {
    if (OPTIONS.has(argv[at])) {
      options[argv[at].slice(2)] = argv[at + 1];
      at += 1;
    } else {
      paths.push(argv[at]);
    }
  }
  return { root: options.root ? path.resolve(options.root) : repositoryRoot, since: options.since, paths };
}
