import {
  noInput,
  parseNoInput,
  type Command,
  type Invocation,
  type ModuleDefinition,
  type ModuleDeps,
  type NoInput,
} from '../../discord/module.js';
import { customId } from '../../discord/custom-id.js';
import { addCard, button, panel, row } from '../../ui/components.js';
import type { View } from '../../ui/view.js';
import { ExampleRepository } from './repository.js';
import { exampleSettings, exampleState } from './settings.js';
import { TITLE_PAGE, titlePageComponents } from './title-page.js';

/** A small module that shows every part: settings, a table, a command, a button and a picture. */
export function createExampleModule({ db, worker }: ModuleDeps): ModuleDefinition {
  const repository = new ExampleRepository(db);

  const show = async ({ guild, config, t }: Invocation): Promise<View> => {
    const title = exampleState(config).title || t('module.example.name');
    const card = await worker.run('exampleCard', {
      title,
      count: await repository.count(guild.id),
    });
    const container = panel(`### ${title}`);
    const file = addCard(container, 'example.png', card);
    container.addActionRowComponents(row(button(customId('example', 'add'), t('example.add'))));
    return { components: [container], files: [file] };
  };

  const exampleCommand: Command<NoInput> = {
    name: 'example',
    description: 'command.example',
    readSlash: noInput,
    text: { aliases: ['مثال'], parse: parseNoInput },
    run: show,
  };

  return {
    name: 'example',
    settings: exampleSettings,
    fields: [],
    pages: [{ label: 'example.title', customId: TITLE_PAGE }],
    botPermissions: ['AttachFiles'],
    commands: [exampleCommand],
    components: [
      {
        action: 'add',
        command: 'example',
        async run(context) {
          await repository.add(context.guild.id);
          return show(context);
        },
      },
      ...titlePageComponents,
    ],
  };
}
