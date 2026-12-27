import { UserError } from '../core/errors.js';
import { translator } from '../core/i18n.js';
import { accessSubject, checkAccess, type AccessCheck } from './access.js';
import type { App, Command, Invocation } from './module.js';
import type { RegisteredCommand } from './registry.js';

export async function createInvocation(
  app: App,
  source: Pick<Invocation, 'guild' | 'member' | 'channel' | 'trigger'>,
): Promise<Invocation> {
  const config = await app.guildConfig.get(source.guild.id);
  const { guild, member, channel, trigger } = source;
  return { app, guild, member, channel, trigger, config, t: translator(config.locale) };
}

export function accessChecks(
  context: Pick<Invocation, 'member' | 'channel' | 'config'>,
  { command, module }: RegisteredCommand,
): AccessCheck[] {
  const config = command.fixedAccess ? { ...context.config, rules: [] } : context.config;
  return checkAccess(command, module.name, config, accessSubject(context.member, context.channel));
}

export function firstFailure(checks: readonly AccessCheck[]): AccessCheck | undefined {
  return checks.find((check) => check.failure);
}

export function hasAccess(context: Invocation, command: string): boolean {
  return !firstFailure(accessChecks(context, findCommand(context.app, command)));
}

/** Throws a UserError that says exactly what is missing. */
export function requireAccess(context: Invocation, registered: RegisteredCommand): void {
  const failure = firstFailure(accessChecks(context, registered))?.failure;
  if (failure) throw new UserError(failure.key, failure.params?.(context.t));
}

/** The message for the user. Unexpected errors are reported and shown as a reference number. */
export function describeError(
  context: Pick<Invocation, 'app' | 't'>,
  error: unknown,
  details: Record<string, unknown>,
): string {
  if (error instanceof UserError) return context.t(error.key, error.params);
  const reference = context.app.errors.report(error, details);
  return context.t('error.unexpected', { reference });
}

export function findCommand(app: App, name: string): RegisteredCommand {
  const registered = app.registry.commands.get(name);
  if (!registered) throw new UserError('command.unknown', { command: name });
  return registered;
}

export function commandChoices(
  app: App,
  typed: string,
  include: (command: Command) => boolean = () => true,
) {
  const query = typed.trim().toLowerCase();
  return [...app.registry.commands.values()]
    .filter(({ command }) => include(command) && command.name.includes(query))
    .map(({ command }) => ({ name: `/${command.name}`, value: command.name }));
}
