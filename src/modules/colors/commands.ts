import { UserError } from '../../core/errors.js';
import { toLatinDigits } from '../../core/text.js';
import {
  noInput,
  parseNoInput,
  type Command,
  type Invocation,
  type ModuleDeps,
  type NoInput,
} from '../../discord/module.js';
import { describe } from '../../discord/slash.js';
import { refusal } from '../../discord/errors.js';
import { panel, addCard, successNotice } from '../../ui/components.js';
import { publicRoleProblem, requireFree, changeRoles } from '../roles/module.js';
import { current, visible, lookup, checkPower } from './catalog.js';
import { appearance } from './settings.js';
import type { ColorRepository } from './repository.js';

export function commands({ db, worker }: ModuleDeps, repo: ColorRepository) {
  const cache = new Map<string, { key: string; picture: Promise<Buffer> }>();
  const show: Command<NoInput> = {
    name: 'colors',
    description: 'command.colors',
    readSlash: noInput,
    botPermissions: ['AttachFiles'],
    text: { aliases: ['الوان'], parse: parseNoInput },
    async run({ guild, config, t }) {
      const state = await repo.get(guild.id);
      const colors = visible(guild, state.roles).map((x) => x.hex);
      if (!colors.length) throw new UserError('colors.empty');
      const style = appearance(config);
      const input = {
        title: style.title || t('module.colors.name'),
        titleColor: style.titleColor,
        shape: style.shape,
        transparent: style.background === 'clear',
        colors,
      };
      const key = JSON.stringify(input);
      let entry = cache.get(guild.id);
      if (!entry || entry.key !== key) {
        if (cache.size >= 64) cache.delete(cache.keys().next().value ?? '');
        entry = { key, picture: worker.run('colorsCard', input) };
        cache.set(guild.id, entry);
      }
      const box = panel();
      try {
        const file = addCard(box, 'colors.png', await entry.picture);
        box.addTextDisplayComponents((d) => d.setContent(t('colors.help')));
        return { components: [box], files: [file] };
      } catch (error) {
        if (cache.get(guild.id) === entry) cache.delete(guild.id);
        throw error;
      }
    },
  };
  const pick = async ({ member, guild, config, t }: Invocation, number: number) => {
    const state = await current(repo, guild);
    if (state.stage === 'running') throw new UserError('colors.busy');
    const colors = visible(guild, state.roles);
    const target = colors[number - 1]?.role;
    if (number !== 0 && !target)
      throw new UserError(colors.length ? 'colors.invalid' : 'colors.empty');
    checkPower(guild);
    const fresh = await guild.members
      .fetch({ user: member.id, force: true, cache: false })
      .catch((e: unknown) => {
        throw refusal(e);
      });
    const held = fresh.roles.cache;
    const remove = state.roles
      .filter((r) => r.id !== target?.id && held.has(r.id))
      .map((r) => r.id);
    if (!target && !remove.length) return successNotice(t('colors.none'));
    for (const id of [...remove, ...(target ? [target.id] : [])]) {
      const role = lookup(guild, id);
      if (!role) throw new UserError('colors.invalid');
      const issue = publicRoleProblem(role, config);
      if (issue) throw issue;
    }
    await requireFree(db, fresh);
    await changeRoles(fresh, { add: target ? [target.id] : [], remove }, t('colors.reason'));
    if (!target) return successNotice(t('colors.cleared'));
    const hidden = held.some(
      (r) =>
        !remove.includes(r.id) && r.colors.primaryColor !== 0 && r.comparePositionTo(target) > 0,
    );
    return successNotice(
      t('colors.chosen', { number }) + (hidden ? '\n' + t('colors.hidden') : ''),
    );
  };
  const choose: Command<{ number: number }> = {
    name: 'color',
    description: 'command.color',
    botPermissions: ['ManageRoles'],
    addOptions(builder) {
      builder.addIntegerOption((o) =>
        describe(o.setName('number'), 'option.colorNumber').setRequired(true).setMinValue(0),
      );
    },
    readSlash: ({ options }) => ({ number: options.getInteger('number', true) }),
    text: {
      aliases: ['لون'],
      strict: true,
      parse(args) {
        const digits = toLatinDigits(args);
        return /^\d+$/.test(digits) ? { number: Number(digits) } : null;
      },
    },
    async run(ctx, n) {
      if ((await repo.get(ctx.guild.id)).stage === 'running') throw new UserError('colors.busy');
      return repo.serial.run(ctx.guild.id, () => pick(ctx, n.number));
    },
  };
  return [show, choose];
}
