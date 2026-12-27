import { z } from 'zod';
import type { ModuleDefinition } from '../../discord/module.js';
import { pingCommand } from './ping.js';

export const infoModule: ModuleDefinition = {
  name: 'info',
  settings: { schema: z.object({}), defaults: {}, version: 1, enabledByDefault: true },
  fields: [],
  botPermissions: [],
  commands: [pingCommand],
  components: [],
};
