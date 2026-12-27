import { Client, GatewayIntentBits, Partials, WebhookClient, type ClientOptions } from 'discord.js';
import { panel } from '../ui/components.js';
import { toMessage } from '../ui/view.js';

export function createClient(overrides: Partial<ClientOptions> = {}): Client {
  return new Client({
    intents: [
      GatewayIntentBits.Guilds,
      // Privileged. Turn on Server Members Intent in the Developer Portal.
      GatewayIntentBits.GuildMembers,
      GatewayIntentBits.GuildModeration, // audit log entries
      GatewayIntentBits.GuildVoiceStates,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.GuildMessageReactions,
      // Privileged. Arabic aliases need to read the message text.
      GatewayIntentBits.MessageContent,
    ],
    // Without these, discord.js drops events about messages and members it has not seen since the
    // start, such as the deletion of yesterday's message.
    partials: [Partials.Message, Partials.Reaction, Partials.User, Partials.GuildMember],
    // Mentions inside Components V2 text ping people, so each message must opt in.
    allowedMentions: { parse: [], repliedUser: false },
    ...overrides,
  });
}

export function webhookAlert(
  url: string,
  rest: ClientOptions['rest'],
): (text: string) => Promise<void> {
  const webhook = new WebhookClient({ url }, { allowedMentions: { parse: [] }, rest });
  return async (text) => {
    const message = toMessage({ components: [panel(text)] });
    await webhook.send({ ...message, withComponents: true });
  };
}
