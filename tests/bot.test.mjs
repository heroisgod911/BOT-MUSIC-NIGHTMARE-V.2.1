import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { EventEmitter } from 'node:events';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Collection } from 'discord.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

test.after(async () => {
  await fs.rm(path.join(repoRoot, 'data'), { recursive: true, force: true });
  await fs.rm(path.resolve('data'), { recursive: true, force: true });
});

test('database flushDatabase writes pending local settings immediately and ignores clean state', async () => {
  const { updateGuildSettings, flushDatabase, getGuildSettings } = await import(
    '../src/utils/database.js'
  );
  assert.equal(typeof flushDatabase, 'function');

  await flushDatabase();
  const emptyUpdate = await updateGuildSettings('', { autoplay: true });
  assert.equal(emptyUpdate.autoplay, false);

  // Concurrent updates followed by flushDatabase must persist the latest state
  await Promise.all([
    updateGuildSettings('flush-test-guild', { autoplay: true }),
    updateGuildSettings('flush-test-guild', { twentyFourSeven: true }),
  ]);
  await flushDatabase();

  const savedRaw = await fs.readFile(path.resolve('data/settings.json'), 'utf8');
  const saved = JSON.parse(savedRaw);
  assert.equal(saved['flush-test-guild']?.autoplay, true);
  assert.equal(saved['flush-test-guild']?.twentyFourSeven, true);
  assert.equal((await getGuildSettings('flush-test-guild')).twentyFourSeven, true);
});

test('commands registry produces valid unique slash commands and resolves aliases', async () => {
  const { buildSlashCommandsJSON, commandMap, resolveCommand } = await import(
    '../src/commands/index.js'
  );

  const slashCommands = buildSlashCommandsJSON();
  assert.equal(slashCommands.length, commandMap.size);

  const seenNames = new Set();
  for (const cmd of slashCommands) {
    assert.match(cmd.name, /^[a-z0-9_-]{1,32}$/);
    assert.ok(cmd.description.length > 0 && cmd.description.length <= 100);
    assert.equal(seenNames.has(cmd.name), false, `Duplicate slash command: ${cmd.name}`);
    seenNames.add(cmd.name);
  }

  assert.equal(resolveCommand('p')?.name, 'play');
  assert.equal(resolveCommand('dc')?.name, 'leave');
  assert.equal(resolveCommand('fx')?.name, 'filter');
});

test('nodeChecker maps Shoukaku v4 node states and 0% CPU load accurately', async () => {
  const { getNodesSummary } = await import('../src/utils/nodeChecker.js');
  const fakeKazagumo = {
    shoukaku: {
      nodes: new Map([
        ['N0', { state: 0, stats: { players: 0, playingPlayers: 0, cpu: { lavalinkLoad: 0 } } }],
        ['N1', { state: 1, stats: { players: 2, playingPlayers: 1, cpu: { lavalinkLoad: 0.123 } } }],
        ['N2', { state: 2, stats: null }],
        ['N3', { state: 3, stats: null }],
      ]),
    },
  };

  const summary = getNodesSummary(fakeKazagumo);
  assert.equal(summary[0].state, 'CONNECTING');
  assert.equal(summary[0].cpuLoad, '0.0%');
  assert.equal(summary[1].state, 'CONNECTED');
  assert.equal(summary[1].cpuLoad, '12.3%');
  assert.equal(summary[2].state, 'DISCONNECTING');
  assert.equal(summary[3].state, 'DISCONNECTED');
});

test('helpers handle time parsing, queue truncation, human counting, and safe destroy', async () => {
  const { parseTime, buildQueuePayload, countHumanListeners, destroyPlayerSafely } = await import(
    '../src/utils/helpers.js'
  );

  assert.equal(parseTime('1:30abc'), null);
  assert.equal(parseTime('1:30'), 90_000);
  assert.equal(parseTime('90'), 90_000);
  assert.equal(parseTime('1:02:03'), 3723_000);

  const longTitle = 'A'.repeat(450);
  const tracks = Array.from({ length: 10 }, (_, i) => ({
    title: `${i}-${longTitle}`,
    uri: 'https://example.com/very-long-url/' + 'x'.repeat(100),
    length: 120_000,
    isStream: false,
  }));
  const fakePlayer = {
    queue: Object.assign([...tracks], {
      current: tracks[0],
    }),
  };
  const payload = buildQueuePayload(fakePlayer, 1);
  const desc = payload.embeds[0].toJSON().description;
  assert.ok(desc.length <= 4096, `Expected <= 4096 chars, got ${desc.length}`);

  const vc = {
    id: 'vc1',
    client: { users: { cache: new Map([['bot1', { bot: true }]]) } },
    guild: {
      voiceStates: {
        cache: new Map([
          ['bot1', { id: 'bot1', channelId: 'vc1', member: null }],
          ['human1', { id: 'human1', channelId: 'vc1', member: null }],
          ['human2', { id: 'human2', channelId: 'vc1', member: { user: { bot: false } } }],
          ['otherVc', { id: 'otherVc', channelId: 'vc2', member: null }],
        ]),
      },
    },
  };
  assert.equal(countHumanListeners(vc, 'bot1'), 2);

  const players = new Map();
  let shoukakuDestroyed = 0;
  let leftVc = 0;
  const brokenPlayer = {
    guildId: 'g-err',
    state: 3,
    data: new Map(),
    shoukaku: {
      async destroy() {
        shoukakuDestroyed += 1;
      },
    },
    async destroy() {
      throw new Error('Player is already disconnected');
    },
  };
  players.set('g-err', brokenPlayer);
  await destroyPlayerSafely(
    {
      players,
      shoukaku: {
        async leaveVoiceChannel() {
          leftVc += 1;
        },
      },
    },
    brokenPlayer
  );
  assert.equal(players.has('g-err'), false);
  assert.equal(shoukakuDestroyed, 1);
  assert.equal(leftVc, 1);
});

