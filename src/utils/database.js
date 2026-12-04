import fs from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';
import { config } from '../config.js';

const MAX_CACHE_GUILDS = 500;
const DATA_DIR = path.resolve('data');
const DATA_FILE = path.join(DATA_DIR, 'settings.json');

const DEFAULT_SETTINGS = Object.freeze({
  twentyFourSeven: false,
  autoplay: false,
  djRoleId: null,
});

const guildSettingsSchema = new mongoose.Schema(
  {
    guildId: { type: String, required: true, unique: true, index: true },
    twentyFourSeven: { type: Boolean, default: false },
    autoplay: { type: Boolean, default: false },
    djRoleId: { type: String, default: null },
  },
  { versionKey: false }
);

const GuildSettingsModel =
  mongoose.models.GuildSettings || mongoose.model('GuildSettings', guildSettingsSchema);

// Bounded in-memory cache to avoid repeated DB reads and keep RAM predictable
const cache = new Map();
const guildLocks = new Map();
let useMongo = false;
let localStore = {};
let writeTimer = null;
let dirty = false;
let writePromise = Promise.resolve();

function setCache(guildId, value) {
  if (cache.has(guildId)) cache.delete(guildId);
  cache.set(guildId, value);
  if (cache.size > MAX_CACHE_GUILDS) {
    const oldestKey = cache.keys().next().value;
    cache.delete(oldestKey);
  }
}

function writeLocalStore() {
  writePromise = writePromise.then(async () => {
    if (!dirty) return;
    dirty = false;
    const tmpFile = `${DATA_FILE}.tmp`;
    try {
      await fs.mkdir(DATA_DIR, { recursive: true });
      await fs.writeFile(tmpFile, JSON.stringify(localStore), 'utf8');
      await fs.rename(tmpFile, DATA_FILE);
    } catch (err) {
      dirty = true;
      console.error('[DB] Failed to save local settings:', err.message);
    }
  });
  return writePromise;
}

function scheduleLocalSave() {
  dirty = true;
  if (writeTimer) clearTimeout(writeTimer);
  writeTimer = setTimeout(() => {
    writeTimer = null;
    writeLocalStore();
  }, 500);
}

export async function flushDatabase() {
  if (writeTimer) {
    clearTimeout(writeTimer);
    writeTimer = null;
  }
  if (!useMongo) {
    if (dirty) await writeLocalStore();
    await writePromise;
  }
  if (useMongo && mongoose.connection.readyState === 1) {
    await mongoose.disconnect().catch(() => {});
  }
}

export async function initDatabase() {
  if (config.mongoUri) {
    try {
      await mongoose.connect(config.mongoUri, {
        maxPoolSize: 5,
        serverSelectionTimeoutMS: 5000,
      });
      useMongo = true;
      console.log('[DB] Connected to MongoDB Atlas (Zero-Disk mode).');
      return;
    } catch (err) {
      console.warn('[DB] MongoDB connection failed, falling back to local JSON:', err.message);
    }
  }

  try {
    const raw = await fs.readFile(DATA_FILE, 'utf8');
    localStore = JSON.parse(raw) || {};
  } catch {
    localStore = {};
  }
  console.log('[DB] Using lightweight local JSON settings store.');
}

export async function getGuildSettings(guildId) {
  if (!guildId) return { ...DEFAULT_SETTINGS };
  if (cache.has(guildId)) return cache.get(guildId);

  let settings = { ...DEFAULT_SETTINGS };
  if (useMongo) {
    try {
      const doc = await GuildSettingsModel.findOne({ guildId }).lean().exec();
      if (doc) {
        settings = {
          twentyFourSeven: Boolean(doc.twentyFourSeven),
          autoplay: Boolean(doc.autoplay),
          djRoleId: doc.djRoleId || null,
        };
      }
    } catch (err) {
      console.warn('[DB] Failed to read guild settings from MongoDB:', err.message);
      return settings;
    }
  } else if (localStore[guildId]) {
    settings = { ...DEFAULT_SETTINGS, ...localStore[guildId] };
  }

  setCache(guildId, settings);
  return settings;
}

export async function updateGuildSettings(guildId, patch) {
  if (!guildId) return { ...DEFAULT_SETTINGS };

  const prev = guildLocks.get(guildId) || Promise.resolve();
  const next = prev
    .catch(() => {})
    .then(async () => {
      const current = await getGuildSettings(guildId);
      const updated = { ...current, ...patch };

      if (useMongo) {
        await GuildSettingsModel.updateOne(
          { guildId },
          { $set: updated },
          { upsert: true }
        ).exec();
        setCache(guildId, updated);
      } else {
        setCache(guildId, updated);
        localStore[guildId] = updated;
        scheduleLocalSave();
      }

      return updated;
    });

  guildLocks.set(guildId, next);
  try {
    return await next;
  } finally {
    if (guildLocks.get(guildId) === next) {
      guildLocks.delete(guildId);
    }
  }
}
