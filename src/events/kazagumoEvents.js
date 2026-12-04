import { getGuildSettings } from '../utils/database.js';
import { buildEmbed, buildNowPlayingPayload, destroyPlayerSafely } from '../utils/helpers.js';

async function cleanupNowPlayingMessage(client, player) {
  const prevMsg = player.data.get('npMessage');
  if (!prevMsg) return;
  player.data.delete('npMessage');
  try {
    await prevMsg.edit({ components: [] });
  } catch {
    // Message may already be deleted or inaccessible
  }
}

export function registerKazagumoEvents(client, kazagumo, instanceLabel) {
  kazagumo.shoukaku.on('ready', (name) => {
    console.log(`[${instanceLabel}][Lavalink] Node "${name}" connected.`);
  });

  kazagumo.shoukaku.on('error', (name, error) => {
    console.error(`[${instanceLabel}][Lavalink] Node "${name}" error:`, error?.message || error);
  });

  kazagumo.shoukaku.on('close', (name, code, reason) => {
    console.warn(`[${instanceLabel}][Lavalink] Node "${name}" closed (${code}): ${reason || 'no reason'}`);
  });

  kazagumo.shoukaku.on('disconnect', (name, count) => {
    console.warn(`[${instanceLabel}][Lavalink] Node "${name}" disconnected (${count} players affected).`);
  });

  kazagumo.on('playerStart', async (player, track) => {
    player.paused = false;
    const idleTimer = player.data.get('idleTimer');
    if (idleTimer) {
      clearTimeout(idleTimer);
      player.data.delete('idleTimer');
    }

    await cleanupNowPlayingMessage(client, player);

    const channel = client.channels.cache.get(player.textId);
    if (!channel) return;

    try {
      const msg = await channel.send(buildNowPlayingPayload(player, track));
      player.data.set('npMessage', msg);
    } catch (err) {
      console.warn(`[${instanceLabel}] Failed to send NP message:`, err.message);
    }
  });

  kazagumo.on('playerEnd', (player) => {
    if (player.queue.current) {
      player.data.set('previousTrack', player.queue.current);
    }
  });

  kazagumo.on('playerEmpty', async (player) => {
    player.paused = false;
    await cleanupNowPlayingMessage(client, player);
    if (player.data.get('stoppedByUser')) return;

    let settings;
    try {
      settings = await getGuildSettings(player.guildId);
    } catch {
      settings = { autoplay: false, twentyFourSeven: false };
    }
    if (!kazagumo.players.get(player.guildId)) return;

    // Autoplay: search related track based on last played track
    if (settings.autoplay) {
      const lastTrack = player.data.get('previousTrack') || player.queue.previous?.[0];
      if (lastTrack) {
        try {
          const query = `${lastTrack.author || ''} ${lastTrack.title}`.trim();
          const res = await kazagumo.search(query, { requester: lastTrack.requester });
          if (!kazagumo.players.get(player.guildId)) return;
          const recentIds = new Set(
            (player.queue.previous || []).slice(0, 5).map((t) => t.identifier)
          );
          const nextTrack =
            res?.tracks?.find((t) => t.identifier !== lastTrack.identifier && !recentIds.has(t.identifier)) ||
            res?.tracks?.find((t) => t.identifier !== lastTrack.identifier);
          if (nextTrack) {
            player.queue.add(nextTrack);
            if (!player.playing && !player.paused) await player.play();
            return;
          }
        } catch (err) {
          console.warn(`[${instanceLabel}] Autoplay search failed:`, err.message);
        }
      }
    }

    if (settings.twentyFourSeven) return;

    const existing = player.data.get('idleTimer');
    if (existing) clearTimeout(existing);

    const timer = setTimeout(() => {
      const activePlayer = kazagumo.players.get(player.guildId);
      if (activePlayer && !activePlayer.playing && activePlayer.queue.length === 0) {
        destroyPlayerSafely(kazagumo, activePlayer).catch(() => { });
      }
    }, 30_000);

    player.data.set('idleTimer', timer);
  });

  kazagumo.on('playerException', (player, data) => {
    console.error(`[${instanceLabel}][Player] Exception in guild ${player.guildId}:`, data?.exception?.message || data);
    const channel = client.channels.cache.get(player.textId);
    if (channel) {
      channel
        .send({ embeds: [buildEmbed('error', 'Playback Error', 'Gagal memutar lagu, melewati ke lagu berikutnya.')] })
        .catch(() => { });
    }
  });

  kazagumo.on('playerDestroy', async (player) => {
    const idleTimer = player.data.get('idleTimer');
    if (idleTimer) clearTimeout(idleTimer);
    const aloneTimer = player.data.get('aloneTimer');
    if (aloneTimer) clearTimeout(aloneTimer);
    await cleanupNowPlayingMessage(client, player);
  });
}
