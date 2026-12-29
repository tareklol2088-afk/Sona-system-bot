import { once } from 'node:events';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  ComponentType,
  InteractionResponseType,
  InteractionType,
  PermissionFlagsBits,
  SnowflakeUtil,
} from 'discord.js';
import { WebSocketServer, type WebSocket } from 'ws';

export const ids = {
  bot: '100000000000000001',
  guild: '200000000000000001',
  channel: '300000000000000001',
  otherChannel: '300000000000000002',
  noHistoryChannel: '300000000000000003',
  voice: '300000000000000004',
  otherVoice: '300000000000000005',
  dm: '300000000000000009',
  botRole: '400000000000000001',
  modRole: '400000000000000002',
  plainRole: '400000000000000003',
  mutedRole: '400000000000000004',
  jailRole: '400000000000000005',
  topRole: '400000000000000006',
  administratorRole: '400000000000000007',
  admin: '500000000000000001',
  member: '500000000000000002',
  target: '500000000000000003',
  otherMod: '500000000000000004',
  otherBot: '500000000000000005',
};

export interface RestCall {
  method: string;
  path: string;
  query: string;
  body: any; // eslint-disable-line @typescript-eslint/no-explicit-any
  /** Names and contents of the files that were sent along. */
  files: Record<string, string>;
}

/** Readable names, for a server that people look at instead of a test. */
export const names = new Map<string, string>();

const isBot = (id: string) => id === ids.bot || id === ids.otherBot;
const user = (id: string, bot = isBot(id)) => ({
  id,
  username: `user${id.slice(-1)}`,
  ...(names.has(id) && { global_name: names.get(id) }),
  discriminator: '0',
  avatar: null,
  bot,
});
const role = (id: string, position: number, permissions: bigint) => ({
  id,
  get name() {
    return names.get(id) ?? `role${position}`;
  },
  position,
  permissions: String(permissions),
  color: 0,
  colors: { primary_color: 0, secondary_color: null, tertiary_color: null },
  hoist: false,
  managed: false,
  mentionable: false,
  flags: 0,
});
interface FakeMember {
  roles: string[];
  mute?: boolean;
  communication_disabled_until?: string | null;
  nick?: string | null;
  joined_at?: string;
  pending?: boolean;
}
const member = (id: string, { roles, ...rest }: FakeMember) => ({
  user: user(id),
  roles,
  joined_at: '2026-01-01T00:00:00.000Z',
  deaf: false,
  mute: false,
  flags: 0,
  ...rest,
});
interface Overwrite {
  id: string;
  type: number;
  allow: string;
  deny: string;
}
const hidesHistory: Overwrite = {
  id: ids.guild,
  type: 0,
  allow: '0',
  deny: String(PermissionFlagsBits.ReadMessageHistory),
};
const channel = (id: string, overwrites: Overwrite[] = []) => ({
  id,
  ...(id === ids.voice || id === ids.otherVoice ? { type: 2, bitrate: 64_000 } : { type: 0 }),
  name: names.get(id) ?? `channel${id.slice(-1)}`,
  guild_id: ids.guild,
  position: 0,
  permission_overwrites: overwrites,
});

const EVERYONE =
  PermissionFlagsBits.ViewChannel |
  PermissionFlagsBits.SendMessages |
  PermissionFlagsBits.SendMessagesInThreads |
  PermissionFlagsBits.Connect |
  PermissionFlagsBits.ReadMessageHistory;
const STAFF =
  PermissionFlagsBits.ManageGuild |
  PermissionFlagsBits.BanMembers |
  PermissionFlagsBits.KickMembers |
  PermissionFlagsBits.ModerateMembers |
  PermissionFlagsBits.ManageRoles |
  PermissionFlagsBits.ManageChannels |
  PermissionFlagsBits.ManageNicknames |
  PermissionFlagsBits.MuteMembers |
  PermissionFlagsBits.MoveMembers |
  PermissionFlagsBits.ManageMessages |
  PermissionFlagsBits.AttachFiles |
  PermissionFlagsBits.ViewAuditLog;

const ROLES = [
  role(ids.guild, 0, EVERYONE),
  role(ids.plainRole, 1, 0n),
  role(ids.mutedRole, 2, 0n),
  role(ids.jailRole, 3, 0n),
  role(ids.modRole, 4, STAFF),
  role(ids.botRole, 5, STAFF),
  role(ids.topRole, 6, 0n),
  role(ids.administratorRole, 7, PermissionFlagsBits.Administrator),
];

