import {
  DiscordAPIError,
  Events,
  MessageFlags,
  ModalBuilder,
  RESTJSONErrorCodes,
  type AutocompleteInteraction,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type Client,
  type ClientEvents,
  type Interaction,
  type Message,
  type MessageComponentInteraction,
  type MessageContextMenuCommandInteraction,
  type ModalSubmitInteraction,
} from 'discord.js';
import { UserError } from '../core/errors.js';
import { translate, translator } from '../core/i18n.js';
import { errorNotice } from '../ui/components.js';
import { toMessage, type View } from '../ui/view.js';
import { parseCustomId } from './custom-id.js';
import {
  accessChecks,
  createInvocation,
  describeError,
  findCommand,
  firstFailure,
  requireAccess,
} from './execute.js';
import type { App, BotEvents, CommandSource, Invocation, ModuleEvents } from './module.js';

/** Discord drops an interaction after 3 seconds, so slow work is acknowledged before that. */
const DEFER_AFTER_MS = 1_500;

type CommandInteraction =
  ChatInputCommandInteraction<'cached'> | MessageContextMenuCommandInteraction<'cached'>;
type PanelInteraction = MessageComponentInteraction<'cached'> | ModalSubmitInteraction<'cached'>;

/** Sends every Discord event to the module that owns it. */
export class Router {
  private readonly running = new Set<Promise<void>>();
  private accepting = true;

  constructor(private readonly app: App) {}

  attach(client: Client): void {
    client.on(Events.InteractionCreate, (interaction) =>
      this.track(() => this.onInteraction(interaction), { interaction: interaction.id }),
    );
    client.on(Events.MessageCreate, (message) => {
      if (!message.inGuild() || message.author.bot || message.webhookId) return;
      this.track(() => this.onMessage(message), { message: message.id });
    });
    for (const { events = {} } of this.app.registry.modules) {
      for (const name of Object.keys(events) as (keyof ClientEvents)[]) {
        this.listen(client, name, events);
      }
    }
  }

  private listen<Name extends keyof ClientEvents>(
    client: Client,
    name: Name,
    events: ModuleEvents,
  ): void {
    const handler = events[name];
    if (!handler) return;
    client.on(name, (...args) => this.track(() => handler(this.app, ...args), { event: name }));
  }

  emit<Name extends keyof BotEvents>(name: Name, event: BotEvents[Name]): void {
    for (const { botEvents } of this.app.registry.modules) {
      const handler = botEvents?.[name];
      if (handler) this.track(() => handler(this.app, event), { event: name }, true);
    }
  }

  /** Refuses new events at once, then waits for the running ones. */
  async drain(timeoutMs: number): Promise<void> {
    this.accepting = false;
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<void>((resolve) => (timer = setTimeout(resolve, timeoutMs)));
    await Promise.race([this.finishRunning(), timeout]);
    clearTimeout(timer);
  }

  private async finishRunning(): Promise<void> {
    while (this.running.size > 0) await Promise.all(this.running);
  }

  /** `late`: work that a running event started still counts after new events are refused. */
  private track(work: () => Promise<void>, details: Record<string, unknown>, late = false): void {
    if (!this.accepting && !late) return;
    const promise = work()
      .catch((error: unknown) => {
        if (isExpired(error)) this.app.logger.warn(details, 'interaction expired before the reply');
        else this.app.errors.report(error, details);
      })
      .finally(() => this.running.delete(promise));
    this.running.add(promise);
  }

  private async onMessage(message: Message<true>): Promise<void> {
    for (const module of this.app.registry.modules) await module.onMessage?.(this.app, message);
  }

