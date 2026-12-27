import { customId } from '../../discord/custom-id.js';
import { createInvocation } from '../../discord/execute.js';
import type { ComponentHandler, Invocation } from '../../discord/module.js';
import { modalText } from '../../discord/options.js';
import { button, panel, row, textModal } from '../../ui/components.js';
import type { View } from '../../ui/view.js';
import { exampleState, TITLE_MAX } from './settings.js';

export const TITLE_PAGE = customId('example', 'page');

function titlePage({ config, t }: Invocation): View {
  const { title, revision } = exampleState(config);
  const container = panel(`### ${t('example.title')}`, title || t('settings.none'));
  container.addActionRowComponents(
    row(
      button(customId('example', 'title', `${revision}`), t('example.edit')),
      button(customId('settings', 'open', 'module.example'), t('settings.back')),
    ),
  );
  return { components: [container] };
}

/** A setting that is not one of the kinds in `SettingField`, such as a long text. */
export const titlePageComponents: ComponentHandler[] = [
  { action: 'page', command: 'settings', run: async (context) => titlePage(context) },
  {
    action: 'title',
    command: 'settings',
    async run(context) {
      const { app, config, guild, id, interaction, member, t } = context;
      const title = modalText(interaction);
      if (title === null) {
        return textModal(interaction.customId, t('example.title'), {
          value: exampleState(config).title,
          required: false,
          maxLength: TITLE_MAX,
        });
      }
      // The revision comes from the page, so an outdated page cannot overwrite a newer change.
      await app.guildConfig.updateModule(guild.id, member.id, 'example', Number(id), {
        config: { title },
      });
      return titlePage(await createInvocation(app, context));
    },
  },
];
