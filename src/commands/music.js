import { config } from '../config.js';
import {
  buildEmbed,
  buildNowPlayingPayload,
  buildQueuePayload,
  destroyPlayerSafely,
  formatDuration,
  parseTime,
  skipCurrentTrack,
} from '../utils/helpers.js';

function getStringArg(ctx, args, name) {
  if (ctx.isSlash) return ctx.source.options.getString(name);
  return args.join(' ').trim() || null;
}

function getIntArg(ctx, args, name) {
  if (ctx.isSlash) return ctx.source.options.getInteger(name);
  const raw = String(args[0] || '').trim();
  if (!/^-?\d+$/.test(raw)) return null;
  const num = Number.parseInt(raw, 10);
  return Number.isFinite(num) ? num : null;
}

export const musicCommands = [
  {
    name: 'join',
    aliases: ['j', 'connect'],
    category: 'music',
    description: 'Masuk ke voice channel kamu saat ini.',
    requiresVoice: true,
    async execute(ctx) {
      const voiceChannel = ctx.voiceChannel;
      let player = ctx.kazagumo.players.get(ctx.guildId);

      if (player && player.voiceId === voiceChannel.id) {
        return ctx.reply({
          embeds: [
            buildEmbed('warning', 'Sudah di Voice Channel', `Bot sudah berada di <#${voiceChannel.id}>.`),
          ],
        }, true);
      }

      if (!voiceChannel.joinable) {
        return ctx.reply({
          embeds: [
            buildEmbed('error', 'Tidak Bisa Masuk', `Bot tidak memiliki izin untuk masuk ke <#${voiceChannel.id}>.`),
          ],
        }, true);
      }

      await ctx.defer();

      if (player && !player.voiceId) {
        await destroyPlayerSafely(ctx.kazagumo, player);
        player = null;
      }

      player = await ctx.kazagumo.createPlayer({
        guildId: ctx.guildId,
        textId: ctx.channel.id,
        voiceId: voiceChannel.id,
        volume: config.defaultVolume,
        deaf: true,
      });

      return ctx.reply({
        embeds: [buildEmbed('success', 'Bergabung ke Voice', `Bot masuk ke <#${voiceChannel.id}>.`)],
      });
    },
  },
  {
    name: 'leave',
    aliases: ['dc', 'disconnect', 'kick'],
    category: 'music',
    description: 'Keluarkan bot dari voice channel.',
    requiresVoice: true,
    djOnly: true,
    async execute(ctx) {
      const player = ctx.kazagumo.players.get(ctx.guildId);
      const botVoiceId = ctx.guild.members.me?.voice?.channelId;

      if (!player && !botVoiceId) {
        return ctx.reply({
          embeds: [buildEmbed('warning', 'Tidak di Voice Channel', 'Bot sedang tidak berada di voice channel.')],
        }, true);
      }

      if (!player && botVoiceId) {
        if (ctx.voiceChannel.id !== botVoiceId) {
          return ctx.reply({
            embeds: [buildEmbed('error', 'Voice Channel Berbeda', `Bot sedang berada di <#${botVoiceId}>.`)],
          }, true);
        }
        await ctx.guild.members.me.voice.disconnect();
        return ctx.reply({
          embeds: [buildEmbed('success', 'Keluar dari Voice', `Bot keluar dari <#${botVoiceId}>.`)],
        });
      }

      const voiceId = player.voiceId || botVoiceId;
      player.queue.clear();
      player.data.set('stoppedByUser', true);
      await destroyPlayerSafely(ctx.kazagumo, player);

      return ctx.reply({
        embeds: [
          buildEmbed(
            'success',
            'Keluar dari Voice',
            voiceId ? `Bot keluar dari <#${voiceId}>.` : 'Bot keluar dari voice channel.'
          ),
        ],
      });
    },
  },
  {
    name: 'play',
    aliases: ['p'],
    category: 'music',
    description: 'Putar lagu atau playlist dari YouTube, Spotify, SoundCloud, atau URL.',
    requiresVoice: true,
    options: [
      {
        type: 'string',
        name: 'query',
        description: 'Judul lagu atau URL (YouTube, Spotify, SoundCloud, Apple Music)',
        required: true,
      },
    ],
    async execute(ctx, args) {
      const query = getStringArg(ctx, args, 'query');
      if (!query) {
        return ctx.reply({
          embeds: [buildEmbed('warning', 'Query kosong', 'Masukkan judul lagu atau URL.')],
        }, true);
      }

      const voiceChannel = ctx.voiceChannel;
      let player = ctx.kazagumo.players.get(ctx.guildId);

      if (player && player.voiceId && player.voiceId !== voiceChannel.id) {
        return ctx.reply({
          embeds: [
            buildEmbed('error', 'Voice Channel Berbeda', `Bot sedang aktif di <#${player.voiceId}>.`),
          ],
        }, true);
      }

      if ((!player || !player.voiceId) && !voiceChannel.joinable) {
        return ctx.reply({
          embeds: [
            buildEmbed('error', 'Tidak Bisa Masuk', `Bot tidak memiliki izin untuk masuk ke <#${voiceChannel.id}>.`),
          ],
        }, true);
      }

      await ctx.defer();

      if (player && !player.voiceId) {
        await destroyPlayerSafely(ctx.kazagumo, player);
        player = null;
      }

      const createdNewPlayer = !player;
      if (!player) {
        player = await ctx.kazagumo.createPlayer({
          guildId: ctx.guildId,
          textId: ctx.channel.id,
          voiceId: voiceChannel.id,
          volume: config.defaultVolume,
          deaf: true,
        });
      } else {
        player.textId = ctx.channel.id;
      }

      let result;
      try {
        result = await ctx.kazagumo.search(query, { requester: ctx.user });
      } catch (err) {
        if (createdNewPlayer) {
          await destroyPlayerSafely(ctx.kazagumo, player);
        }
        throw err;
      }

      if (!result || !result.tracks.length) {
        if (!player.playing && !player.paused && !player.queue.current && player.queue.length === 0) {
          await destroyPlayerSafely(ctx.kazagumo, player);
        }
        return ctx.reply({
          embeds: [buildEmbed('error', 'Tidak Ditemukan', 'Lagu atau playlist tidak ditemukan.')],
        });
      }

      if (result.type === 'PLAYLIST') {
        for (const track of result.tracks) {
          player.queue.add(track);
        }
        if (!player.playing && !player.paused) await player.play();
        return ctx.reply({
          embeds: [
            buildEmbed(
              'success',
              'Playlist Ditambahkan',
              `**${result.playlistName || 'Playlist'}** (${result.tracks.length} lagu) masuk ke antrean.`
            ),
          ],
        });
      }

      const track = result.tracks[0];
      player.queue.add(track);
      if (!player.playing && !player.paused) await player.play();

      return ctx.reply({
        embeds: [
          buildEmbed(
            'success',
            'Ditambahkan ke Antrean',
            `[${track.title}](${track.uri || 'https://discord.com'}) \`[${track.isStream ? 'LIVE' : formatDuration(track.length)}]\``
          ),
        ],
      });
    },
  },
  {
    name: 'pause',
    aliases: [],
    category: 'music',
    description: 'Jeda pemutaran lagu saat ini.',
    requiresVoice: true,
    requiresPlayer: true,
    djOnly: true,
    async execute(ctx) {
      const player = ctx.kazagumo.players.get(ctx.guildId);
      if (player.paused) {
        return ctx.reply({ embeds: [buildEmbed('warning', 'Sudah Dijeda', 'Gunakan `resume` untuk melanjutkan.')] });
      }
      player.pause(true);
      return ctx.reply({ embeds: [buildEmbed('success', 'Dijeda', 'Pemutaran dijeda.')] });
    },
  },
  {
    name: 'resume',
    aliases: [],
    category: 'music',
    description: 'Lanjutkan lagu yang dijeda.',
    requiresVoice: true,
    requiresPlayer: true,
    djOnly: true,
    async execute(ctx) {
      const player = ctx.kazagumo.players.get(ctx.guildId);
      if (!player.paused) {
        return ctx.reply({ embeds: [buildEmbed('warning', 'Sedang Berjalan', 'Pemutaran tidak sedang dijeda.')] });
      }
      player.pause(false);
      return ctx.reply({ embeds: [buildEmbed('success', 'Dilanjutkan', 'Pemutaran dilanjutkan.')] });
    },
  },
  {
    name: 'skip',
    aliases: ['s'],
    category: 'music',
    description: 'Lewati lagu yang sedang diputar.',
    requiresVoice: true,
    requiresPlayer: true,
    djOnly: true,
    async execute(ctx) {
      const player = ctx.kazagumo.players.get(ctx.guildId);
      const skipped = player.queue.current;
      await skipCurrentTrack(player);
      return ctx.reply({
        embeds: [
          buildEmbed('success', 'Dilewati', skipped ? `Melewati **${skipped.title}**.` : 'Lagu dilewati.'),
        ],
      });
    },
  },
  {
    name: 'stop',
    aliases: [],
    category: 'music',
    description: 'Hentikan musik dan bersihkan antrean.',
    requiresVoice: true,
    requiresPlayer: true,
    djOnly: true,
    async execute(ctx) {
      const player = ctx.kazagumo.players.get(ctx.guildId);
      player.queue.clear();
      player.data.set('stoppedByUser', true);
      await destroyPlayerSafely(ctx.kazagumo, player);
      return ctx.reply({ embeds: [buildEmbed('success', 'Dihentikan', 'Musik dihentikan dan antrean dibersihkan.')] });
    },
  },
  {
    name: 'previous',
    aliases: ['prev'],
    category: 'music',
    description: 'Putar lagu sebelumnya.',
    requiresVoice: true,
    requiresPlayer: true,
    djOnly: true,
    async execute(ctx) {
      const player = ctx.kazagumo.players.get(ctx.guildId);
      const prevTrack = player.getPrevious(true) || player.data.get('previousTrack');
      if (!prevTrack) {
        return ctx.reply({ embeds: [buildEmbed('warning', 'Tidak Ada', 'Belum ada lagu sebelumnya.')] });
      }
      if (player.data.get('previousTrack') === prevTrack) {
        player.data.delete('previousTrack');
      }
      if (player.paused && typeof player.pause === 'function') {
        player.pause(false);
      } else {
        player.paused = false;
      }
      await player.play(prevTrack);
      return ctx.reply({
        embeds: [buildEmbed('success', 'Lagu Sebelumnya', `Memutar kembali **${prevTrack.title}**.`)],
      });
    },
  },
  {
    name: 'seek',
    aliases: [],
    category: 'music',
    description: 'Lompat ke posisi waktu tertentu (contoh: 1:30 atau 90).',
    requiresVoice: true,
    requiresPlayer: true,
    djOnly: true,
    options: [
      {
        type: 'string',
        name: 'waktu',
        description: 'Format detik (90) atau mm:ss (1:30)',
        required: true,
      },
    ],
    async execute(ctx, args) {
      const player = ctx.kazagumo.players.get(ctx.guildId);
      const current = player.queue.current;
      if (!current || current.isStream || current.isSeekable === false) {
        return ctx.reply({ embeds: [buildEmbed('warning', 'Tidak Didukung', 'Lagu atau live stream ini tidak bisa di-seek.')] });
      }
      const raw = getStringArg(ctx, args, 'waktu');
      const ms = parseTime(raw);
      if (ms === null || ms > current.length) {
        return ctx.reply({
          embeds: [buildEmbed('error', 'Format Salah', 'Masukkan waktu valid (contoh: `1:30` atau `90`).')],
        });
      }
      await player.seek(ms);
      return ctx.reply({
        embeds: [buildEmbed('success', 'Seek Berhasil', `Melompat ke posisi \`${formatDuration(ms)}\`.`)],
      });
    },
  },
  {
    name: 'volume',
    aliases: ['vol'],
    category: 'music',
    description: 'Atur volume pemutaran (1 - 150).',
    requiresVoice: true,
    requiresPlayer: true,
    djOnly: true,
    options: [
      {
        type: 'integer',
        name: 'level',
        description: 'Level volume (1 - 150)',
        required: true,
        minValue: 1,
        maxValue: 150,
      },
    ],
    async execute(ctx, args) {
      const player = ctx.kazagumo.players.get(ctx.guildId);
      const level = getIntArg(ctx, args, 'level');
      if (level === null || level < 1 || level > 150) {
        return ctx.reply({
          embeds: [buildEmbed('warning', 'Volume Tidak Valid', 'Masukkan angka antara `1` sampai `150`.')],
        });
      }
      await player.setVolume(level);
      return ctx.reply({ embeds: [buildEmbed('success', 'Volume Diubah', `Volume diatur ke **${level}%**.`)] });
    },
  },
  {
    name: 'queue',
    aliases: ['q'],
    category: 'music',
    description: 'Tampilkan daftar antrean lagu.',
    requiresPlayer: true,
    options: [
      {
        type: 'integer',
        name: 'halaman',
        description: 'Nomor halaman antrean',
        required: false,
        minValue: 1,
      },
    ],
    async execute(ctx, args) {
      const player = ctx.kazagumo.players.get(ctx.guildId);
      const page = getIntArg(ctx, args, 'halaman') || 1;
      return ctx.reply(buildQueuePayload(player, page));
    },
  },
  {
    name: 'shuffle',
    aliases: [],
    category: 'music',
    description: 'Acak urutan lagu di antrean.',
    requiresVoice: true,
    requiresPlayer: true,
    djOnly: true,
    async execute(ctx) {
      const player = ctx.kazagumo.players.get(ctx.guildId);
      if (player.queue.length < 2) {
        return ctx.reply({ embeds: [buildEmbed('warning', 'Antrean Kurang', 'Minimal ada 2 lagu di antrean untuk diacak.')] });
      }
      player.queue.shuffle();
      return ctx.reply({ embeds: [buildEmbed('success', 'Antrean Diacak', `${player.queue.length} lagu berhasil diacak.`)] });
    },
  },
  {
    name: 'loop',
    aliases: [],
    category: 'music',
    description: 'Atur mode pengulangan (none / track / queue).',
    requiresVoice: true,
    requiresPlayer: true,
    djOnly: true,
    options: [
      {
        type: 'string',
        name: 'mode',
        description: 'Mode loop',
        required: false,
        choices: [
          { name: 'Off', value: 'none' },
          { name: 'Track', value: 'track' },
          { name: 'Queue', value: 'queue' },
        ],
      },
    ],
    async execute(ctx, args) {
      const player = ctx.kazagumo.players.get(ctx.guildId);
      const input = (getStringArg(ctx, args, 'mode') || '').toLowerCase();
      const valid = ['none', 'track', 'queue'];
      let nextMode;

      if (valid.includes(input)) {
        nextMode = input;
      } else {
        const order = ['none', 'track', 'queue'];
        nextMode = order[(order.indexOf(player.loop || 'none') + 1) % order.length];
      }

      player.setLoop(nextMode);
      const label = nextMode === 'none' ? 'Off' : nextMode === 'track' ? 'Track' : 'Queue';
      return ctx.reply({ embeds: [buildEmbed('success', 'Mode Loop', `Loop diatur ke **${label}**.`)] });
    },
  },
  {
    name: 'remove',
    aliases: ['rm'],
    category: 'music',
    description: 'Hapus lagu tertentu dari antrean berdasarkan nomor urut.',
    requiresVoice: true,
    requiresPlayer: true,
    djOnly: true,
    options: [
      {
        type: 'integer',
        name: 'posisi',
        description: 'Nomor urut lagu di antrean',
        required: true,
        minValue: 1,
      },
    ],
    async execute(ctx, args) {
      const player = ctx.kazagumo.players.get(ctx.guildId);
      const pos = getIntArg(ctx, args, 'posisi');
      if (!pos || pos < 1 || pos > player.queue.length) {
        return ctx.reply({
          embeds: [buildEmbed('error', 'Posisi Tidak Valid', `Pilih nomor antara \`1\` sampai \`${player.queue.length}\`.`)],
        });
      }
      const removed = player.queue[pos - 1];
      player.queue.remove(pos - 1);
      return ctx.reply({
        embeds: [buildEmbed('success', 'Dihapus', `Menghapus **${removed?.title || 'Lagu'}** dari antrean.`)],
      });
    },
  },
  {
    name: 'clear',
    aliases: [],
    category: 'music',
    description: 'Kosongkan seluruh antrean lagu.',
    requiresVoice: true,
    requiresPlayer: true,
    djOnly: true,
    async execute(ctx) {
      const player = ctx.kazagumo.players.get(ctx.guildId);
      player.queue.clear();
      return ctx.reply({ embeds: [buildEmbed('success', 'Antrean Dikosongkan', 'Semua lagu di antrean telah dihapus.')] });
    },
  },
  {
    name: 'nowplaying',
    aliases: ['np'],
    category: 'music',
    description: 'Tampilkan lagu yang sedang diputar beserta tombol kontrol.',
    requiresPlayer: true,
    async execute(ctx) {
      const player = ctx.kazagumo.players.get(ctx.guildId);
      return ctx.reply(buildNowPlayingPayload(player));
    },
  },
];