test('filters reset calls clearFilters() and presets clear prior filters', async () => {
  const { filterCommands } = await import('../src/commands/filters.js');
  const filterCmd = filterCommands.find((c) => c.name === 'filter');

  let clearCalled = 0;
  let lastSetFilters = null;
  const fakePlayer = {
    shoukaku: {
      async clearFilters() {
        clearCalled += 1;
      },
      async setFilters(payload) {
        lastSetFilters = payload;
      },
    },
  };

  const makeCtx = (preset) => ({
    isSlash: true,
    guildId: 'g1',
    source: { options: { getString: () => preset } },
    kazagumo: { players: new Map([['g1', fakePlayer]]) },
    reply: async (p) => p,
  });

  await filterCmd.execute(makeCtx('reset'), []);
  assert.equal(clearCalled, 1);

  await filterCmd.execute(makeCtx('bassboost'), []);
  assert.ok(lastSetFilters);
  assert.equal(lastSetFilters.timescale, null);
  assert.ok(Array.isArray(lastSetFilters.equalizer));
});

test('music skip resets paused state via pause(false) and skips even when loop=track', async () => {
  const { musicCommands } = await import('../src/commands/music.js');
  const skipCmd = musicCommands.find((c) => c.name === 'skip');

  const track1 = { title: 'Track 1' };
  const track2 = { title: 'Track 2' };
  let playedWith = null;
  let stopped = 0;
  let pauseCalls = [];
  const queue = Object.assign([track2], { current: track1 });

  const player = {
    paused: true,
    loop: 'track',
    queue,
    pause(val) {
      pauseCalls.push(val);
      this.paused = val;
      return this;
    },
    skip() {
      stopped += 1;
    },
    setLoop(mode) {
      this.loop = mode;
    },
    async play(track, opts) {
      playedWith = { track, opts };
    },
  };

  await skipCmd.execute({
    isSlash: false,
    guildId: 'g1',
    kazagumo: { players: new Map([['g1', player]]) },
    reply: async (p) => p,
  });

  assert.equal(player.paused, false);
  assert.deepEqual(pauseCalls, [false]);
  assert.equal(playedWith?.track, track2);
  assert.equal(playedWith?.opts?.replaceCurrent, true);
  assert.equal(stopped, 0);
});

test('music previous uses getPrevious(true), unpauses via pause(false), and calls player.play(prevTrack)', async () => {
  const { musicCommands } = await import('../src/commands/music.js');
  const prevCmd = musicCommands.find((c) => c.name === 'previous');

  const prev = { title: 'Prev Song' };
  const curr = { title: 'Curr Song' };
  let playedTrack = null;
  let pauseCalls = [];
  const previousList = [prev];
  const player = {
    paused: true,
    data: new Map([['previousTrack', prev]]),
    queue: Object.assign([], { current: curr, previous: previousList }),
    pause(val) {
      pauseCalls.push(val);
      this.paused = val;
      return this;
    },
    getPrevious(remove) {
      return remove ? previousList.shift() : previousList[0];
    },
    async play(t) {
      playedTrack = t;
    },
  };

  await prevCmd.execute({
    isSlash: false,
    guildId: 'g1',
    kazagumo: { players: new Map([['g1', player]]) },
    reply: async (p) => p,
  });

  assert.equal(playedTrack, prev);
  assert.equal(previousList.length, 0);
  assert.equal(player.paused, false);
  assert.deepEqual(pauseCalls, [false]);
});

