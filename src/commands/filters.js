import { buildEmbed } from '../utils/helpers.js';

export const FILTER_PRESETS = {
  reset: {
    label: 'Reset (Normal)',
    payload: {},
  },
  bassboost: {
    label: 'Bassboost',
    payload: {
      equalizer: [
        { band: 0, gain: 0.25 },
        { band: 1, gain: 0.2 },
        { band: 2, gain: 0.15 },
        { band: 3, gain: 0.08 },
      ],
    },
  },
  nightcore: {
    label: 'Nightcore',
    payload: {
      timescale: { speed: 1.2, pitch: 1.2, rate: 1.0 },
    },
  },
  vaporwave: {
    label: 'Vaporwave',
    payload: {
      timescale: { speed: 0.85, pitch: 0.8, rate: 1.0 },
    },
  },
  '8d': {
    label: '8D Audio',
    payload: {
      rotation: { rotationHz: 0.2 },
    },
  },
  karaoke: {
    label: 'Karaoke',
    payload: {
      karaoke: {
        level: 1.0,
        monoLevel: 1.0,
        filterBand: 220.0,
        filterWidth: 100.0,
      },
    },
  },
  tremolo: {
    label: 'Tremolo',
    payload: {
      tremolo: { frequency: 4.0, depth: 0.75 },
    },
  },
};

const BASE_EMPTY_FILTERS = {
  equalizer: [],
  karaoke: null,
  timescale: null,
  tremolo: null,
  vibrato: null,
  rotation: null,
  distortion: null,
  channelMix: null,
  lowPass: null,
};

async function applyFilterPreset(ctx, presetKey) {
  const key = (presetKey || '').toLowerCase();
  const preset = FILTER_PRESETS[key];
  if (!preset) {
    const available = Object.keys(FILTER_PRESETS).join(', ');
    return ctx.reply({
      embeds: [buildEmbed('warning', 'Filter Tidak Dikenal', `Pilihan tersedia: \`${available}\``)],
    });
  }

  const player = ctx.kazagumo.players.get(ctx.guildId);
  if (key === 'reset') {
    await player.shoukaku.clearFilters();
  } else {
    await player.shoukaku.setFilters({ ...BASE_EMPTY_FILTERS, ...preset.payload });
  }
  return ctx.reply({
    embeds: [
      buildEmbed(
        'success',
        'Filter Audio Diperbarui',
        key === 'reset'
          ? 'Semua filter audio telah direset ke normal.'
          : `Filter **${preset.label}** aktif (diproses di Lavalink eksternal).`
      ),
    ],
  });
}

const directFilterCommands = Object.keys(FILTER_PRESETS).map((key) => ({
  name: key,
  aliases: [],
  category: 'filters',
  description: `Aktifkan filter audio ${FILTER_PRESETS[key].label}.`,
  requiresVoice: true,
  requiresPlayer: true,
  djOnly: true,
  async execute(ctx) {
    return applyFilterPreset(ctx, key);
  },
}));

export const filterCommands = [
  {
    name: 'filter',
    aliases: ['fx'],
    category: 'filters',
    description: 'Terapkan filter audio real-time (diproses oleh Lavalink eksternal).',
    requiresVoice: true,
    requiresPlayer: true,
    djOnly: true,
    options: [
      {
        type: 'string',
        name: 'preset',
        description: 'Pilih preset filter audio',
        required: true,
        choices: Object.entries(FILTER_PRESETS).map(([value, info]) => ({
          name: info.label,
          value,
        })),
      },
    ],
    async execute(ctx, args) {
      const preset = ctx.isSlash
        ? ctx.source.options.getString('preset')
        : (args[0] || '').toLowerCase();
      return applyFilterPreset(ctx, preset);
    },
  },
  ...directFilterCommands,
];