interface MemberRequest {
  /** Missing in a request for every member. */
  user_ids?: string | string[];
  nonce?: string;
}

/** Discord sends the roles that were chosen in a command along with it. */
function resolvedRoles(options: unknown[]): Record<string, object> {
  const found: Record<string, object> = {};
  for (const one of options as { type: number; value?: string; options?: unknown[] }[]) {
    const chosen = one.type === 8 ? ROLES.find(({ id }) => id === one.value) : undefined;
    if (chosen) found[chosen.id] = chosen;
    Object.assign(found, resolvedRoles(one.options ?? []));
  }
  return found;
}

function resolvedChannels(options: unknown[]): Record<string, object> {
  const nested = (options as { type: number; value?: string; options?: unknown[] }[]).flatMap(
    (one) => [one, ...((one.options ?? []) as { type: number; value?: string }[])],
  );
  const chosen = nested.filter(({ type }) => type === 7).map(({ value = '' }) => value);
  return Object.fromEntries(chosen.map((id) => [id, channel(id)]));
}

const PICTURE = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

interface AuditEntry {
  action: number;
  target: string;
  by: string;
  reason?: string;
  changes?: object[];
  options?: Record<string, string>;
}

interface NewMessage {
  author?: string;
  channelId?: string;
  /** The ID of a message holds the time when it was sent. */
  sentAt?: Date;
  pinned?: boolean;
  attachments?: { filename: string; size: number; url: string; content_type?: string }[];
}
interface FakeMessage extends Record<string, unknown> {
  id: string;
  channel_id: string;
  content: string;
  pinned: boolean;
}

/** An ID like the ones of Discord. Each is newer than the one before it. */
const snowflake = (timestamp = new Date()) => String(SnowflakeUtil.generate({ timestamp }));

/** Enough of Discord's gateway and REST API to run the real bot against, over real sockets. */
interface VoiceSwitches {
  self_mute?: boolean;
  self_deaf?: boolean;
  self_video?: boolean;
  self_stream?: boolean;
}

export class FakeDiscord {
  readonly calls: RestCall[] = [];
  private readonly sockets = new Set<WebSocket>();
  private sequence = 0;
  private lastEdit = 0;
  private nextId = 900000000000000000n;
  private url = '';

  /** Who is in the server, and with which roles. Tests may change it before the bot starts. */
  readonly members = new Map<string, FakeMember>([
    [ids.bot, { roles: [ids.botRole] }],
    [ids.admin, { roles: [ids.modRole] }],
    [ids.otherMod, { roles: [ids.modRole] }],
    [ids.member, { roles: [] }],
    [ids.target, { roles: [ids.plainRole] }],
    [ids.otherBot, { roles: [] }],
  ]);
  /** Permissions of each channel. Tests may change them before the bot starts. */
  readonly overwrites = new Map<string, Overwrite[]>([[ids.noHistoryChannel, [hidesHistory]]]);
  /** Every role of the server, also those that the bot made. */
  readonly roles = new Map(ROLES.map((one) => [one.id, { ...one }]));
  private readonly held: { route: RegExp; until: Promise<void> }[] = [];
  readonly bans = new Set<string>();
  readonly auditLog: object[] = [];
  /** Messages of members, oldest first. */
  messages: FakeMessage[] = [];
  /** Who reacted to each message, with any emoji. */
  readonly reactions = new Map<string, string[]>();
  /** Files that can be downloaded from `fileUrl(name)`. */
  readonly downloads = new Map<string, string | Buffer>();
  /** What only a request for one user returns, such as a banner. */
  readonly profiles = new Map<string, object>();
  /** The emojis of the bot itself. */
  readonly appEmojis: { id: string; name: string }[] = [];
  /** Members in a voice channel. */
  readonly voice = new Map<string, string>();
  /** Discord has an outage: the server exists, but it comes without channels or members. */
  outage = false;
  emojis: object[] = [];
  /** Who logs in to the website, and the servers that Discord names for them. */
  login: { userId: string; guilds: object[] } = { userId: ids.member, guilds: [] };
  private readonly failures: { route: RegExp; status: number; code: number; left: number }[] = [];

