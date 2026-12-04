import { SlashCommandBuilder } from 'discord.js';
import { filterCommands } from './filters.js';
import { musicCommands } from './music.js';
import { settingsCommands } from './settings.js';

const allCommands = [...musicCommands, ...filterCommands, ...settingsCommands];

export const commandMap = new Map();
export const aliasMap = new Map();

for (const cmd of allCommands) {
  commandMap.set(cmd.name, cmd);
  for (const alias of cmd.aliases || []) {
    aliasMap.set(alias, cmd.name);
  }
}

export function resolveCommand(nameOrAlias) {
  const key = (nameOrAlias || '').toLowerCase();
  const canonical = aliasMap.get(key) || key;
  return commandMap.get(canonical) || null;
}

export function buildSlashCommandsJSON() {
  return allCommands.map((cmd) => {
    const builder = new SlashCommandBuilder()
      .setName(cmd.name)
      .setDescription(cmd.description);

    for (const opt of cmd.options || []) {
      if (opt.type === 'string') {
        builder.addStringOption((o) => {
          o.setName(opt.name).setDescription(opt.description).setRequired(Boolean(opt.required));
          if (opt.choices) o.addChoices(...opt.choices);
          return o;
        });
      } else if (opt.type === 'integer') {
        builder.addIntegerOption((o) => {
          o.setName(opt.name).setDescription(opt.description).setRequired(Boolean(opt.required));
          if (opt.minValue !== undefined) o.setMinValue(opt.minValue);
          if (opt.maxValue !== undefined) o.setMaxValue(opt.maxValue);
          return o;
        });
      } else if (opt.type === 'role') {
        builder.addRoleOption((o) =>
          o.setName(opt.name).setDescription(opt.description).setRequired(Boolean(opt.required))
        );
      }
    }

    return builder.toJSON();
  });
}
