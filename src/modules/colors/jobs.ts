import { randomBytes } from 'node:crypto';
import type { Guild } from 'discord.js';
import { Background } from '../../core/background.js';
import { UserError } from '../../core/errors.js';
import type { GuildConfig } from '../../core/guild-config/types.js';
import { translator } from '../../core/i18n.js';
import type { App, ModuleDeps } from '../../discord/module.js';
import {
  createPublicRole,
  deletePublicRole,
  placeBelowBot,
  publicRoleProblem,
  rolesLeft,
} from '../roles/module.js';
import { checkPower, current, hex, lookup, solid, visible } from './catalog.js';
import type { ColorRepository } from './repository.js';
import { palettes } from './palettes.js';
import type { Plan, State } from './schema.js';

export const idle = { stage: 'idle', plan: null, stop: false, failure: null } as const;

export function jobs({ client }: ModuleDeps, repo: ColorRepository) {
  const workers = new Map<string, Background>();
  let closing = false;

  async function make(
    guild: Guild,
    state: State,
    plan: Plan,
    config: GuildConfig,
    slot: number,
    color: string,
  ) {
    const t = translator(config.locale);
    const pending = plan.pending ?? {
      name: t('colors.role', { number: slot + 1, tag: randomBytes(9).toString('base64url') }),
      hex: color,
    };
    // Record the intended name before POST. A crash can lose the response after Discord created it.
    if (!plan.pending) state = await repo.save(state, { plan: { ...plan, pending } });
    // Only this attempt knows the random suffix until Discord creates the role.
    const matches = guild.roles.cache.filter((role) => role.name === pending.name);
    const existing = matches.first();
    if (
      matches.size > 1 ||
      (existing &&
        (!plan.pending ||
          existing.permissions.bitfield !== 0n ||
          hex(existing) !== pending.hex ||
          !solid(existing) ||
          existing.managed ||
          state.roles.some((r) => r.id === existing.id)))
    )
      throw new UserError('colors.uncertain');
    if (!existing && !rolesLeft(guild)) throw new UserError('colors.capacity');
    const role =
      existing ??
      (await createPublicRole(
        guild,
        { name: pending.name, color: Number('0x' + pending.hex.slice(1)) },
        t('colors.reason'),
      ));
    await repo.save(state, {
      roles: [...state.roles, { id: role.id, owned: true }],
      plan: { ...plan, pending: null },
    });
  }

  async function step(guild: Guild, config: GuildConfig) {
    const state = await current(repo, guild);
    const { plan, roles } = state;
    if (!plan || state.stage !== 'running') return false;
    if (state.stop) {
      await repo.save(state, { stage: 'paused', stop: false });
      return false;
    }
    const remove = roles.find((r) => plan.targets.includes(r.id));
    if (remove) {
      if (remove.owned) {
        checkPower(guild);
        const role = lookup(guild, remove.id);
        if (role) {
          const problem = publicRoleProblem(role, config);
          if (problem) throw problem;
          await deletePublicRole(guild, remove.id, translator(config.locale)('colors.reason'));
        }
      }
      await repo.save(state, { roles: roles.filter((r) => r.id !== remove.id) });
      return true;
    }
    if (plan.set) {
      checkPower(guild);
      const set: readonly string[] = palettes[plan.set];
      const list = visible(guild, roles);
      const slot = plan.pending
        ? set.indexOf(plan.pending.hex)
        : set.findIndex((h) => !list.some((x) => x.hex === h));
      if (slot >= 0) {
        const color = set[slot];
        if (!color) throw new Error('Unknown palette slot');
        await make(guild, state, plan, config, slot, color);
        return true;
      }
      const order = (id: string) => {
        const index = set.findIndex((h) => list.some((x) => x.id === id && x.hex === h));
        return index < 0 ? set.length : index;
      };
      const sorted = roles.toSorted((a, b) => order(a.id) - order(b.id));
      const owned = sorted.filter((r) => r.owned).map((r) => r.id);
      for (const id of owned) {
        const role = lookup(guild, id);
        if (!role || publicRoleProblem(role, config)) throw new UserError('colors.permission');
      }
      if (owned.length) await placeBelowBot(guild, owned);
      await repo.save(state, { ...idle, roles: sorted });
    } else await repo.save(state, idle);
    return false;
  }

  async function run(app: App, guild: Guild) {
    while (!closing && guild.available) {
      const config = await app.guildConfig.get(guild.id);
      if (!config.modules.get('colors')?.enabled) return;
      const more = await repo.serial.run(guild.id, async () => {
        try {
          return await step(guild, config);
        } catch (error) {
          if (closing) throw error;
          const state = await repo.get(guild.id);
          const key = error instanceof UserError ? error.key : null;
          const failure =
            key === 'colors.capacity'
              ? 'capacity'
              : key === 'colors.uncertain'
                ? 'uncertain'
                : key === 'discord.forbidden' ||
                    key === 'colors.permission' ||
                    key === 'role.tooHigh'
                  ? 'permission'
                  : 'discord';
          if (state.stage === 'running')
            await repo.save(state, { stage: 'paused', failure, stop: false });
          if (!key) throw error;
          return false;
        }
      });
      if (!more) return;
    }
  }
  function start(app: App, guild: Guild) {
    if (closing || workers.has(guild.id)) return;
    const work = new Background(
      async () => {
        try {
          await run(app, guild);
        } finally {
          workers.delete(guild.id);
        }
      },
      (error) => app.errors.report(error, { guildId: guild.id, module: 'colors' }),
    );
    workers.set(guild.id, work);
    work.start();
  }
  async function sweep(app: App) {
    for (const { id } of await repo.active()) {
      const guild = client.guilds.cache.get(id);
      if (guild) start(app, guild);
    }
  }
  async function onStop() {
    closing = true;
    await Promise.all([...workers.values()].map((w) => w.idle()));
  }
  return { start, sweep, onStop };
}