  private readonly http = createServer((request, response) => {
    void this.handle(request).then((body) => {
      if (body instanceof RestError) {
        response.writeHead(body.status, { 'content-type': 'application/json' });
        response.end(JSON.stringify({ code: body.code, message: `error ${body.code}` }));
      } else if (body === undefined) response.writeHead(204).end();
      else if (body instanceof Buffer) response.writeHead(200).end(body);
      else {
        response.writeHead(200, { 'content-type': 'application/json' });
        response.end(JSON.stringify(body));
      }
    });
  });
  /** Boosts of the server, and how many members Discord says are online. */
  boosts = 0;
  online = 0;
  private readonly gateway = new WebSocketServer({ server: this.http });

  static async start(): Promise<FakeDiscord> {
    const fake = new FakeDiscord();
    fake.http.listen(0, '127.0.0.1');
    await once(fake.http, 'listening');
    fake.url = `127.0.0.1:${(fake.http.address() as AddressInfo).port}`;
    fake.gateway.on('connection', (socket) => fake.connect(socket));
    return fake;
  }

  get cdnUrl(): string {
    return `http://${this.url}/cdn`;
  }

  get apiUrl(): string {
    return `http://${this.url}`;
  }

  get connections(): number {
    return this.sockets.size;
  }

  async stop(): Promise<void> {
    for (const socket of this.sockets) socket.terminate();
    this.gateway.close();
    this.http.closeAllConnections();
    this.http.close();
  }

  /** Makes the next matching requests fail. The route is "METHOD /path". */
  fail(route: RegExp, status: number, code = 0, times = 1): void {
    this.failures.push({ route, status, code, left: times });
  }

  /** Makes matching requests wait until the returned function is called. */
  hold(route: RegExp): () => void {
    let release = () => {};
    const until = new Promise<void>((resolve) => (release = resolve));
    this.held.push({ route, until });
    return () => release();
  }

  setOverwrites(channelId: string, overwrites: Overwrite[]): void {
    this.overwrites.set(channelId, overwrites);
    this.dispatch('CHANNEL_UPDATE', channel(channelId, overwrites));
  }

  setPermissions(roleId: string, permissions: bigint): void {
    const found = ROLES.find((one) => one.id === roleId);
    const changed = { ...found, permissions: String(permissions) };
    this.dispatch('GUILD_ROLE_UPDATE', { guild_id: ids.guild, role: changed });
  }

  deleteRole(id: string): void {
    this.roles.delete(id);
    for (const state of this.members.values()) {
      state.roles = state.roles.filter((one) => one !== id);
    }
    this.dispatch('GUILD_ROLE_DELETE', { guild_id: ids.guild, role_id: id });
  }

  requests(route: RegExp): RestCall[] {
    return this.calls.filter(({ method, path }) => route.test(`${method} ${path}`));
  }

  /** An action by a person or another bot, seen by our bot as an audit log entry. */
  audit({ action, target, by, reason, options, changes = [] }: AuditEntry, live = true): string {
    const id = snowflake();
    const entry = {
      ...{ id, action_type: action, user_id: by, target_id: target, reason, changes, options },
    };
    this.auditLog.push(entry);
    if (live) this.dispatch('GUILD_AUDIT_LOG_ENTRY_CREATE', { ...entry, guild_id: ids.guild });
    return id;
  }

  /** Discord raises the count of an old entry instead of writing a new one, and tells nobody. */
  raiseCount(id: string, count: number): void {
    const entry = (this.auditLog as { id: string; options?: object }[]).find(
      (one) => one.id === id,
    );
    if (entry) entry.options = { ...entry.options, count: String(count) };
  }

  join(id: string, roles: string[] = [], more: Partial<FakeMember> = {}): void {
    const state: FakeMember = { roles, joined_at: new Date().toISOString(), ...more };
    this.members.set(id, state);
    this.dispatch('GUILD_MEMBER_ADD', { guild_id: ids.guild, ...member(id, state) });
  }

  /** A change that a person made, not our bot. */
  editByHand(id: string, change: Partial<FakeMember>): void {
    const state = Object.assign(this.member(id), change);
    this.dispatch('GUILD_MEMBER_UPDATE', { guild_id: ids.guild, ...member(id, state) });
  }

  renameRole(id: string, name: string): void {
    const found = ROLES.find((one) => one.id === id);
    this.dispatch('GUILD_ROLE_UPDATE', { guild_id: ids.guild, role: { ...found, name } });
  }

  leave(id: string): void {
    this.members.delete(id);
    this.dispatch('GUILD_MEMBER_REMOVE', { guild_id: ids.guild, user: user(id) });
  }

