import { palettes, readable } from './palettes.js';
import { UserError } from '../../core/errors.js';
import { toLatinDigits } from '../../core/text.js';
import { createInvocation } from '../../discord/execute.js';
import type { ComponentHandler, ComponentInvocation, ModuleDeps } from '../../discord/module.js';
import { modalText } from '../../discord/options.js';
import { textModal } from '../../ui/components.js';
import { findRole, requirePublicRole } from '../roles/module.js';
import { affected, checkRoom, current, solid, visible, hex } from './catalog.js';
import { idle, type jobs } from './jobs.js';
import { page, preview, keys } from './page.js';
import type { ColorRepository } from './repository.js';
import type { Plan, State } from './schema.js';
import { appearance, titleColor } from './settings.js';

// Keep matching roles on a repeated selection so members retain their colors.
function replacementTargets(
  guild: ComponentInvocation['guild'],
  state: State,
  key: keyof typeof palettes,
) {
  const keep = new Set<string>(palettes[key]);
  const shown = visible(guild, state.roles);
  for (const entry of shown) if (!entry.owned) keep.delete(entry.hex);
  return state.roles
    .filter((item) => {
      if (!item.owned) return false;
      const entry = shown.find((x) => x.id === item.id);
      return !entry || !keep.delete(entry.hex);
    })
    .map((item) => item.id);
}

export function handlers(
  repo: ColorRepository,
  worker: ModuleDeps['worker'],
  start: ReturnType<typeof jobs>['start'],
): ComponentHandler[] {
  const handler = (action: string, run: ComponentHandler['run']): ComponentHandler => ({
    action,
    command: 'settings',
    run,
  });
  const edit = (key: 'title' | 'ink') =>
    handler(key, async (ctx) => {
      const { app, id, interaction, member, guild, t, config } = ctx;
      const style = appearance(config);
      const value = modalText(interaction);
      const prop = key === 'title' ? 'title' : 'titleColor';
      if (value === null)
        return textModal(interaction.customId, t(`colors.${key}`), {
          value: style[prop],
          maxLength: key === 'title' ? 50 : 7,
          required: key !== 'title',
        });
      if (key === 'ink' && !titleColor.safeParse(value).success)
        throw new UserError('colors.badHex');
      await app.guildConfig.updateModule(guild.id, member.id, 'colors', Number(id), {
        config: { [prop]: value },
      });
      return page(await createInvocation(app, ctx), await repo.get(guild.id));
    });
  function change(
    action: string,
    run: (ctx: ComponentInvocation, s: State) => ReturnType<ComponentHandler['run']>,
  ) {
    return handler(action, (ctx) =>
      repo.serial.run(ctx.guild.id, async () => {
        if (!ctx.config.modules.get('colors')?.enabled) throw new UserError('access.module');
        const state = await current(repo, ctx.guild);
        if (state.stage === 'running') throw new UserError('colors.busy');
        if (Number(ctx.id) !== state.revision) throw new UserError('settings.conflict');
        return run(ctx, state);
      }),
    );
  }
  async function propose(
    ctx: ComponentInvocation,
    state: State,
    set: Plan['set'],
    targets: string[],
  ) {
    const plan: Plan = {
      set,
      targets,
      members: 0,
      serial: state.revision + 1,

      pending: null,
    };
    checkRoom(ctx.guild, ctx.config, state, plan);
    plan.members = await affected(ctx.guild, targets);
    const saved = await repo.save(state, { stage: 'preview', plan, failure: null });
    return preview(ctx, saved, plan, worker);
  }
  const launch = (resume: boolean) =>
    change(resume ? 'resume' : 'confirm', async (ctx, state) => {
      const { guild, app, config } = ctx;
      const { plan } = state;
      if (!plan || state.stage !== (resume ? 'paused' : 'preview'))
        throw new UserError('settings.conflict');
      const needed = checkRoom(guild, config, state, plan);
      if (!resume && plan.set && !plan.targets.length && !needed) {
        const list = visible(guild, state.roles);
        if (palettes[plan.set].every((color, i) => list[i]?.hex === color))
          return page(ctx, await repo.save(state, idle));
      }
      if (!resume && (await affected(guild, plan.targets)) !== plan.members)
        return propose(ctx, state, plan.set, plan.targets);
      const running = await repo.save(state, {
        stage: 'running',
        plan: { ...plan, serial: state.revision + 1 },
        failure: null,
        stop: false,
      });
      start(app, guild);
      return page(ctx, running);
    });
  return [
    handler('page', async (ctx) => page(ctx, await repo.get(ctx.guild.id))),
    edit('title'),
    edit('ink'),
    change('add', async (ctx, state) => {
      const { interaction, guild } = ctx;
      if (!interaction.isRoleSelectMenu() || !interaction.values[0])
        throw new UserError('role.unknown');
      const role = findRole(ctx, interaction.values[0]);
      requirePublicRole(ctx, role);
      if (!solid(role)) throw new UserError('colors.solid');
      if (!readable(hex(role))) throw new UserError('colors.contrast');
      if (
        state.roles.some((r) => r.id === role.id) ||
        visible(guild, state.roles).some((r) => r.hex === hex(role))
      )
        throw new UserError('colors.duplicate');
      return page(
        ctx,
        await repo.save(state, { ...idle, roles: [...state.roles, { id: role.id, owned: false }] }),
      );
    }),
    change('set', async (ctx, state) => {
      const input = ctx.interaction;
      const key = keys.find((k) => input.isStringSelectMenu() && input.values[0] === k);
      if (!key) throw new UserError('settings.conflict');
      return propose(ctx, state, key, replacementTargets(ctx.guild, state, key));
    }),
    change('remove', async (ctx, state) => {
      const value = modalText(ctx.interaction);
      if (value === null)
        return textModal(ctx.interaction.customId, ctx.t('colors.removeNumber'), { maxLength: 3 });
      const number = toLatinDigits(value);
      const item = visible(ctx.guild, state.roles)[Number(number) - 1];
      if (!item || !/^\d+$/.test(number)) throw new UserError('colors.invalid');
      return propose(ctx, state, null, [item.id]);
    }),
    change('all', async (ctx, state) =>
      propose(
        ctx,
        state,
        null,
        state.roles.map((r) => r.id),
      ),
    ),
    launch(false),
    launch(true),
    change('cancel', async (ctx, state) => page(ctx, await repo.save(state, idle))),
    handler('stop', async (ctx) => {
      await repo.stop(ctx.guild.id, Number(ctx.id));
      return page(ctx, await repo.get(ctx.guild.id));
    }),
  ];
}
