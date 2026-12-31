import path from 'node:path';

export const repositoryRoot = path.resolve(import.meta.dirname, '..');

const OPTIONS = new Set(['--root', '--since', '--merge-head', '--agent']);

const USAGE_ERROR = 2;

function usageError(message) {
  process.stderr.write(`${message}\n`);
  process.exit(USAGE_ERROR);
}

export function sensorArguments(argv = process.argv.slice(2)) {
  const options = {};
  const paths = [];
  for (let at = 0; at < argv.length; at += 1) {
    if (OPTIONS.has(argv[at])) {
      const value = argv[at + 1];
      if (value === undefined || value.startsWith('--')) usageError(`${argv[at]} needs a value`);
      options[argv[at].slice(2)] = value;
      at += 1;
    } else {
      paths.push(argv[at]);
    }
  }
  return { root: options.root ? path.resolve(options.root) : repositoryRoot, since: options.since, mergeHead: options['merge-head'], agent: options.agent, paths };
}
