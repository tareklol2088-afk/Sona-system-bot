import type { ModuleDefinition, ModuleDeps } from '../discord/module.js';
import { createAliasesModule } from './aliases/module.js';
import { createColorsModule } from './colors/module.js';
import { createExampleModule } from './example/module.js';
import { infoModule } from './info/module.js';
import { settingsModule } from './settings/module.js';

/** Adding a module means adding one line here. */
export const createModules = (deps: ModuleDeps): ModuleDefinition[] => [
  settingsModule,
  createAliasesModule(),
  infoModule,
  createExampleModule(deps),
  createColorsModule(deps),
];