  /** Also for a change of the camera or the microphone in the same channel. */
  joinVoice(id: string, channelId: string | null = ids.voice, state: VoiceSwitches = {}): void {
    if (channelId) this.voice.set(id, channelId);
    else this.voice.delete(id);
    this.dispatch('VOICE_STATE_UPDATE', { ...this.voiceState(id, channelId), ...state });
  }

  private voiceState(id: string, channelId: string | null) {
    const state = this.members.get(id) ?? { roles: [] };
    return {
      guild_id: ids.guild,
      channel_id: channelId,
      user_id: id,
      member: member(id, state),
      session_id: 'voice',
      mute: state.mute ?? false,
      deaf: false,
      self_mute: false,
      self_deaf: false,
      self_video: false,
      suppress: false,
      request_to_speak_timestamp: null,
    };
  }

  /** Messages the bot sent to a channel, and its answers to interactions. */
  replies(): RestCall[] {
    return this.calls.filter(({ path }) => /\/messages(\/|$)|\/callback/.test(path));
  }

  message(content: string, options: NewMessage | string = {}): string {
    const {
      author = ids.member,
      channelId = ids.channel,
      sentAt,
      pinned = false,
      attachments = [],
    } = typeof options === 'string' ? { author: options } : options;
    const message = {
      id: snowflake(sentAt),
      channel_id: channelId,
      author: user(author),
      content,
      timestamp: (sentAt ?? new Date()).toISOString(),
      edited_timestamp: null,
      tts: false,
      mention_everyone: false,
      mentions: [...content.matchAll(/<@(\d+)>/g)].map(([, id = '']) => user(id)),
      mention_roles: [],
      attachments: attachments.map((one, index) => ({ id: String(index + 1), ...one })),
      embeds: [],
      pinned,
      type: 0,
    };
    this.messages.push(message);
    this.messages.sort((a, b) => Number(BigInt(a.id) - BigInt(b.id)));
    this.dispatch('MESSAGE_CREATE', {
      ...message,
      guild_id: ids.guild,
      member: { ...member(author, this.member(author)), user: undefined },
    });
    return message.id;
  }

  editMessage(id: string, content: string): void {
    const message = this.messages.find((one) => one.id === id);
    if (!message) throw new Error(`No message ${id}`);
    this.lastEdit = Math.max(Date.now(), this.lastEdit + 1);
    Object.assign(message, { content, edited_timestamp: new Date(this.lastEdit).toISOString() });
    this.dispatch('MESSAGE_UPDATE', { ...message, guild_id: ids.guild });
  }

  deleteMessages(channelId: string, messageIds: readonly string[], bulk = false): void {
    this.messages = this.messages.filter(({ id }) => !messageIds.includes(id));
    const place = { channel_id: channelId, guild_id: ids.guild };
    if (bulk) this.dispatch('MESSAGE_DELETE_BULK', { ...place, ids: messageIds });
    else for (const id of messageIds) this.dispatch('MESSAGE_DELETE', { ...place, id });
  }

  deleteChannel(id: string): void {
    this.dispatch('CHANNEL_DELETE', channel(id));
  }

  react(messageId: string, name: string, author = ids.member, add = true): void {
    const who = (this.reactions.get(messageId) ?? []).filter((id) => id !== author);
    this.reactions.set(messageId, add ? [...who, author] : who);
    this.dispatch(add ? 'MESSAGE_REACTION_ADD' : 'MESSAGE_REACTION_REMOVE', {
      ...{ user_id: author, channel_id: ids.channel, message_id: messageId, guild_id: ids.guild },
      ...{ emoji: { id: null, name }, burst: false, type: 0 },
    });
  }

  fileUrl(name: string): string {
    return `http://${this.url}/files/${name}`;
  }

  /** Uses a command from the menu of a message. */
  messageMenu(name: string, messageId: string, author = ids.admin): Promise<RestCall> {
    const message = this.messages.find((one) => one.id === messageId);
    return this.interact(author, {
      type: InteractionType.ApplicationCommand,
      data: {
        ...{ id: this.id(), name, type: 3, target_id: messageId },
        resolved: { messages: { [messageId]: message } },
      },
    });
  }

  command(
    name: string,
    options: unknown[] = [],
    author = ids.admin,
    resolved = {},
  ): Promise<RestCall> {
    return this.interact(author, {
      type: InteractionType.ApplicationCommand,
      data: {
        ...{ id: this.id(), name, type: 1, options },
        resolved: {
          roles: resolvedRoles(options),
          channels: resolvedChannels(options),
          ...resolved,
        },
      },
    });
  }

