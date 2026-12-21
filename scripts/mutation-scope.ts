export const mutationExclusions = new Map([
  ['src/main/kof/sifuture/RankingView.kf', 'KofMut does not traverse SpawnStmt; this file has no supported mutation operators and its behavior is covered by browser-ranking'],
]);

export function mutationScope(changedFiles: string[]): string[] {
  return changedFiles.filter((file) => file.startsWith('src/main/kof/') && !mutationExclusions.has(file));
}
