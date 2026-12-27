import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  LabelBuilder,
  MediaGalleryItemBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  type MessageActionRowComponentBuilder,
} from 'discord.js';
import type { Translator } from '../core/i18n.js';
import type { View, ViewFile } from './view.js';

/** Without an accent colour, as the owner asked: the text says whether it worked. */
export function panel(...texts: string[]): ContainerBuilder {
  const container = new ContainerBuilder();
  for (const text of texts)
    container.addTextDisplayComponents((display) => display.setContent(text));
  return container;
}

/** A title with a small picture beside it. */
export function titled(title: string, picture: string | null | undefined): ContainerBuilder {
  if (!picture) return panel(title);
  return new ContainerBuilder().addSectionComponents((section) =>
    section
      .addTextDisplayComponents((display) => display.setContent(title))
      .setThumbnailAccessory((thumbnail) => thumbnail.setURL(picture)),
  );
}

export function row(
  ...components: MessageActionRowComponentBuilder[]
): ActionRowBuilder<MessageActionRowComponentBuilder> {
  return new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(...components);
}

export function button(
  customId: string,
  label: string,
  style: ButtonStyle = ButtonStyle.Secondary,
): ButtonBuilder {
  return new ButtonBuilder().setCustomId(customId).setLabel(label).setStyle(style);
}

/** Turns lines that are already in memory into the page that `paginatedList` shows. */
export function pageOf(pages: readonly string[][], wanted: number) {
  const page = Math.min(Math.max(wanted || 0, 0), Math.max(pages.length - 1, 0));
  return { lines: pages[page] ?? [], page, pageCount: pages.length };
}

export function successNotice(text: string): View {
  return { components: [panel(text)] };
}

export function errorNotice(text: string): View {
  return { components: [panel(text)] };
}

interface InputOptions {
  hint?: string;
  value?: string | undefined;
  required?: boolean;
  maxLength?: number;
}

/** One text field of a modal. More than one line if the text may be long. */
export function textInput(id: string, label: string, options: InputOptions): LabelBuilder {
  const { hint, value, required = true, maxLength = 64 } = options;
  const input = new TextInputBuilder()
    .setCustomId(id)
    .setStyle(maxLength > 100 ? TextInputStyle.Paragraph : TextInputStyle.Short)
    .setRequired(required)
    .setMaxLength(maxLength);
  if (value) input.setValue(value);
  const field = new LabelBuilder().setLabel(label.slice(0, 45)).setTextInputComponent(input);
  if (hint) field.setDescription(hint.slice(0, 100));
  return field;
}

export const emptyModal = (id: string, title: string): ModalBuilder =>
  new ModalBuilder().setCustomId(id).setTitle(title.slice(0, 45));

/** A modal with one text input, called `value`. */
export const textModal = (id: string, title: string, options: InputOptions): ModalBuilder =>
  emptyModal(id, title).addLabelComponents(textInput('value', title, options));

interface Pager {
  t: Translator;
  page: number;
  pageCount: number;
  pageId: (page: number) => string;
}

/** Adds the page number, and buttons to move between pages. Nothing if there is one page. */
export function addPager(container: ContainerBuilder, { t, page, pageCount, pageId }: Pager) {
  if (pageCount <= 1) return;
  container.addTextDisplayComponents((text) =>
    text.setContent(`-# ${t('list.page', { page: page + 1, total: pageCount })}`),
  );
  container.addActionRowComponents(
    row(
      button(pageId(page - 1), t('list.previous')).setDisabled(page === 0),
      button(pageId(page + 1), t('list.next')).setDisabled(page >= pageCount - 1),
    ),
  );
}

/** One page of a long list, with buttons to move between pages. */
export function paginatedList(
  options: Pager & {
    title: string;
    /** The lines of this page only. */
    lines: readonly string[];
  },
): View {
  const { t, title, lines } = options;
  const container = panel(`### ${title}`, lines.join('\n') || t('list.empty'));
  addPager(container, options);
  return { components: [container] };
}

/** Shows a drawn card inside a message. The file goes in `files` of the same view. */
export function addCard(container: ContainerBuilder, name: string, card: Uint8Array): ViewFile {
  container.addMediaGalleryComponents((gallery) =>
    gallery.addItems(new MediaGalleryItemBuilder().setURL(`attachment://${name}`)),
  );
  return { name, data: Buffer.from(card) };
}
