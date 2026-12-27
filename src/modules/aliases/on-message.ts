import { PermissionFlagsBits, RESTJSONErrorCodes, type Message } from 'discord.js';
import type { AliasEntry } from '../../core/guild-config/types.js';
import { hasCode } from '../../discord/errors.js';
import {
  accessChecks,
  createInvocation,
  describeError,
  firstFailure,
} from '../../discord/execute.js';
import type { App, Command, Invocation } from '../../discord/module.js';
import type { RegisteredCommand } from '../../discord/registry.js';
import { readTextOptions, takeWord, usageLines } from '../../discord/text-options.js';
import { errorNotice } from '../../ui/components.js';
import { toMessage, type View } from '../../ui/view.js';
import { matchAlias } from './grammar.js';
import { aliasState } from './settings.js';

const SWEEP_AT = 5_000;
const BRIEF_MS = 5_000;

/** Last use per member, in memory: losing it on a restart is harmless. */
class Cooldowns {
  private readonly lastUse = new Map<string, number>();

  /** Returns false if the member must still wait. */
  tryUse(key: string, seconds: number): boolean {
    const now = Date.now();
    if (now - (this.lastUse.get(key) ?? 0) < seconds * 1_000) return false;
    if (this.lastUse.size >= SWEEP_AT) this.lastUse.clear();
    this.lastUse.set(key, now);
    return true;
  }
}

interface TextRequest extends RegisteredCommand {
  args: string;
  /** Without the prefix it may be normal talk, so the bot is silent unless everything fits. */
  source: 'prefix' | 'alias';
}

export function textCommands() {
  const cooldowns = new Cooldowns();
  return (app: App, message: Message<true>) => onMessage(app, message, cooldowns);
}

/** Finds `!ban …`, `!بان …` and `بان …`. */
function findRequest(
  app: App,
  content: string,
  prefix: string,
  aliases: ReadonlyMap<string, AliasEntry>,
): TextRequest | null {
  const prefixed = content.startsWith(prefix);
  const text = prefixed ? content.slice(prefix.length) : content;
  if (prefixed) {
    if (/^\s/.test(text)) return null;
    const [word, args] = takeWord(text);
    const named = app.registry.commands.get(word.toLowerCase());
    if (named) return { ...named, args, source: 'prefix' };
  }
  const match = matchAlias(text, aliases);
  const registered = match && app.registry.commands.get(match.entry.command);
  if (!registered) return null;
  if (!prefixed && !registered.command.text?.parse(match.args)) return null;
  return { ...registered, args: match.args, source: prefixed ? 'prefix' : 'alias' };
}

/** What the command gets, or null if the text does not fit it. */
async function readInput(command: Command, message: Message<true>, args: string) {
  const input = command.text?.parse(args);
  if (input) return { input };
  if (command.text?.strict) return null;
  const options = await readTextOptions(command, message, args);
  return options && { input: command.readSlash(options) };
}

async function onMessage(app: App, message: Message<true>, cooldowns: Cooldowns): Promise<void> {
  if (!message.content || !message.member) return;
  const { guild, member, channel } = message;

  const config = await app.guildConfig.get(guild.id);
  const { enabled, prefix, ignoredChannels, cooldownSeconds } = aliasState(config);
  if (!enabled) return;
  const request = findRequest(app, message.content, prefix, config.aliases);
  if (!request) return;

  const channelIds = [channel.id, channel.parentId, channel.parent?.parentId];
  if (ignoredChannels.some((id) => channelIds.includes(id))) return;

  const context = await createInvocation(app, { guild, member, channel, trigger: message });
  const failure = firstFailure(accessChecks(context, request));
  if (failure && failure.name !== 'bot') return;
  const me = guild.members.me;
  if (!me || !channel.permissionsFor(me).has(replyPermissions(channel.isThread()))) return;
  if (!cooldowns.tryUse(`${guild.id}:${member.id}`, cooldownSeconds)) return;

  const view = failure?.failure
    ? errorNotice(context.t(failure.failure.key, failure.failure.params?.(context.t)))
    : await runRequest(context, message, request, prefix);
  const answer = await message.reply({ ...toMessage(view), failIfNotExists: false });
  if (view.brief) removeLater(app, answer);
}

async function runRequest(
  context: Invocation,
  message: Message<true>,
  { command, args, source }: TextRequest,
  prefix: string,
): Promise<View> {
  const { app, guild, member, channel, t } = context;
  try {
    const read = await readInput(command, message, args);
    if (!read) {
      return errorNotice(`${t('prefix.usage')}\n${usageLines(command, prefix).join('\n')}`);
    }
    const place = { guildId: guild.id, channelId: channel.id };
    app.emit('commandUsed', { ...place, userId: member.id, command: command.name, source });
    const view = await command.run(context, read.input);
    toMessage(view);
    return view;
  } catch (error) {
    const details = { command: command.name, source, guildId: guild.id };
    return errorNotice(describeError(context, error, details));
  }
}

function removeLater(app: App, answer: Message<true>): void {
  setTimeout(() => {
    if (!answer.client.isReady()) return;
    answer.delete().catch((error: unknown) => {
      if (!hasCode(error, RESTJSONErrorCodes.UnknownMessage)) {
        app.errors.report(error, { guildId: answer.guildId, step: 'removing a brief answer' });
      }
    });
  }, BRIEF_MS).unref();
}

const replyPermissions = (isThread: boolean) => [
  isThread ? PermissionFlagsBits.SendMessagesInThreads : PermissionFlagsBits.SendMessages,
  PermissionFlagsBits.ReadMessageHistory, // Discord rejects a reply without it
];
