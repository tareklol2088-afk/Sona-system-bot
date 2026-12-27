import { Drawing, theme } from '../../ui/drawing.js';
import { digitColor } from './palettes.js';

export interface ColorsCard {
  title: string;
  titleColor?: string;
  colors: readonly string[];
  shape: 'round' | 'circle';
  transparent: boolean;
}

export function drawColorsCard({
  title,
  titleColor,
  colors,
  shape,
  transparent,
}: ColorsCard): Promise<Buffer> {
  const width = 800;
  const pitch = 136;
  const height = 216 + pitch * Math.ceil(colors.length / 5);
  const drawing = new Drawing(width, height);
  if (transparent) drawing.ctx.clearRect(0, 0, width, height);
  else drawing.panel([44, 42, width - 88, height - 84], 30);
  drawing.text(title, width / 2, 125, {
    align: 'center',
    size: 46,
    minSize: 20,
    maxWidth: 640,
    color: titleColor ?? theme.bright,
  });
  colors.forEach((hex, index) => {
    const x = width / 2 + (2 - (index % 5)) * pitch;
    const y = 222 + Math.floor(index / 5) * pitch;
    if (shape === 'circle') drawing.dot(x, y, 56, hex);
    else drawing.box([x - 56, y - 56, 112, 112], 24, hex);
    drawing.text(String(index + 1), x, y + 16, {
      size: 46,
      align: 'center',
      color: digitColor(hex),
    });
  });
  return drawing.finish();
}
