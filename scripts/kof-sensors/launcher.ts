import { accessSync, constants, existsSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';

export class Refusal extends Error {}

export async function launch(main: () => number | Promise<number>): Promise<void> {
  try {
    process.exitCode = await main();
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}

function isExecutableFile(file: string): boolean {
  try {
    accessSync(file, constants.X_OK);
    return statSync(file).isFile();
  } catch {
    return false;
  }
}

export function which(command: string): string | undefined {
  if (command.includes(path.sep)) return isExecutableFile(command) ? command : undefined;
  return (process.env.PATH ?? '')
    .split(path.delimiter)
    .filter(Boolean)
    .map((directory) => path.join(directory, command))
    .find(isExecutableFile);
}

export const resolved = (file: string): string => (existsSync(file) ? realpathSync(file) : path.resolve(file));

export type KofInstallation = { kof: string; jar: string };

export function kofInstallation(): KofInstallation {
  const kof = which(process.env.KOF ?? 'kof');
  if (kof === undefined) throw new Refusal('Kof executable unavailable; select KOF or PATH');
  const jar = resolved(process.env.KOF_JAR ?? path.join(path.dirname(path.dirname(realpathSync(kof))), 'lib', 'kof.jar'));
  if (!statSync(jar, { throwIfNoEntry: false })?.isFile()) throw new Refusal(`Official Kof jar unavailable: ${jar}`);
  return { kof, jar };
}
