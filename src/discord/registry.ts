import type { AliasEntry, ModuleSettings } from '../core/guild-config/types.js';
import { translate } from '../core/i18n.js';
import { normalizeArabic } from '../core/text.js';
import type {
  Command,
  ComponentHandler,
  DirectHandler,
  MessageMenu,
  ModuleDefinition,
} from './module.js';

export interface RegisteredCommand {
  command: Command;
  module: ModuleDefinition;
}

/** Everything the modules declare, indexed by name. Fails at startup if two of them clash. */
export class Registry {
  readonly commands = new Map<string, RegisteredCommand>();
  /** By the name that Discord sends, which is the Arabic one. */
  readonly menus = new Map<string, MessageMenu>();
  readonly builtInAliases: AliasEntry[] = [];
  private readonly components = new Map<string, ComponentHandler>();
  private readonly directComponents = new Map<string, DirectHandler>();

  constructor(readonly modules: readonly ModuleDefinition[]) {
    for (const module of modules) {
      for (const command of module.commands) {
        this.addUnique(this.commands, command.name, { command, module });
        for (const alias of command.text?.aliases ?? []) this.addAlias(alias, command.name);
        for (const [alias, args] of Object.entries(command.text?.presets ?? {})) {
          this.addAlias(alias, command.name, args);
        }
      }
      for (const menu of module.menus ?? []) {
        this.addUnique(this.menus, translate('ar', menu.name), menu);
      }
      for (const handler of module.components) {
        this.addUnique(this.components, `${module.name}:${handler.action}`, handler);
      }
      for (const handler of module.directComponents ?? []) {
        this.addUnique(this.directComponents, `${module.name}:${handler.action}`, handler);
      }
    }
  }

  component(module: string, action: string): ComponentHandler | undefined {
    return this.components.get(`${module}:${action}`);
  }

  directComponent(module: string, action: string): DirectHandler | undefined {
    return this.directComponents.get(`${module}:${action}`);
  }

  module(name: string): ModuleDefinition | undefined {
    return this.modules.find((module) => module.name === name);
  }

  moduleSettings(): Map<string, ModuleSettings> {
    return new Map(this.modules.map((module) => [module.name, module.settings]));
  }

  private addAlias(text: string, command: string, presetArgs = ''): void {
    const alias = normalizeArabic(text);
    if (this.builtInAliases.some((entry) => entry.alias === alias)) {
      throw new Error(`Alias "${alias}" is declared twice`);
    }
    this.builtInAliases.push({ alias, command, presetArgs });
  }

  private addUnique<T>(map: Map<string, T>, key: string, value: T): void {
    if (map.has(key)) throw new Error(`"${key}" is declared twice`);
    map.set(key, value);
  }
}
