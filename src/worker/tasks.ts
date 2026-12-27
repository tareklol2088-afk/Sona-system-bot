import { drawExampleCard } from '../modules/example/card.js';

/** Work that would hold up the bot. Each one takes and returns plain data. */
export const tasks = {
  exampleCard: drawExampleCard,
};
export type Tasks = typeof tasks;
