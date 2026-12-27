import type { MessageKey, MessageParams } from './i18n.js';

/** A problem the user can fix. The message is shown as is, and nothing is logged as an error. */
export class UserError extends Error {
  constructor(
    readonly key: MessageKey,
    readonly params: MessageParams = {},
  ) {
    super(key);
    this.name = 'UserError';
  }
}