  private async onInteraction(interaction: Interaction): Promise<void> {
    if (!interaction.guildId && (interaction.isButton() || interaction.isModalSubmit())) {
      await this.onDirect(interaction);
      return;
    }
    if (!interaction.inCachedGuild()) {
      if (interaction.isRepliable()) {
        const notice = toMessage(errorNotice(translate('ar', 'error.notInGuild')));
        await interaction.reply({ ...notice, flags: [notice.flags, MessageFlags.Ephemeral] });
      }
      return;
    }
    if (interaction.isChatInputCommand() || interaction.isMessageContextMenuCommand())
      await this.onCommand(interaction);
    else if (interaction.isAutocomplete()) await this.onAutocomplete(interaction);
    else if (interaction.isMessageComponent() || interaction.isModalSubmit()) {
      await this.onPanel(interaction);
    }
  }

  private async onCommand(interaction: CommandInteraction): Promise<void> {
    const view = await withDefer(
      () => interaction.deferReply({ flags: MessageFlags.Ephemeral }),
      () => this.runCommand(interaction),
    );
    const message = toMessage(view);
    if (interaction.deferred) await interaction.editReply(message);
    else await interaction.reply({ ...message, flags: [message.flags, MessageFlags.Ephemeral] });
  }

  private async runCommand(interaction: CommandInteraction): Promise<View> {
    let t = translator('ar');
    try {
      const context = await createInvocation(this.app, source(interaction));
      t = context.t;
      const view = interaction.isChatInputCommand()
        ? await this.runSlash(context, interaction)
        : await this.runMenu(context, interaction);
      toMessage(view); // a view over the limits must become an error the user sees
      return view;
    } catch (error) {
      const details = { command: interaction.commandName, guildId: interaction.guildId };
      return errorNotice(describeError({ app: this.app, t }, error, details));
    }
  }

  private async runSlash(
    context: Invocation,
    interaction: ChatInputCommandInteraction<'cached'>,
  ): Promise<View> {
    const registered = findCommand(this.app, interaction.commandName);
    requireAccess(context, registered);
    const { options } = interaction;
    const parts = [options.getSubcommandGroup(false), options.getSubcommand(false)];
    this.reportUse(context, [interaction.commandName, ...parts].filter(Boolean).join(' '), 'slash');
    return registered.command.run(context, registered.command.readSlash(interaction));
  }

  private async runMenu(
    context: Invocation,
    interaction: MessageContextMenuCommandInteraction<'cached'>,
  ): Promise<View> {
    const menu = this.app.registry.menus.get(interaction.commandName);
    if (!menu) throw new UserError('command.unknown', { command: interaction.commandName });
    requireAccess(context, findCommand(this.app, menu.command));
    this.reportUse(context, menu.command, 'menu');
    return menu.run(context, interaction.targetMessage);
  }

  private reportUse(
    { guild, member, channel }: Invocation,
    command: string,
    source: CommandSource,
  ): void {
    const place = { guildId: guild.id, channelId: channel.id };
    this.app.emit('commandUsed', { ...place, userId: member.id, command, source });
  }

  private async onDirect(interaction: ButtonInteraction | ModalSubmitInteraction): Promise<void> {
    const parsed = parseCustomId(interaction.customId);
    const handler = parsed && this.app.registry.directComponent(parsed.module, parsed.action);
    if (!handler) throw new Error(`No handler for custom id ${interaction.customId}`);
    const result = await withDefer(
      () => interaction.deferReply(),
      () =>
        handler.run({ app: this.app, interaction, id: parsed.id }).catch((error: unknown) => {
          const context = { app: this.app, t: translator('ar') };
          return errorNotice(describeError(context, error, { customId: interaction.customId }));
        }),
    );
    if (!(result instanceof ModalBuilder)) {
      if (interaction.deferred) await interaction.editReply(toMessage(result));
      else await interaction.reply(toMessage(result));
    } else if (interaction.deferred || interaction.isModalSubmit()) {
      await interaction.editReply(toMessage(errorNotice(translate('ar', 'error.tooSlow'))));
    } else await interaction.showModal(result);
  }

