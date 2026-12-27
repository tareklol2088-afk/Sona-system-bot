import type { z } from 'zod';
import { UserError } from '../core/errors.js';
import type { ModulePatch } from '../core/guild-config/service.js';
import { toLatinDigits } from '../core/text.js';
import { isHarmless, requireWritable } from './access.js';
import type { Invocation, ModuleDefinition, SettingField } from './module.js';

/** Someone who changes settings, in Discord or on the website. */
export type Editor = Pick<Invocation, 'app' | 'guild' | 'member' | 'config' | 't'>;

/** Rows of a module that the website shows and edits, besides its settings. */
export interface DataList {
  name: string;
  /** `cursor` asks for the page after the one that ended with it. */
  read(editor: Editor, cursor: string | null): Promise<unknown>;
  actions?: Readonly<Record<string, (editor: Editor, input: unknown) => Promise<void>>>;
}

/** An action whose input comes from a browser, so nothing in it is trusted. */
export const listAction =
  <Input>(schema: z.ZodType<Input>, run: (editor: Editor, input: Input) => Promise<unknown>) =>
  async (editor: Editor, input: unknown): Promise<void> => {
    const parsed = schema.safeParse(input);
    if (!parsed.success) throw new UserError('web.invalid');
    await run(editor, parsed.data);
  };

/** For rows outside the settings, which would otherwise change without a trace. */
export function recordEdit(
  { app, guild, member }: Editor,
  subject: string,
  change: { before?: unknown; after?: unknown },
): Promise<void> {
  const { before = null, after = null } = change;
  return app.guildConfig.record({ guildId: guild.id, actorId: member.id, subject, before, after });
}

export function requireUnique(ids: readonly string[]): void {
  if (new Set(ids).size !== ids.length) throw new UserError('web.invalid');
}

/** Refuses a setting that would hand out more than the editor has. */
export function requirePower({ member, t }: Editor, { requires }: SettingField): void {
  if (!requires || member.permissions.has(requires)) return;
  throw new UserError('settings.needPermission', { permission: t(`permission.${requires}`) });
}

const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((one) => typeof one === 'string');

/** Returns the value as it is stored. Throws a UserError if this editor may not choose it. */
export function readField(
  editor: Editor,
  field: SettingField,
  value: unknown,
): number | string | string[] {
  requirePower(editor, field);
  switch (field.kind) {
    case 'integer':
      return readInteger(field, value);
    case 'choice': {
      const chosen = field.many ? value : [value];
      const known = field.options.map((option) => option.value);
      if (!isStrings(chosen) || !chosen.every((one) => known.includes(one))) break;
      return field.many ? [...new Set(chosen)] : (chosen[0] ?? '');
    }
    case 'lines':
      if (isStrings(value)) return readLines(field, value);
      break;
    case 'channels':
      if (isStrings(value)) return readChannels(editor, field, value);
      break;
    case 'roles':
      if (isStrings(value)) return readRoles(editor, field, value);
      break;
  }
  throw new UserError('web.invalid');
}

/** The IDs that still exist. One that was deleted meanwhile must not block the others. */
function existing(ids: readonly string[], cache: { has(id: string): boolean }, max: number) {
  const found = [...new Set(ids)].filter((id) => cache.has(id));
  if (found.length > max) throw new UserError('web.invalid');
  return found;
}

function readChannels(
  { guild }: Editor,
  { max, writable }: { max: number; writable?: boolean },
  value: readonly string[],
): string[] {
  const ids = existing(value, guild.channels.cache, max);
  if (writable) for (const id of ids) requireWritable(guild, id);
  return ids;
}

function readRoles(
  { guild }: Editor,
  { max, harmless }: { max: number; harmless?: boolean },
  value: readonly string[],
): string[] {
  const ids = existing(value, guild.roles.cache, max);
  const unsafe = harmless
    ? ids.find((id) => {
        const role = guild.roles.cache.get(id);
        return !role || !isHarmless(role);
      })
    : undefined;
  if (unsafe) throw new UserError('settings.roles.unsafe', { role: `<@&${unsafe}>` });
  return ids;
}

function readInteger({ min, max }: { min: number; max: number }, input: unknown): number {
  const text = toLatinDigits(String(input)).trim();
  const value = /^\d{1,9}$/.test(text) ? Number(text) : NaN;
  if (!(value >= min && value <= max)) {
    throw new UserError('settings.integer.invalid', { min, max });
  }
  return value;
}

function readLines(
  limit: { maxLines: number; maxLength: number },
  input: readonly string[],
): string[] {
  const unique = [...new Set(input.map((line) => line.trim()).filter(Boolean))];
  if (unique.length > limit.maxLines || unique.some((line) => line.length > limit.maxLength)) {
    throw new UserError('settings.lines.invalid', {
      lines: limit.maxLines,
      length: limit.maxLength,
    });
  }
  return unique;
}

/** Checks and saves what someone changed in the settings of one module. */
export async function saveModulePatch(
  editor: Editor,
  module: ModuleDefinition,
  revision: number,
  { enabled, config = {} }: ModulePatch,
): Promise<void> {
  const { app, guild, member } = editor;
  const state = editor.config.modules.get(module.name);
  if (!state) throw new Error(`No settings for module ${module.name}`);
  if (module.settings.alwaysOn && enabled === false) throw new UserError('web.invalid');
  const patch = Object.fromEntries(
    Object.entries(config).map(([key, value]) => {
      if (!Object.hasOwn(state.config, key)) throw new UserError('web.invalid');
      const field = module.fields.find((one) => one.key === key);
      return [key, field ? readField(editor, field, value) : value];
    }),
  );
  const next = module.settings.schema.safeParse({ ...state.config, ...patch });
  if (!next.success) throw new UserError('web.invalid');
  module.checkConfig?.(editor, next.data);
  await app.guildConfig.updateModule(guild.id, member.id, module.name, revision, {
    ...(enabled !== undefined && { enabled }),
    config: patch,
  });
}
