import { Drawing, theme } from '../../ui/drawing.js';
import { luminance } from './palettes.js';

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
  const width = 1000;
  const margin = 24;
  const inset = 56;
  const top = 164;
  const columns = 5;
  const tileWidth = 168;
  const tileHeight = 116;
  const gap = 12;
  const rows = Math.ceil(colors.length / columns);
  const height = top + rows * (tileHeight + gap) - gap + inset;
  const drawing = new Drawing(width, height);
  if (transparent) drawing.ctx.clearRect(0, 0, width, height);
  else
    drawing.box([margin, margin, width - 2 * margin, height - 2 * margin], 32, theme.panel, {
      color: theme.stroke,
      width: 2,
    });
  drawing.text(title, width - inset, 120, {
    align: 'right',
    size: 50,
    minSize: 24,
    weight: 800,
    maxWidth: width - 2 * inset,
    color: titleColor ?? theme.bright,
  });
  const ink = luminance(theme.digit) + 0.05;
  colors.forEach((hex, index) => {
    const left = inset + (columns - 1 - (index % columns)) * (tileWidth + gap);
    const y = top + Math.floor(index / columns) * (tileHeight + gap);
    const centerX = left + tileWidth / 2;
    const centerY = y + tileHeight / 2;
    if (shape === 'circle') drawing.dot(centerX, centerY, tileHeight / 2, hex);
    else drawing.box([left, y, tileWidth, tileHeight], 20, hex);
    drawing.text(String(index + 1), centerX, centerY + 18, {
      size: 52,
      weight: 800,
      align: 'center',
      color: (luminance(hex) + 0.05) / ink >= 4.5 ? theme.digit : theme.white,
    });
  });
  return drawing.finish();
}
