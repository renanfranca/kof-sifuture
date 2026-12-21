import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { build, PreparationError } from '../../scripts/kof-project.ts';
import { buildServer } from '../../scripts/serve-build.ts';

export type ServedBuildOptions = { kof?: string; root?: string; fixture?: string; modelOnly?: boolean; assets?: string[]; ranking?: boolean };

export async function servedBuild<T>(options: ServedBuildOptions, use: (url: string) => Promise<T>): Promise<T> {
  const temporary = mkdtempSync(path.join(tmpdir(), 'sifuture-browser-'));
  try {
    const web = path.join(temporary, 'web');
    const code = build({ output: web, ...options });
    if (code !== 0) throw new PreparationError(`Kof build failed with exit status ${code}`);
    const server = buildServer(web);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      return await use(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
    } finally {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}
