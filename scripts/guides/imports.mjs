export const imports = {
  'wildcard-import': [
    'Import each file by name: `import sifuture.game.Ship` for what `Ship.kf` declares. Kof brings the whole folder for `.*`, and in `kof test` that includes the tests and hooks of the files there.',
    'Name what this file uses, including files of its own package. Kof 1.0.0-RC-1 finds those even without an import, so the type check does not report a missing one.',
    'A long list is a finding too: the wildcard was hiding how much this file depends on.',
    'Not this: keeping the wildcard beside the named imports. It still brings everything.',
  ],
};
