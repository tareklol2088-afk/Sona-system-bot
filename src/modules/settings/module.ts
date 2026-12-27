import { z } from 'zod';
import type { ModuleDefinition } from '../../discord/module.js';
import { diagnoseCommand } from './diagnose.js';
import { settingsCommand } from './command.js';
import { settingsComponents } from './handlers.js';
import { auditList, rulesList } from './lists.js';

export { missingPermissions, moduleProblems } from './module-page.js';

export const settingsModule: ModuleDefinition = {
  name: 'settings',
  settings: {
    schema: z.object({}),
    defaults: {},
    version: 1,
    enabledByDefault: true,
    alwaysOn: true,
  },
  fields: [],
  lists: [rulesList, auditList],
  botPermissions: [],
  commands: [settingsCommand, diagnoseCommand],
  components: settingsComponents,
};