  press(customId: string, author = ids.admin): Promise<RestCall> {
    return this.component(author, { custom_id: customId, component_type: ComponentType.Button });
  }

  select(
    customId: string,
    values: string[],
    kind: 'String' | 'Channel' | 'Role' | 'Mentionable' = 'String',
    author = ids.admin,
  ): Promise<RestCall> {
    const roles = Object.fromEntries(
      values
        .filter((id) => id.startsWith('4'))
        .map((id) => [id, ROLES.find((one) => one.id === id)]),
    );
    return this.component(author, {
      custom_id: customId,
      component_type: ComponentType[`${kind}Select`],
      values,
      ...(kind !== 'String' && { resolved: { roles } }),
    });
  }

  submit(customId: string, value: string, author = ids.admin, field = 'value'): Promise<RestCall> {
    const input = { type: ComponentType.TextInput, id: 2, custom_id: field, value };
    return this.interact(author, {
      type: InteractionType.ModalSubmit,
      message: this.panelMessage(),
      data: {
        custom_id: customId,
        components: [{ type: ComponentType.Label, id: 1, component: input }],
      },
    });
  }

  /** Presses a button in a private message, or submits its modal if there is a text. */
  direct(customId: string, author: string, value?: string): Promise<RestCall> {
    const input = { type: ComponentType.TextInput, id: 2, custom_id: 'value', value };
    const place = {
      guild_id: undefined,
      member: undefined,
      user: user(author),
      channel_id: ids.dm,
      channel: { id: ids.dm, type: 1, recipients: [user(author)] },
      message: this.panelMessage(),
    };
    return this.interact(author, {
      ...place,
      ...(value === undefined
        ? {
            type: InteractionType.MessageComponent,
            data: { id: 1, custom_id: customId, component_type: ComponentType.Button },
          }
        : {
            type: InteractionType.ModalSubmit,
            data: {
              custom_id: customId,
              components: [{ type: ComponentType.Label, id: 1, component: input }],
            },
          }),
    });
  }

  private member(id: string): FakeMember {
    return this.members.get(id) ?? { roles: [] };
  }

  private component(author: string, data: object): Promise<RestCall> {
    return this.interact(author, {
      type: InteractionType.MessageComponent,
      message: this.panelMessage(),
      data: { id: 1, ...data },
    });
  }

