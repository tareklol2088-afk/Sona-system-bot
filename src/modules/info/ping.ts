import { noInput, parseNoInput, type Command, type NoInput } from '../../discord/module.js';
import { panel } from '../../ui/components.js';

export const pingCommand: Command<NoInput> = {
  name: 'ping',
  description: 'command.ping',
  readSlash: noInput,
  text: { aliases: ['بنج'], parse: parseNoInput },
  async run({ app, guild, t }) {
    const { client } = guild;
    const body = t('ping.body', {
      // The gateway reports -1 until its first heartbeat.
      gateway: client.ws.ping < 0 ? t('ping.unknown') : `${client.ws.ping} ms`,
      database: await app.databaseLatency(),
      since: `<t:${Math.floor((client.readyTimestamp ?? Date.now()) / 1000)}:R>`,
    });
    return { components: [panel(`### ${t('ping.title')}`, body)] };
  },
};
