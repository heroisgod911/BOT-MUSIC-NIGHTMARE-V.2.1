import 'dotenv/config';

const DEFAULT_LAVALINK_NODES = [
  {
    name: 'AjieDev-v4',
    url: 'lava-v4.ajieblogs.eu.org:443',
    auth: 'https://dsc.gg/ajidevserver',
    secure: true,
  },
  {
    name: 'Serenetia-v4',
    url: 'lavalinkv4.serenetia.com:443',
    auth: 'https://dsc.gg/ajidevserver',
    secure: true,
  },
  {
    name: 'Jirayu-v4',
    url: 'lavalink.jirayu.net:13592',
    auth: 'youshallnotpass',
    secure: false,
  },
];

function parseTokens() {
  const raw = process.env.DISCORD_TOKENS || process.env.DISCORD_TOKEN || '';
  return raw
    .split(',')
    .map((t) => t.trim())
    .filter((t) => t && t !== 'your_discord_bot_token_here');
}

function parseNodes() {
  const raw = process.env.LAVALINK_NODES;
  if (!raw || !raw.trim()) return DEFAULT_LAVALINK_NODES;
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
  } catch (err) {
    console.warn('[Config] LAVALINK_NODES invalid JSON, using default nodes:', err.message);
  }
  return DEFAULT_LAVALINK_NODES;
}

const rawVolume = Number.parseInt(process.env.DEFAULT_VOLUME || '80', 10);

export const config = {
  tokens: parseTokens(),
  prefix: process.env.PREFIX || 'h!',
  mongoUri: (process.env.MONGODB_URI || '').trim(),
  defaultVolume: Number.isFinite(rawVolume) ? Math.min(150, Math.max(1, rawVolume)) : 80,
  nodes: parseNodes(),
  colors: {
    primary: 0x5865f2,
    success: 0x57f287,
    warning: 0xfee75c,
    error: 0xed4245,
  },
};
