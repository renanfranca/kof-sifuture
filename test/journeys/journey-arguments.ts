import path from 'node:path';
import { parseArgs } from 'node:util';

export type Accepted = { url?: boolean; kof?: boolean };

export type JourneyArguments = { url?: string; kof?: string };

class UsageError extends Error {}

function parsed(argv: string[], accepted: Accepted): JourneyArguments & { help: boolean } {
  const { values, positionals, tokens } = parseArgs({
    args: argv,
    strict: false,
    allowPositionals: true,
    tokens: true,
    options: { help: { type: 'boolean', short: 'h' }, kof: { type: 'string' } },
  });
  const unknown = tokens.flatMap((token) => (token.kind === 'option' && (token.name === 'kof' ? !accepted.kof : token.name !== 'help') ? [token.rawName] : []));
  const extra = positionals.slice(accepted.url ? 1 : 0);
  if (unknown.length > 0 || extra.length > 0) throw new UsageError(`unrecognized arguments: ${[...unknown, ...extra].join(' ')}`);
  if (values.kof !== undefined && typeof values.kof !== 'string') throw new UsageError('argument --kof: expected one argument');
  return { help: values.help === true, url: positionals[0], kof: values.kof };
}

export function journeyArguments(script: string, accepted: Accepted, argv = process.argv.slice(2)): JourneyArguments {
  const name = path.basename(script);
  const usage = `usage: ${name} [-h]${accepted.kof ? ' [--kof KOF]' : ''}${accepted.url ? ' [url]' : ''}\n`;
  let commandLine;
  try {
    commandLine = parsed(argv, accepted);
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    process.stderr.write(`${usage}${name}: error: ${error.message}\n`);
    process.exit(2);
  }
  if (commandLine.help) {
    process.stdout.write(usage);
    process.exit(0);
  }
  return { url: commandLine.url, kof: commandLine.kof };
}