  private async interact(author: string, payload: object): Promise<RestCall> {
    const id = this.id();
    const isStaff = this.member(author).roles.includes(ids.modRole);
    const permissions = isStaff ? EVERYONE | STAFF : EVERYONE;
    this.dispatch('INTERACTION_CREATE', {
      id,
      application_id: ids.bot,
      token: `token-${id}`,
      version: 1,
      guild_id: ids.guild,
      channel_id: ids.channel,
      channel: channel(ids.channel),
      member: {
        ...member(author, this.member(author)),
        permissions: String(permissions),
      },
      app_permissions: String(EVERYONE | STAFF),
      locale: 'en-US',
      guild_locale: 'en-US',
      entitlements: [],
      authorizing_integration_owners: {},
      context: 0,
      ...payload,
    });
    const end = Date.now() + 10_000;
    for (;;) {
      const answer = this.calls.find(({ path }) => path.includes(`/interactions/${id}/`));
      // A slow command first says that it needs time. The real answer comes later.
      const late =
        answer?.body.type === InteractionResponseType.DeferredChannelMessageWithSource ||
        answer?.body.type === InteractionResponseType.DeferredMessageUpdate;
      const edit = new RegExp(`/webhooks/.*/token-${id}/`);
      const final = late ? this.calls.find(({ path }) => edit.test(path)) : answer;
      if (final) return final;
      if (Date.now() > end) throw new Error('The bot did not answer the interaction');
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  }

  private panelMessage() {
    return {
      id: this.id(),
      channel_id: ids.channel,
      author: user(ids.bot, true),
      content: '',
      timestamp: new Date().toISOString(),
      edited_timestamp: null,
      mentions: [],
      mention_roles: [],
      attachments: [],
      embeds: [],
      components: [],
      type: 0,
      flags: 0,
    };
  }

  private id(): string {
    return String((this.nextId += 1n));
  }

  private dispatch(event: string, data: object): void {
    this.sequence += 1;
    const packet = JSON.stringify({ op: 0, t: event, s: this.sequence, d: data });
    for (const socket of this.sockets) socket.send(packet);
  }

  private connect(socket: WebSocket): void {
    socket.send(JSON.stringify({ op: 10, d: { heartbeat_interval: 30_000 } }));
    socket.on('close', () => this.sockets.delete(socket));
    socket.on('message', (raw) => {
      const { op, d: asked } = JSON.parse(String(raw)) as { op: number; d: MemberRequest };
      if (op === 1) socket.send(JSON.stringify({ op: 11 }));
      if (op === 8) this.sendMembers(asked);
      if (op !== 2) return;
      const send = (t: string, d: object) =>
        socket.send(JSON.stringify({ op: 0, t, s: (this.sequence += 1), d }));
      send('READY', {
        v: 10,
        user: user(ids.bot, true),
        guilds: [{ id: ids.guild, unavailable: true }],
        session_id: 'session',
        resume_gateway_url: `ws://${this.url}`,
        application: { id: ids.bot, flags: 0 },
      });
      this.sockets.add(socket);
      if (this.outage) send('GUILD_DELETE', { id: ids.guild, unavailable: true });
      else send('GUILD_CREATE', this.guild());
    });
  }

  endOutage(): void {
    this.outage = false;
    this.dispatch('GUILD_CREATE', this.guild());
  }

  private guild(): object {
    return {
      id: ids.guild,
      name: names.get(ids.guild) ?? 'Test',
      owner_id: '999999999999999999',
      roles: [...this.roles.values()],
      channels: [
        ids.channel,
        ids.otherChannel,
        ids.noHistoryChannel,
        ids.voice,
        ids.otherVoice,
      ].map((id) => channel(id, this.overwrites.get(id))),
      // Without the presence intent, Discord sends only the bot and who is in voice.
      members: [...new Set([ids.bot, ...this.voice.keys()])].map((id) =>
        member(id, this.member(id)),
      ),
      threads: [],
      emojis: this.emojis,
      stickers: [],
      features: [],
      voice_states: [...this.voice].map(([id, where]) => this.voiceState(id, where)),
      presences: [],
      stage_instances: [],
      guild_scheduled_events: [],
      member_count: this.members.size,
      premium_subscription_count: this.boosts,
      premium_tier: [2, 7, 14].filter((step) => this.boosts >= step).length,
      preferred_locale: 'en-US',
      unavailable: false,
    };
  }

  private async handle(request: IncomingMessage): Promise<unknown> {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    const raw = Buffer.concat(chunks);
    const [path = '', query = ''] = (request.url ?? '').replace(/^\/v10/, '').split('?');
    const method = request.method ?? '';
    if (path === '/gateway/bot') {
      const limit = { total: 1000, remaining: 1000, reset_after: 0, max_concurrency: 1 };
      return { url: `ws://${this.url}`, shards: 1, session_start_limit: limit };
    }
    const download = this.downloads.get(path.replace('/files/', ''));
    if (download !== undefined) return Buffer.from(download);
    if (path.startsWith('/cdn/')) return PICTURE;
    const { body, files } = await readBody(raw, request.headers['content-type']);
    this.calls.push({ method, path, query, body, files });
    await this.held.find(({ route }) => route.test(`${method} ${path}`))?.until;
    const failure = this.failures.find(
      ({ route, left }) => left > 0 && route.test(`${method} ${path}`),
    );
    if (failure) {
      failure.left -= 1;
      return new RestError(failure.status, failure.code);
    }
    const isLogin = request.headers.authorization?.startsWith('Bearer ');
    if (path === '/oauth2/token') return { access_token: 'login-token', token_type: 'Bearer' };
    if (path === '/oauth2/token/revoke') return {};
    if (isLogin && path === '/users/@me') return user(this.login.userId);
    if (isLogin && path === '/users/@me/guilds') return this.login.guilds;
    if (path.endsWith('/members/search')) {
      const start = (new URLSearchParams(query).get('query') ?? '').toLowerCase();
      return [...this.members]
        .map(([id, state]) => member(id, state))
        .filter(({ user: one }) =>
          (one.global_name ?? one.username).toLowerCase().startsWith(start),
        );
    }
    if (path.endsWith('/commands')) return [];
    if (path === `/applications/${ids.bot}/emojis`) {
      if (method === 'GET') return { items: this.appEmojis };
      const emoji = { id: this.id(), name: (body as { name: string }).name, roles: [] };
      this.appEmojis.push(emoji);
      return emoji;
    }
    if (path.endsWith('/callback')) return undefined;
    if (path === '/users/@me/channels') {
      return { id: ids.dm, type: 1, recipients: [user(ids.target)] };
    }
    const reactions = /^\/channels\/\d+\/messages\/(\d+)\/reactions\/[^/]+(\/@me)?$/.exec(path);
    if (reactions) {
      if (reactions[2]) return undefined;
      return (this.reactions.get(reactions[1] ?? '') ?? []).map((id) => user(id));
    }
    const messages = /^\/channels\/(\d+)\/messages(?:\/([\w-]+))?$/.exec(path);
    if (messages && (method !== 'POST' || messages[2] === 'bulk-delete')) {
      return this.messageRequest(method, messages[1] ?? '', messages[2], query, body);
    }
    const place = path.replace(`/guilds/${ids.guild}/`, '').split('/');
    if (place[0] === '' && place[1] === 'users') {
      return { ...user(place[2] ?? ''), ...this.profiles.get(place[2] ?? '') };
    }
    if (method === 'GET' && path === `/guilds/${ids.guild}`) {
      return { ...this.guild(), approximate_presence_count: this.online };
    }
    if (place[0] === 'emojis') return [{ id: '700000000000000001', name: 'one', roles: [] }];
    if (place[0] === '' && place[3] === 'permissions') {
      this.editOverwrite(method, place[2] ?? '', place[4] ?? '', body);
      return undefined;
    }
    if (place[0] === 'audit-logs') return this.auditPage(new URLSearchParams(query));
    if (place[0] === 'bans') return this.ban(method, place[1] ?? '');
    if (path.endsWith('/members')) return this.memberPage(new URLSearchParams(query));
    if (place[0] === 'members') return this.editMember(method, place, body);
    if (method === 'GET' && place[0] === 'roles' && place[1] === 'member-counts') {
      const counts: Record<string, number> = {};
      for (const { roles } of this.members.values())
        for (const id of roles) counts[id] = (counts[id] ?? 0) + 1;
      return counts;
    }
    if (place[0] === 'roles') return this.roleRequest(method, place[1], body);
    if (method === 'PATCH' && /^\/channels\/\d+$/.test(path)) return channel(place[2] ?? '');
    return { ...this.panelMessage(), id: this.id() };
  }

  private messageRequest(
    method: string,
    channelId: string,
    id: string | undefined,
    query: string,
    body: { messages: string[] },
  ): unknown {
    if (method === 'PATCH') return { ...this.panelMessage(), id, channel_id: channelId };
    if (method === 'POST') {
      this.deleteMessages(channelId, body.messages, true);
      return undefined;
    }
    if (id) {
      const message = this.messages.find((one) => one.id === id);
      if (!message) return new RestError(404, 10008);
      if (method === 'GET') return message;
      this.deleteMessages(channelId, [id]);
      return undefined;
    }
    const params = new URLSearchParams(query);
    const before = BigInt(params.get('before') ?? 2n ** 63n);
    return this.messages
      .filter((one) => one.channel_id === channelId && BigInt(one.id) < before)
      .toReversed()
      .slice(0, Number(params.get('limit') ?? 50));
  }

  private updateRole(id: string, change: object): object | undefined {
    const found = this.roles.get(id);
    if (!found) return undefined;
    Object.assign(found, change);
    this.dispatch('GUILD_ROLE_UPDATE', { guild_id: ids.guild, role: found });
    return found;
  }

  /** Makes, edits, moves and deletes roles. A new one is at the bottom and moves the others up. */
  private roleRequest(method: string, id: string | undefined, body: unknown): unknown {
    if (id) {
      if (!this.roles.has(id)) return new RestError(404, 10011);
      if (method === 'PATCH') return this.updateRole(id, body as object);
      if (method === 'DELETE') this.deleteRole(id);
      return method === 'DELETE' ? undefined : this.roles.get(id);
    }
    if (method === 'PATCH') {
      for (const { id: moved, position } of body as { id: string; position: number }[]) {
        this.updateRole(moved, { position });
      }
    }
    if (method !== 'POST') return [...this.roles.values()];
    if (this.roles.size >= 250) return new RestError(400, 30005);
    for (const [other, { position }] of this.roles) {
      if (position > 0) this.updateRole(other, { position: position + 1 });
    }
    const made = { ...role(snowflake(), 1, 0n), ...(body as object) };
    this.roles.set(made.id, made);
    this.dispatch('GUILD_ROLE_CREATE', { guild_id: ids.guild, role: made });
    return made;
  }

  private editOverwrite(method: string, channelId: string, id: string, body: Overwrite) {
    const rest = (this.overwrites.get(channelId) ?? []).filter((one) => one.id !== id);
    if (method === 'PUT') rest.push({ ...body, id });
    this.setOverwrites(channelId, rest);
  }

  private sendMembers({ user_ids: asked, nonce }: MemberRequest) {
    const members = [asked ?? [...this.members.keys()]].flat().flatMap((id) => {
      const found = this.members.get(id);
      return found ? [member(id, found)] : [];
    });
    const chunk = { guild_id: ids.guild, members, chunk_index: 0, chunk_count: 1, nonce };
    this.dispatch('GUILD_MEMBERS_CHUNK', chunk);
  }

  private memberPage(query: URLSearchParams) {
    const after = BigInt(query.get('after') ?? 0);
    return [...this.members]
      .filter(([id]) => BigInt(id) > after)
      .sort(([a], [b]) => (BigInt(a) < BigInt(b) ? -1 : 1))
      .slice(0, Number(query.get('limit') ?? 1))
      .map(([id, state]) => member(id, state));
  }

  private auditPage(query: URLSearchParams) {
    const type = Number(query.get('action_type'));
    const after = BigInt(query.get('after') ?? 0);
    const entries = (this.auditLog as { id: string; action_type: number }[])
      .filter((entry) => entry.action_type === type && BigInt(entry.id) > after)
      .slice(0, Number(query.get('limit') ?? 50));
    return {
      audit_log_entries: entries,
      ...{ users: [], webhooks: [], integrations: [], threads: [], application_commands: [] },
      ...{ guild_scheduled_events: [], auto_moderation_rules: [] },
    };
  }

  private ban(method: string, id: string) {
    if (method === 'PUT') {
      this.bans.add(id);
      if (this.members.has(id)) this.leave(id);
      return undefined;
    }
    if (!this.bans.has(id)) return new RestError(404, 10026);
    if (method === 'DELETE') {
      this.bans.delete(id);
      return undefined;
    }
    return { user: user(id), reason: null };
  }

  private editMember(method: string, [, id = '', , roleId = '']: string[], body: unknown) {
    const state = this.members.get(id);
    if (!state) return new RestError(404, 10007);
    if (method === 'GET') return member(id, state);
    if (roleId && !this.roles.has(roleId)) return new RestError(404, 10011);
    if (roleId) {
      state.roles = state.roles.filter((one) => one !== roleId);
      if (method === 'PUT') state.roles.push(roleId);
    } else if (method === 'DELETE') {
      this.leave(id);
      return undefined;
    } else {
      const change = body as Partial<FakeMember>;
      if (change.mute !== undefined && !this.voice.has(id)) return new RestError(400, 40032);
      Object.assign(state, change);
    }
    this.dispatch('GUILD_MEMBER_UPDATE', { guild_id: ids.guild, ...member(id, state) });
    return roleId ? undefined : member(id, state);
  }
}

async function readBody(raw: Buffer, type = ''): Promise<Pick<RestCall, 'body' | 'files'>> {
  if (raw.length === 0) return { body: null, files: {} };
  if (type.startsWith('application/x-www-form-urlencoded')) {
    return { body: Object.fromEntries(new URLSearchParams(raw.toString())), files: {} };
  }
  if (!type.startsWith('multipart/')) return { body: JSON.parse(raw.toString()), files: {} };
  const headers = { 'content-type': type };
  const form = await new Response(new Uint8Array(raw), { headers }).formData();
  const files: Record<string, string> = {};
  for (const value of form.values()) {
    if (typeof value !== 'string') files[value.name] = await value.text();
  }
  return { body: JSON.parse(String(form.get('payload_json'))), files };
}

class RestError {
  constructor(
    readonly status: number,
    readonly code: number,
  ) {}
}

/** All text of a reply, joined, to assert on what the member reads. */
export function textOf(call: RestCall): string {
  const texts: string[] = [];
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) node.forEach(visit);
    else if (typeof node === 'object' && node !== null) {
      const { type, content } = node as { type?: number; content?: string };
      if (type === ComponentType.TextDisplay && content) texts.push(content);
      Object.values(node).forEach(visit);
    }
  };
  visit(call.body);
  return texts.join('\n');
}

export function customIds(call: RestCall): string[] {
  return [...JSON.stringify(call.body).matchAll(/"custom_id":"([^"]+)"/g)].map((m) => m[1] ?? '');
}
