import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  PermissionFlagsBits,
} from 'discord.js';
import { config } from '../config.js';

export function formatDuration(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return '00:00';
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function parseTime(input) {
  if (typeof input === 'number' && Number.isFinite(input)) {
    return Math.max(0, Math.floor(input * 1000));
  }
  const str = String(input || '').trim();
  if (!str) return null;
  if (/^\d+$/.test(str)) return Number.parseInt(str, 10) * 1000;

  const parts = str.split(':');
  if (parts.some((p) => !/^\d+$/.test(p))) return null;
  const nums = parts.map((p) => Number.parseInt(p, 10));
  if (nums.length === 2) return (nums[0] * 60 + nums[1]) * 1000;
  if (nums.length === 3) return (nums[0] * 3600 + nums[1] * 60 + nums[2]) * 1000;
  return null;
}

export function truncateText(text, maxLength = 70) {
  const str = String(text || '');
  if (str.length <= maxLength) return str;
  return `${str.slice(0, Math.max(0, maxLength - 3))}...`;
}

export function countHumanListeners(voiceChannel, clientUserId) {
  if (!voiceChannel) return 0;
  const voiceStates = voiceChannel.guild?.voiceStates?.cache;
  if (voiceStates && voiceStates.size > 0) {
    let count = 0;
    for (const state of voiceStates.values()) {
      if (state.channelId !== voiceChannel.id) continue;
      if (clientUserId && state.id === clientUserId) continue;
      const user = state.member?.user || voiceChannel.client?.users?.cache?.get(state.id);
      if (user?.bot) continue;
      count += 1;
    }
    return count;
  }
  return voiceChannel.members.filter((m) => !m.user.bot).size;
}

export async function skipCurrentTrack(player) {
  if (player.paused && typeof player.pause === 'function') {
    player.pause(false);
  } else {
    player.paused = false;
  }
  if (player.loop === 'track') {
    if (player.queue.length > 0) {
      const nextTrack = player.queue.shift();
      await player.play(nextTrack, { replaceCurrent: true });
      return;
    }
    player.setLoop('none');
  }
  player.skip();
}

export async function destroyPlayerSafely(kazagumo, player) {
  if (!player) return;

  const idleTimer = player.data?.get('idleTimer');
  if (idleTimer) {
    clearTimeout(idleTimer);
    player.data.delete('idleTimer');
  }

  const aloneTimer = player.data?.get('aloneTimer');
  if (aloneTimer) {
    clearTimeout(aloneTimer);
    player.data.delete('aloneTimer');
  }

  // PlayerState.DESTROYING = 4, PlayerState.DESTROYED = 5
  if (player.state === 4 || player.state === 5) {
    kazagumo?.players?.delete(player.guildId);
    return;
  }

  try {
    await player.destroy();
  } catch {
    kazagumo?.players?.delete(player.guildId);
    await kazagumo?.shoukaku?.leaveVoiceChannel(player.guildId).catch(() => {});
    await player.shoukaku?.destroy?.().catch(() => {});
  }
}

export function buildEmbed(type, title, description = '') {
  const color = config.colors[type] ?? config.colors.primary;
  const embed = new EmbedBuilder().setColor(color);
  if (title) embed.setTitle(title);
  if (description) embed.setDescription(description);
  return embed;
}

export function hasDjPermission(member, settings) {
  if (!settings?.djRoleId) return true;
  if (!member) return false;
  if (
    member.permissions?.has(PermissionFlagsBits.Administrator) ||
    member.permissions?.has(PermissionFlagsBits.ManageGuild)
  ) {
    return true;
  }
  const vc = member.voice?.channel;
  if (vc) {
    const humanListeners = countHumanListeners(vc, member.client?.user?.id);
    if (humanListeners <= 1) return true;
  }
  return member.roles?.cache?.has(settings.djRoleId) ?? false;
}

export function buildNowPlayingPayload(player, track) {
  const current = track || player.queue.current;
  if (!current) {
    return {
      embeds: [buildEmbed('warning', 'Tidak ada lagu yang diputar')],
      components: [],
    };
  }

  const duration = current.isStream ? 'LIVE' : formatDuration(current.length);
  const loopLabel =
    player.loop === 'track' ? 'Track' : player.loop === 'queue' ? 'Queue' : 'Off';

  const embed = new EmbedBuilder()
    .setColor(config.colors.primary)
    .setTitle('Sedang Diputar')
    .setDescription(`**[${current.title}](${current.uri || 'https://discord.com'})**`)
    .addFields(
      { name: 'Artis', value: current.author || 'Unknown', inline: true },
      { name: 'Durasi', value: duration, inline: true },
      { name: 'Volume', value: `${player.volume}%`, inline: true },
      { name: 'Loop', value: loopLabel, inline: true },
      { name: 'Antrean', value: `${player.queue.length} lagu`, inline: true },
      {
        name: 'Diminta oleh',
        value: current.requester ? `<@${current.requester.id}>` : 'Autoplay',
        inline: true,
      }
    );

  if (current.thumbnail) embed.setThumbnail(current.thumbnail);

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('np:pause')
      .setLabel(player.paused ? 'Resume' : 'Pause')
      .setStyle(player.paused ? ButtonStyle.Success : ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId('np:skip')
      .setLabel('Skip')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId('np:stop')
      .setLabel('Stop')
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId('np:loop')
      .setLabel(`Loop: ${loopLabel}`)
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId('np:shuffle')
      .setLabel('Shuffle')
      .setStyle(ButtonStyle.Secondary)
  );

  return { embeds: [embed], components: [row] };
}

export function buildQueuePayload(player, page = 1) {
  const perPage = 10;
  const totalTracks = player.queue.length;
  const totalPages = Math.max(1, Math.ceil(totalTracks / perPage));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * perPage;
  const slice = player.queue.slice(start, start + perPage);

  const current = player.queue.current;
  const currentLine = current
    ? `**Sedang diputar:** [${truncateText(current.title, 70)}](${current.uri || 'https://discord.com'}) \`[${current.isStream ? 'LIVE' : formatDuration(current.length)}]\`\n\n`
    : '';

  const listLines =
    slice.length > 0
      ? slice
          .map(
            (t, idx) =>
              `\`${start + idx + 1}.\` [${truncateText(t.title, 65)}](${t.uri || 'https://discord.com'}) \`[${t.isStream ? 'LIVE' : formatDuration(t.length)}]\``
          )
          .join('\n')
      : '_Antrean kosong._';

  const rawDescription = `${currentLine}${listLines}`;
  const description =
    rawDescription.length > 4096 ? `${rawDescription.slice(0, 4093)}...` : rawDescription;

  const embed = new EmbedBuilder()
    .setColor(config.colors.primary)
    .setTitle('Daftar Antrean')
    .setDescription(description)
    .setFooter({ text: `Halaman ${safePage}/${totalPages} • Total ${totalTracks} lagu di antrean` });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`queue:page:${safePage - 1}`)
      .setLabel('Prev')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(safePage <= 1),
    new ButtonBuilder()
      .setCustomId(`queue:page:${safePage + 1}`)
      .setLabel('Next')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(safePage >= totalPages)
  );

  return { embeds: [embed], components: totalPages > 1 ? [row] : [] };
}

export function createContext(source, isSlash) {
  let deferred = false;
  let replied = false;

  return {
    isSlash,
    source,
    guild: source.guild,
    guildId: source.guildId || source.guild?.id,
    member: source.member,
    user: isSlash ? source.user : source.author,
    channel: source.channel,
    client: source.client,
    kazagumo: source.client.kazagumo,
    get voiceChannel() {
      return source.member?.voice?.channel || null;
    },
    async defer(ephemeral = false) {
      if (!isSlash || deferred || replied) return;
      deferred = true;
      await source.deferReply(ephemeral ? { flags: MessageFlags.Ephemeral } : undefined);
    },
    async reply(payload, ephemeral = false) {
      const normalized =
        typeof payload === 'string'
          ? { embeds: [buildEmbed('primary', null, payload)] }
          : payload;

      if (isSlash) {
        if (deferred || replied) {
          return source.editReply(normalized);
        }
        replied = true;
        return source.reply(
          ephemeral ? { ...normalized, flags: MessageFlags.Ephemeral } : normalized
        );
      }
      replied = true;
      return source.reply(normalized);
    },
  };
}
