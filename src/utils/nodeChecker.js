export function getNodesSummary(kazagumo) {
  const nodes = kazagumo?.shoukaku?.nodes;
  if (!nodes || nodes.size === 0) return [];

  const list = [];
  for (const [name, node] of nodes) {
    const stateMap = {
      0: 'CONNECTING',
      1: 'CONNECTED',
      2: 'DISCONNECTING',
      3: 'DISCONNECTED',
    };
    list.push({
      name,
      state: stateMap[node.state] || String(node.state),
      players: node.stats?.players ?? 0,
      playingPlayers: node.stats?.playingPlayers ?? 0,
      cpuLoad:
        typeof node.stats?.cpu?.lavalinkLoad === 'number'
          ? `${(node.stats.cpu.lavalinkLoad * 100).toFixed(1)}%`
          : 'N/A',
    });
  }
  return list;
}

export function getMemorySummary() {
  const mem = process.memoryUsage();
  const toMb = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return {
    rss: toMb(mem.rss),
    heapUsed: toMb(mem.heapUsed),
    heapTotal: toMb(mem.heapTotal),
  };
}