test('music seek rejects non-seekable tracks and remove uses queue.remove()', async () => {
  const { musicCommands } = await import('../src/commands/music.js');
  const seekCmd = musicCommands.find((c) => c.name === 'seek');
  const removeCmd = musicCommands.find((c) => c.name === 'remove');

  let seekCalled = false;
  const player = {
    queue: { current: { title: 'Liveish', isStream: false, isSeekable: false, length: 100_000 } },
    async seek() {
      seekCalled = true;
    },
  };

  const res = await seekCmd.execute(
    {
      isSlash: false,
      guildId: 'g1',
      kazagumo: { players: new Map([['g1', player]]) },
      reply: async (p) => p,
    },
    ['10']
  );

  assert.equal(seekCalled, false);
  assert.match(res.embeds[0].toJSON().title, /Tidak Didukung/i);

  let removedIndex = -1;
  const q = Object.assign([{ title: 'A' }, { title: 'B' }], {
    remove(idx) {
      removedIndex = idx;
      return this.splice(idx, 1);
    },
  });
  await removeCmd.execute(
    {
      isSlash: false,
      guildId: 'g1',
      kazagumo: { players: new Map([['g1', { queue: q }]]) },
      reply: async (p) => p,
    },
    ['2']
  );
  assert.equal(removedIndex, 1);
  assert.equal(q.length, 1);
});

test('music play cleans up newly created player when search fails', async () => {
  const { musicCommands } = await import('../src/commands/music.js');
  const playCmd = musicCommands.find((c) => c.name === 'play');

  const players = new Map();
  let destroyed = 0;
  const ctx = {
    isSlash: false,
    guildId: 'g-play',
    user: { id: 'u1' },
    channel: { id: 'c1' },
    voiceChannel: { id: 'vc1', joinable: true },
    defer: async () => {},
    reply: async (p) => p,
    kazagumo: {
      players,
      async createPlayer() {
        const p = {
          guildId: 'g-play',
          voiceId: 'vc1',
          state: 1,
          data: new Map(),
          async destroy() {
            destroyed += 1;
            players.delete('g-play');
          },
        };
        players.set('g-play', p);
        return p;
      },
      async search() {
        throw new Error('No nodes are online');
      },
    },
  };

  await assert.rejects(() => playCmd.execute(ctx, ['test', 'song']), /No nodes are online/);
  assert.equal(destroyed, 1);
  assert.equal(players.has('g-play'), false);
});

test('settings djrole prefix does not wipe djRoleId on empty or invalid role input', async () => {
  const { settingsCommands } = await import('../src/commands/settings.js');
  const { updateGuildSettings, getGuildSettings } = await import('../src/utils/database.js');
  const djCmd = settingsCommands.find((c) => c.name === 'djrole');

  await updateGuildSettings('test-guild-dj', { djRoleId: '123456' });

  const makeCtx = () => ({
    isSlash: false,
    guildId: 'test-guild-dj',
    member: { permissions: { has: () => true } },
    guild: { roles: { cache: new Collection() } },
    source: { mentions: { roles: { first: () => null } } },
    reply: async (p) => p,
  });

  await djCmd.execute(makeCtx(), []);
  assert.equal((await getGuildSettings('test-guild-dj')).djRoleId, '123456');

  await djCmd.execute(makeCtx(), ['nonexistent-role']);
  assert.equal((await getGuildSettings('test-guild-dj')).djRoleId, '123456');

  await djCmd.execute(makeCtx(), ['off']);
  assert.equal((await getGuildSettings('test-guild-dj')).djRoleId, null);
});

test('discordEvents VoiceStateUpdate cleans up ghost player when bot is kicked and updates voiceId on move', async () => {
  const { registerDiscordEvents } = await import('../src/events/discordEvents.js');
  const client = new EventEmitter();
  client.user = { id: 'bot-id' };
  const players = new Map();
  client.kazagumo = { players };

  registerDiscordEvents(client, 'TEST');

  let destroyed = 0;
  const player = {
    guildId: 'g1',
    voiceId: 'vc1',
    state: 1,
    data: new Map(),
    async destroy() {
      destroyed += 1;
      players.delete('g1');
    },
  };
  players.set('g1', player);

  client.emit(
    'voiceStateUpdate',
    { id: 'bot-id', channelId: 'vc1', guild: { id: 'g1', channels: { cache: new Map() } } },
    { id: 'bot-id', channelId: 'vc2' }
  );
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(player.voiceId, 'vc2');
  assert.equal(destroyed, 0);

  client.emit(
    'voiceStateUpdate',
    { id: 'bot-id', channelId: 'vc2', guild: { id: 'g1', channels: { cache: new Map() } } },
    { id: 'bot-id', channelId: null }
  );
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(destroyed, 1);
  assert.equal(players.has('g1'), false);
});
