import { spawnSync } from 'node:child_process';
import path from 'node:path';

import { kofInstallation, launch } from './launcher.ts';

await launch(() => {
  const { kof, jar } = kofInstallation();
  const pom = path.join(import.meta.dirname, 'pom.xml');
  const result = spawnSync('mvn', ['-f', pom, `-Dkof.jar=${jar}`, 'test', ...process.argv.slice(2)], { stdio: 'inherit', env: { ...process.env, KOF: kof } });
  if (result.error) throw result.error;
  return result.status ?? 1;
});
