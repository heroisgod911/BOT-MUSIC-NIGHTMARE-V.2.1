import { Client, GatewayIntentBits, Options } from 'discord.js';
import { Kazagumo } from 'kazagumo';
import { Connectors } from 'shoukaku';
import { config } from './config.js';
import { registerDiscordEvents } from './events/discordEvents.js';
import { registerKazagumoEvents } from './events/kazagumoEvents.js';
import { flushDatabase, initDatabase } from './utils/database.js';
import { destroyPlayerSafely } from './utils/helpers.js';

// Global error guards to prevent process crash on transient network/Lavalink errors
process.on('unhandledRejection', (reason) => {
  console.error('[Process] Unhandled Rejection:', reason);
});

process.on('uncaughtException', (err) => {
  console.error('[Process] Uncaught Exception:', err);
});

function createBotInstance(token, index) {
  const instanceLabel = config.tokens.length > 1 ? `Bot-${index + 1}` : 'HERTOD';

  // Strict memory-saving cache & sweeper configuration for 512 MB RAM hosting
  const client = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildVoiceStates,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent,
    ],
    makeCache: Options.cacheWithLimits({
      ...Options.DefaultMakeCacheSettings,
      MessageManager: 10,
      GuildMemberManager: {
        maxSize: 50,
        keepOverLimit: (member) =>
          member.id === member.client.user?.id || member.voice?.channelId != null,
      },
      UserManager: {
        maxSize: 50,
        keepOverLimit: (user) => user.id === user.client.user?.id,
      },
      PresenceManager: 0,
      ReactionManager: 0,
      GuildEmojiManager: 0,
      GuildStickerManager: 0,
      ThreadManager: 0,
      StageInstanceManager: 0,
    }),
    sweepers: {
      ...Options.DefaultSweeperSettings,
      messages: {
        interval: 300,
        lifetime: 600,
      },
      users: {
        interval: 600,
        filter: () => (user) => user.id !== client.user?.id,
      },
    },
  });

  const kazagumo = new Kazagumo(
    {
      defaultSearchEngine: 'youtube',
      send: (guildId, payload) => {
        const guild = client.guilds.cache.get(guildId);
        if (guild) guild.shard.send(payload);
      },
    },
    new Connectors.DiscordJS(client),
    config.nodes,
    {
      resume: true,
      resumeTimeout: 30,
      reconnectTries: 5,
      reconnectInterval: 5000,
      restTimeout: 15000,
      moveOnDisconnect: true,
    }
  );

  client.kazagumo = kazagumo;

  registerKazagumoEvents(client, kazagumo, instanceLabel);
  registerDiscordEvents(client, instanceLabel);

  const loginPromise = client.login(token).catch((err) => {
    console.error(`[${instanceLabel}] Failed to login:`, err.message);
    return null;
  });

  return { client, loginPromise };
}

async function bootstrap() {
  if (config.tokens.length === 0) {
    console.error(
      '[Startup] DISCORD_TOKEN belum diisi! Salin .env.example menjadi .env dan masukkan token bot Anda.'
    );
    process.exit(1);
  }

  await initDatabase();

  const instances = config.tokens.map((token, idx) => createBotInstance(token, idx));
  const clients = instances.map((i) => i.client);

  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[Process] Received ${signal}, shutting down cleanly...`);

    const timeout = new Promise((resolve) => {
      const timer = setTimeout(resolve, 4000);
      timer.unref?.();
    });

    await flushDatabase().catch(() => {});

    await Promise.race([
      Promise.allSettled(
        clients.flatMap((client) =>
          [...client.kazagumo.players.values()].map((player) =>
            destroyPlayerSafely(client.kazagumo, player)
          )
        )
      ),
      timeout,
    ]);

    for (const client of clients) {
      client.destroy();
    }

    process.exit(0);
  };

  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));

  const results = await Promise.all(instances.map((i) => i.loginPromise));
  if (results.every((res) => res === null)) {
    console.error('[Startup] Semua token gagal login. Menghentikan proses.');
    await flushDatabase().catch(() => {});
    process.exit(1);
  }
}

bootstrap();
