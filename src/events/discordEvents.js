import { ActivityType, Events, MessageFlags } from 'discord.js';
import { buildSlashCommandsJSON, resolveCommand } from '../commands/index.js';
import { config } from '../config.js';
import { getGuildSettings } from '../utils/database.js';
import {
  buildEmbed,
  buildNowPlayingPayload,
  buildQueuePayload,
  countHumanListeners,
  createContext,
  destroyPlayerSafely,
  hasDjPermission,
  skipCurrentTrack,
} from '../utils/helpers.js';

async function runCommandGuard(ctx, cmd) {
  if (cmd.requiresVoice && !ctx.voiceChannel) {
    await ctx.reply(
      { embeds: [buildEmbed('warning', 'Masuk Voice Channel', 'Kamu harus berada di voice channel terlebih dahulu.')] },
      true
    );
    return false;
  }

  const player = ctx.kazagumo.players.get(ctx.guildId);
  if (cmd.requiresPlayer && (!player || (!player.queue.current && player.queue.length === 0))) {
    await ctx.reply(
      { embeds: [buildEmbed('warning', 'Tidak Ada Pemutaran', 'Tidak ada musik yang sedang diputar.')] },
      true
    );
    return false;
  }

  if (cmd.requiresVoice && player && player.voiceId && player.voiceId !== ctx.voiceChannel.id) {
    await ctx.reply(
      { embeds: [buildEmbed('error', 'Voice Channel Berbeda', `Bot sedang aktif di <#${player.voiceId}>.`)] },
      true
    );
    return false;
  }

  if (cmd.djOnly) {
    const settings = await getGuildSettings(ctx.guildId);
    if (!hasDjPermission(ctx.member, settings)) {
      await ctx.reply(
        {
          embeds: [
            buildEmbed('error', 'Khusus DJ Role', `Perintah ini membutuhkan role <@&${settings.djRoleId}>.`),
          ],
        },
        true
      );
      return false;
    }
  }

  return true;
}

async function handleButtonInteraction(interaction) {
  const player = interaction.client.kazagumo.players.get(interaction.guildId);
  if (!player) {
    return interaction.reply({
      embeds: [buildEmbed('warning', 'Sesi Berakhir', 'Tidak ada pemutaran aktif saat ini.')],
      flags: MessageFlags.Ephemeral,
    });
  }

  const id = interaction.customId;

  if (id.startsWith('queue:page:')) {
    const page = Number.parseInt(id.split(':')[2], 10) || 1;
    return interaction.update(buildQueuePayload(player, page));
  }

  if (!id.startsWith('np:')) return;

  const memberVc = interaction.member?.voice?.channelId;
  if (!memberVc || memberVc !== player.voiceId) {
    return interaction.reply({
      embeds: [buildEmbed('warning', 'Akses Ditolak', 'Kamu harus berada di voice channel yang sama dengan bot.')],
      flags: MessageFlags.Ephemeral,
    });
  }

  const settings = await getGuildSettings(interaction.guildId);
  if (!hasDjPermission(interaction.member, settings)) {
    return interaction.reply({
      embeds: [buildEmbed('error', 'Khusus DJ Role', `Tombol ini membutuhkan role <@&${settings.djRoleId}>.`)],
      flags: MessageFlags.Ephemeral,
    });
  }

  const action = id.split(':')[1];
  if (action === 'pause') {
    if (!player.queue.current) {
      return interaction.reply({
        embeds: [buildEmbed('warning', 'Tidak Ada Lagu', 'Tidak ada lagu yang sedang diputar.')],
        flags: MessageFlags.Ephemeral,
      });
    }
    player.pause(!player.paused);
    return interaction.update(buildNowPlayingPayload(player));
  }
  if (action === 'skip') {
    await skipCurrentTrack(player);
    return interaction.reply({
      embeds: [buildEmbed('success', 'Dilewati', 'Melewati lagu saat ini.')],
      flags: MessageFlags.Ephemeral,
    });
  }
  if (action === 'stop') {
    player.queue.clear();
    player.data.set('stoppedByUser', true);
    await destroyPlayerSafely(interaction.client.kazagumo, player);
    return interaction.update({
      embeds: [buildEmbed('success', 'Dihentikan', 'Pemutaran dihentikan.')],
      components: [],
    });
  }
  if (action === 'loop') {
    const order = ['none', 'track', 'queue'];
    const next = order[(order.indexOf(player.loop || 'none') + 1) % order.length];
    player.setLoop(next);
    return interaction.update(buildNowPlayingPayload(player));
  }
  if (action === 'shuffle') {
    if (player.queue.length < 2) {
      return interaction.reply({
        embeds: [buildEmbed('warning', 'Antrean Kurang', 'Minimal 2 lagu di antrean untuk diacak.')],
        flags: MessageFlags.Ephemeral,
      });
    }
    player.queue.shuffle();
    return interaction.reply({
      embeds: [buildEmbed('success', 'Antrean Diacak', `${player.queue.length} lagu diacak.`)],
      flags: MessageFlags.Ephemeral,
    });
  }
}