  private async onAutocomplete(interaction: AutocompleteInteraction<'cached'>): Promise<void> {
    const context = await createInvocation(this.app, source(interaction));
    const registered = findCommand(this.app, interaction.commandName);
    // Suggestions can show case reasons, so they need the same access as the command.
    const blocked = firstFailure(accessChecks(context, registered)) !== undefined;
    const focused = interaction.options.getFocused(true);
    const choices = blocked ? [] : await registered.command.autocomplete?.(context, focused);
    await interaction.respond((choices ?? []).slice(0, 25));
  }

  private async onPanel(interaction: PanelInteraction): Promise<void> {
    let t = translator('ar');
    let result: View | ModalBuilder;
    const parsed = parseCustomId(interaction.customId);
    const handler = parsed && this.app.registry.component(parsed.module, parsed.action);
    const isPrivate = handler?.privateAnswer === true;
    try {
      result = await withDefer(
        () =>
          isPrivate
            ? interaction.deferReply({ flags: MessageFlags.Ephemeral })
            : interaction.deferUpdate(),
        async () => {
          const context = await createInvocation(this.app, source(interaction));
          t = context.t;
          if (!handler) throw new Error(`No handler for custom id ${interaction.customId}`);
          if (handler.command) requireAccess(context, findCommand(this.app, handler.command));
          const output = await handler.run({ ...context, interaction, id: parsed.id });
          if (!(output instanceof ModalBuilder)) toMessage(output);
          return output;
        },
      );
      // Discord opens a modal only as the first answer, and the slow-work answer was already sent.
      if (result instanceof ModalBuilder && interaction.deferred) {
        throw new UserError('error.tooSlow');
      }
    } catch (error) {
      if (isExpired(error)) throw error;
      const details = { customId: interaction.customId, guildId: interaction.guildId };
      // A separate reply, so the panel the user was working on stays.
      const notice = toMessage(errorNotice(describeError({ app: this.app, t }, error, details)));
      const flags = [notice.flags, MessageFlags.Ephemeral] as const;
      if (interaction.deferred && isPrivate) await interaction.editReply(notice);
      else if (interaction.deferred) await interaction.followUp({ ...notice, flags });
      else await interaction.reply({ ...notice, flags });
      return;
    }

    if (result instanceof ModalBuilder) {
      if (interaction.isModalSubmit()) throw new Error('A modal cannot open another modal');
      await interaction.showModal(result);
    } else if (interaction.deferred) await interaction.editReply(toMessage(result));
    else if (isPrivate) {
      const message = toMessage(result);
      await interaction.reply({ ...message, flags: [message.flags, MessageFlags.Ephemeral] });
    } else if (interaction.isMessageComponent()) await interaction.update(toMessage(result));
    else if (interaction.isFromMessage()) await interaction.update(toMessage(result));
    else throw new Error('A modal must be opened from a message');
  }
}

function source(interaction: {
  guild: ChatInputCommandInteraction<'cached'>['guild'];
  member: ChatInputCommandInteraction<'cached'>['member'];
  channel: ChatInputCommandInteraction<'cached'>['channel'];
}) {
  if (!interaction.channel) throw new UserError('error.channelHidden');
  return { guild: interaction.guild, member: interaction.member, channel: interaction.channel };
}

/** Runs `work`, and acknowledges the interaction if it takes too long. */
async function withDefer<T>(defer: () => Promise<unknown>, work: () => Promise<T>): Promise<T> {
  let deferring: Promise<{ error?: unknown }> | undefined;
  const timer = setTimeout(() => {
    deferring = defer().then(
      () => ({}),
      (error: unknown) => ({ error }),
    );
  }, DEFER_AFTER_MS);
  const [outcome] = await Promise.allSettled([work()]);
  clearTimeout(timer);
  // The reply must not start before Discord has accepted the acknowledgement.
  const deferred = await deferring;
  if (deferred?.error) throw deferred.error;
  if (outcome.status === 'rejected') throw outcome.reason;
  return outcome.value;
}

function isExpired(error: unknown): boolean {
  return error instanceof DiscordAPIError && error.code === RESTJSONErrorCodes.UnknownInteraction;
}
