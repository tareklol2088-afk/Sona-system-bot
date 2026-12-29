import { ButtonStyle, RoleSelectMenuBuilder, StringSelectMenuBuilder } from 'discord.js';
import { customId } from '../../discord/custom-id.js';
import type { Invocation, ModuleDeps } from '../../discord/module.js';
import { button, row, panel, addCard } from '../../ui/components.js';
import type { View } from '../../ui/view.js';
import { rolesLeft } from '../roles/module.js';
import { checkRoom, visible } from './catalog.js';
import { palettes } from './palettes.js';
import type { Plan, State } from './schema.js';
import { appearance } from './settings.js';

export const cid = (action: string, id?: number) => customId('colors', action, id);
export const keys = Object.keys(palettes) as (keyof typeof palettes)[];
export function page({ guild, t, config }: Invocation, state: State): View {
  const { roles, plan, stage, revision } = state;
  const list = visible(guild, roles);
  const box = panel(
    '### ' + t('colors.manage'),
    t('colors.count', { count: list.length, free: rolesLeft(guild) }),
  );
  const back = button(customId('settings', 'open', 'module.colors'), t('settings.back'));
  if (plan && (stage === 'running' || stage === 'paused')) {
    const set: readonly string[] = plan.set ? palettes[plan.set] : [];
    box.addTextDisplayComponents((d) =>
      d.setContent(
        [
          t(stage === 'paused' ? 'colors.paused' : 'colors.running'),
          t('colors.progress', {
            removed: plan.targets.filter((id) => !roles.some((x) => x.id === id)).length,
            total: plan.targets.length,
            ready: set.filter((h) => list.some((x) => x.hex === h)).length,
            size: set.length,
          }),
          state.stop ? t('colors.stopping') : '',
          state.failure
            ? t(`colors.${state.failure === 'uncertain' ? 'discord' : state.failure}`)
            : '',
        ]
          .filter(Boolean)
          .join('\n'),
      ),
    );
    box.addActionRowComponents(
      row(
        button(cid('page'), t('colors.refresh')),
        ...(stage === 'paused'
          ? [
              button(cid('resume', revision), t('colors.resume')),
              button(cid('cancel', revision), t('colors.cancel')),
            ]
          : [button(cid('stop', plan.serial), t('colors.stop')).setDisabled(state.stop)]),
        back,
      ),
    );
  } else {
    const style = appearance(config);
    box.addActionRowComponents(
      row(
        new StringSelectMenuBuilder()
          .setCustomId(cid('set', revision))
          .setPlaceholder(t('colors.pick'))
          .addOptions(keys.map((key) => ({ value: key, label: t(`colors.set.${key}`) }))),
      ),
      row(
        new RoleSelectMenuBuilder()
          .setCustomId(cid('add', revision))
          .setPlaceholder(t('colors.add')),
      ),
      row(
        button(cid('title', style.revision), t('colors.title')),
        button(cid('ink', style.revision), t('colors.ink')),
      ),
      row(
        button(cid('remove', revision), t('colors.remove')).setDisabled(!list.length),
        button(cid('all', revision), t('colors.all'), ButtonStyle.Danger).setDisabled(
          !roles.length,
        ),
        back,
      ),
    );
  }
  return { components: [box] };
}

export async function preview(
  { guild, config, t }: Invocation,
  state: State,
  plan: Plan,
  worker: ModuleDeps['worker'],
): Promise<View> {
  const needed = checkRoom(guild, config, state, plan);
  const single = visible(guild, state.roles).findIndex((r) => r.id === plan.targets[0]);
  const title = plan.set
    ? t(`colors.set.${plan.set}`)
    : plan.targets.length === 1 && single >= 0
      ? t('colors.one', { number: single + 1, role: '<@&' + plan.targets[0] + '>' })
      : t('colors.all');
  const box = panel(
    '### ' + title,
    t('colors.review', { count: plan.targets.length, members: plan.members }),
    plan.set ? t('colors.replace', { count: needed }) : t('colors.keep'),
  );
  const files = [];
  if (plan.set) {
    const style = appearance(config);
    const data = await worker.run('colorsCard', {
      colors: palettes[plan.set],
      title: style.title || title,
      titleColor: style.titleColor,
      shape: style.shape,
      transparent: style.background === 'clear',
    });
    files.push(addCard(box, 'colors.png', data));
  }
  box.addActionRowComponents(
    row(
      button(cid('confirm', state.revision), t('colors.confirm'), ButtonStyle.Primary),
      button(cid('cancel', state.revision), t('colors.cancel')),
    ),
  );
  return { components: [box], files };
}
