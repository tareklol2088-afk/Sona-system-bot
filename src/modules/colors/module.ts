import type { ModuleDefinition, ModuleDeps } from '../../discord/module.js';
import { commands } from './commands.js';
import { handlers } from './handlers.js';
import { jobs } from './jobs.js';
import { cid } from './page.js';
import { ColorRepository } from './repository.js';
import { fields, settings } from './settings.js';

export function createColorsModule(deps: ModuleDeps): ModuleDefinition {
  const repo = new ColorRepository(deps.db);
  const { start, sweep, onStop } = jobs(deps, repo);
  return {
    name: 'colors',
    settings,
    fields,
    botPermissions: ['AttachFiles', 'ManageRoles'],
    pages: [{ label: 'colors.manage', customId: cid('page') }],
    commands: commands(deps, repo),
    components: handlers(repo, deps.worker, start),
    events: {
      async roleDelete(app, role) {
        const guildId = role.guild.id;
        if (!(await app.guildConfig.get(guildId)).modules.get('colors')?.enabled) return;
        await repo.serial.run(guildId, async () => {
          const state = await repo.get(guildId);
          if (state.roles.some((r) => r.id === role.id))
            await repo.save(state, { roles: state.roles.filter((r) => r.id !== role.id) });
        });
      },
    },
    sweep,
    onStop,
  };
}