export function registerDiscordEvents(client, instanceLabel) {
  client.once(Events.ClientReady, async (readyClient) => {
    console.log(`[${instanceLabel}] Logged in as ${readyClient.user.tag}`);
    readyClient.user.setPresence({
      activities: [{ name: `${config.prefix}help | /play`, type: ActivityType.Listening }],
      status: 'online',
    });

    try {
      const slashData = buildSlashCommandsJSON();
      await readyClient.application.commands.set(slashData);
      console.log(`[${instanceLabel}] Registered ${slashData.length} slash commands globally.`);
    } catch (err) {
      console.error(`[${instanceLabel}] Failed to register slash commands:`, err.message);
    }
  });

  client.on(Events.InteractionCreate, async (interaction) => {
    try {
      if (interaction.isButton()) {
        return await handleButtonInteraction(interaction);
      }

      if (!interaction.isChatInputCommand() || !interaction.inGuild()) return;

      const cmd = resolveCommand(interaction.commandName);
      if (!cmd) return;

      const ctx = createContext(interaction, true);
      if (!(await runCommandGuard(ctx, cmd))) return;

      await cmd.execute(ctx, []);
    } catch (err) {
      console.error(`[${instanceLabel}] Interaction error:`, err);
      const payload = {
        embeds: [buildEmbed('error', 'Terjadi Kesalahan', 'Gagal menjalankan perintah.')],
        flags: MessageFlags.Ephemeral,
      };
      if (interaction.deferred || interaction.replied) {
        interaction.editReply(payload).catch(() => {});
      } else {
        interaction.reply(payload).catch(() => {});
      }
    }
  });

  client.on(Events.MessageCreate, async (message) => {
    if (!message.guild || message.author.bot) return;
    if (!message.content.startsWith(config.prefix)) return;

    const body = message.content.slice(config.prefix.length).trim();
    if (!body) return;

    const args = body.split(/\s+/);
    const commandName = args.shift();
    const cmd = resolveCommand(commandName);
    if (!cmd) return;

    const ctx = createContext(message, false);
    try {
      if (!(await runCommandGuard(ctx, cmd))) return;
      await cmd.execute(ctx, args);
    } catch (err) {
      console.error(`[${instanceLabel}] Prefix command error:`, err);
      message.reply({ embeds: [buildEmbed('error', 'Terjadi Kesalahan', 'Gagal menjalankan perintah.')] }).catch(() => {});
    }
  });

  client.on(Events.VoiceStateUpdate, async (oldState, newState) => {
    const guildId = oldState.guild.id;
    const player = client.kazagumo.players.get(guildId);
    if (!player) return;

    if (oldState.id === client.user?.id) {
      if (oldState.channelId && !newState?.channelId) {
        player.data.set('stoppedByUser', true);
        await destroyPlayerSafely(client.kazagumo, player);
        return;
      }
      if (newState?.channelId && newState.channelId !== player.voiceId) {
        player.voiceId = newState.channelId;
      }
    }

    const vc = oldState.guild.channels.cache.get(player.voiceId);
    if (!vc) return;

    const humanCount = countHumanListeners(vc, client.user?.id);
    if (humanCount > 0) {
      const aloneTimer = player.data.get('aloneTimer');
      if (aloneTimer) {
        clearTimeout(aloneTimer);
        player.data.delete('aloneTimer');
      }
      return;
    }

    let settings;
    try {
      settings = await getGuildSettings(guildId);
    } catch {
      settings = { twentyFourSeven: false };
    }
    if (settings.twentyFourSeven) return;
    if (!client.kazagumo.players.get(guildId)) return;

    if (!player.data.get('aloneTimer')) {
      const timer = setTimeout(() => {
        const activePlayer = client.kazagumo.players.get(guildId);
        if (!activePlayer) return;
        const currentVc = oldState.guild.channels.cache.get(activePlayer.voiceId);
        const humans = currentVc ? countHumanListeners(currentVc, client.user?.id) : 0;
        if (humans === 0) {
          destroyPlayerSafely(client.kazagumo, activePlayer).catch(() => {});
        }
      }, 30_000);
      player.data.set('aloneTimer', timer);
    }
  });
}
