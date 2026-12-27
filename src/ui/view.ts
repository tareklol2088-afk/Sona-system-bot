import {
  ComponentType,
  MessageFlags,
  type APIMessageTopLevelComponent,
  type ContainerBuilder,
  type FileBuilder,
  type MediaGalleryBuilder,
  type TextDisplayBuilder,
} from 'discord.js';

/** What every command and button returns. The router turns it into a Discord message. */
export interface View {
  components: (ContainerBuilder | TextDisplayBuilder | FileBuilder | MediaGalleryBuilder)[];
  /** A container shows each one with a File component or in a gallery, as `attachment://<name>`. */
  files?: ViewFile[];
  /** The answer to an alias is public. A brief one is deleted after a few seconds. */
  brief?: boolean;
}

export interface ViewFile {
  /** Latin letters, digits, dots and dashes: Discord changes any other name. */
  name: string;
  data: Buffer;
}

export const MAX_COMPONENTS = 40;
export const MAX_TEXT = 4_000;
export const MAX_FILES = 10;

/** Discord would reject this message, however often it is sent. */
export class ViewError extends Error {}

/** Throws if Discord would reject the message, and says which limit was passed. */
export function assertV2Limits(components: readonly APIMessageTopLevelComponent[]): void {
  let count = 0;
  let text = 0;

  const visit = (node: unknown): void => {
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    if (typeof node !== 'object' || node === null) return;
    const component = node as Record<string, unknown>;
    count += 1;
    if (component['type'] === ComponentType.TextDisplay)
      text += String(component['content']).length;
    if (component['type'] === ComponentType.ActionRow) {
      const buttons = component['components'] as unknown[];
      if (buttons.length === 0 || buttons.length > 5) {
        throw new ViewError(`An action row has ${buttons.length} components, allowed 1 to 5`);
      }
    }
    visit(component['components']);
    visit(component['accessory']);
  };

  visit(components);
  if (count === 0) throw new ViewError('A message needs at least one component');
  if (count > MAX_COMPONENTS)
    throw new ViewError(`Message has ${count} components, limit ${MAX_COMPONENTS}`);
  if (text > MAX_TEXT) throw new ViewError(`Message has ${text} characters, limit ${MAX_TEXT}`);
}

export function toMessage(view: View) {
  const components = view.components.map((component) => component.toJSON());
  assertV2Limits(components);
  const files = view.files?.map(({ name, data }) => ({ name, attachment: data }));
  if (files && files.length > MAX_FILES) throw new ViewError(`Message has ${files.length} files`);
  return { flags: MessageFlags.IsComponentsV2 as const, components, ...(files && { files }) };
}
