import { PermissionFlagsBits } from 'discord.js';
import { config } from '../config.js';
import { getGuildSettings, updateGuildSettings } from '../utils/database.js';
import { buildEmbed } from '../utils/helpers.js';
import { getMemorySummary, getNodesSummary } from '../utils/nodeChecker.js';

export const settingsCommands = [
  {
    name: '247',
    aliases: ['stay'],
    category: 'settings',
    description: 'Aktifkan atau matikan mode 24/7 (bot tetap di voice channel).',
    requiresVoice: true,
    djOnly: true,
    async execute(ctx) {
      const current = await getGuildSettings(ctx.guildId);
      const next = !current.twentyFourSeven;
      await updateGuildSettings(ctx.guildId, { twentyFourSeven: next });

      return ctx.reply({
        embeds: [
          buildEmbed(
            'success',
            'Mode 24/7',
            `Mode 24/7 sekarang **${next ? 'AKTIF' : 'NONAKTIF'}**.`
          ),
        ],
      });
    },
  },
  {
    name: 'autoplay',
    aliases: ['ap'],
    category: 'settings',
    description: 'Otomatis memutar lagu rekomendasi saat antrean habis.',
    requiresVoice: true,
    djOnly: true,
    async execute(ctx) {
      const current = await getGuildSettings(ctx.guildId);
      const next = !current.autoplay;
      await updateGuildSettings(ctx.guildId, { autoplay: next });

      return ctx.reply({
        embeds: [
          buildEmbed(
            'success',
            'Autoplay',
            `Autoplay sekarang **${next ? 'AKTIF' : 'NONAKTIF'}**.`
          ),
        ],
      });
    },
  },
  {
    name: 'djrole',
    aliases: ['dj'],
    category: 'settings',
    description: 'Atur atau hapus DJ Role untuk membatasi kontrol musik.',
    options: [
      {
        type: 'role',
        name: 'role',
        description: 'Pilih role DJ (kosongkan untuk mematikan pembatasan DJ Role)',
        required: false,
      },
    ],
    async execute(ctx, args) {
      if (!ctx.member?.permissions?.has(PermissionFlagsBits.ManageGuild)) {
        return ctx.reply(
          { embeds: [buildEmbed('error', 'Izin Ditolak', 'Membutuhkan izin `Manage Server`.')] },
          true
        );
      }

      let role = null;
      if (ctx.isSlash) {
        role = ctx.source.options.getRole('role');
      } else {
        const rawArg = args.join(' ').trim();
        if (!rawArg) {
          const current = await getGuildSettings(ctx.guildId);
          const status = current.djRoleId ? `<@&${current.djRoleId}>` : 'Nonaktif';
          return ctx.reply({
            embeds: [
              buildEmbed(
                'primary',
                'Pengaturan DJ Role',
                `DJ Role saat ini: ${status}\nGunakan \`${config.prefix}djrole @Role\` untuk mengatur, atau \`${config.prefix}djrole off\` untuk mematikan.`
              ),
            ],
          });
        }

        const lower = rawArg.toLowerCase();
        if (!['off', 'reset', 'none', 'hapus'].includes(lower)) {
          role =
            ctx.source.mentions.roles.first() ||
            ctx.guild.roles.cache.get(args[0]) ||
            ctx.guild.roles.cache.find((r) => r.name.toLowerCase() === lower) ||
            null;
          if (!role) {
            return ctx.reply(
              { embeds: [buildEmbed('error', 'Role Tidak Ditemukan', `Role \`${rawArg}\` tidak ditemukan di server ini.`)] },
              true
            );
          }
        }
      }

      await updateGuildSettings(ctx.guildId, { djRoleId: role ? role.id : null });
      return ctx.reply({
        embeds: [
          buildEmbed(
            'success',
            'DJ Role Diperbarui',
            role
              ? `Kontrol musik sekarang dibatasi untuk role <@&${role.id}>.`
              : 'Pembatasan DJ Role dimatikan. Semua member dapat mengontrol musik.'
          ),
        ],
      });
    },
  },
  {
    name: 'nodes',
    aliases: ['status', 'ping'],
    category: 'settings',
    description: 'Cek status node Lavalink eksternal dan penggunaan RAM bot.',
    async execute(ctx) {
      const nodes = getNodesSummary(ctx.kazagumo);
      const mem = getMemorySummary();
      const nodeText =
        nodes.length > 0
          ? nodes
            .map(
              (n) =>
                `• **${n.name}** — \`${n.state}\` | Players: \`${n.playingPlayers}/${n.players}\` | CPU: \`${n.cpuLoad}\``
            )
            .join('\n')
          : '_Tidak ada node Lavalink terdaftar._';

      return ctx.reply({
        embeds: [
          buildEmbed(
            'primary',
            'Status HERTOD BOT',
            `**Lavalink Nodes:**\n${nodeText}\n\n**Penggunaan Memori Proses:**\n• RSS: \`${mem.rss}\` | Heap: \`${mem.heapUsed} / ${mem.heapTotal}\`\n• Ping WebSocket: \`${ctx.client.ws.ping} ms\``
          ),
        ],
      });
    },
  },
  {
    name: 'help',
    aliases: ['h'],
    category: 'settings',
    description: 'Tampilkan daftar perintah HERTOD BOT.',
    async execute(ctx) {
      const p = config.prefix;
      const embed = buildEmbed(
        'primary',
        'HERTOD BOT — Daftar Perintah',
        `Gunakan Slash Command (\`/\`) atau Prefix (\`${p}\`).\n\n` +
        `**Musik & Antrean**\n` +
        `\`join (j)\`, \`leave (dc/kick)\`, \`play (p)\`, \`pause\`, \`resume\`, \`skip (s)\`, \`stop\`, \`previous (prev)\`, \`seek\`, \`volume (vol)\`, \`queue (q)\`, \`shuffle\`, \`loop\`, \`remove\`, \`clear\`, \`nowplaying (np)\`\n\n` +
        `**Filter Audio (Lavalink Eksternal)**\n` +
        `\`filter\`, \`bassboost\`, \`nightcore\`, \`vaporwave\`, \`8d\`, \`karaoke\`, \`tremolo\`, \`reset\`\n\n` +
        `**Pengaturan & Status**\n` +
        `\`247\`, \`autoplay\`, \`djrole\`, \`nodes\`, \`help\``
      );
      return ctx.reply({ embeds: [embed] });
    },
  },
];
