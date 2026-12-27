import { Drawing, theme } from '../../ui/drawing.js';

export interface ExampleCard {
  title: string;
  count: number;
}

/** Runs in the worker thread, see `src/worker/tasks.ts`. It gets and returns plain data only. */
export function drawExampleCard({ title, count }: ExampleCard): Promise<Buffer> {
  const drawing = new Drawing(800, 300);
  const center = { align: 'center', maxWidth: 680 } as const;
  drawing.panel([40, 40, 720, 220], 30);
  drawing.text(title, 400, 125, { ...center, size: 44, minSize: 20, color: theme.text });
  drawing.text(String(count), 400, 215, { ...center, size: 72, color: theme.bright });
  return drawing.finish();
}
