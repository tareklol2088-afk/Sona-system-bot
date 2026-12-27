import { noInput, type Command, type NoInput } from '../../discord/module.js';
import { homePage } from './pages.js';

export const settingsCommand: Command<NoInput> = {
  name: 'settings',
  description: 'command.settings',
  permission: 'ManageGuild',
  fixedAccess: true,
  readSlash: noInput,
  run: async (context) => homePage(context),
};
