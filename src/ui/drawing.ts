import { fileURLToPath } from 'node:url';
import {
  createCanvas,
  GlobalFonts,
  loadImage,
  type Image,
  type SKRSContext2D,
} from '@napi-rs/canvas';

// The same path from `src` and from `dist`.
const CAIRO = fileURLToPath(new URL('../../assets/fonts/Cairo.ttf', import.meta.url));
if (!GlobalFonts.registerFromPath(CAIRO, 'Cairo')) throw new Error(`No font at ${CAIRO}`);

/** The others are for letters and emoji that Cairo lacks. The Docker image installs them. */
const FONTS = 'Cairo, "DejaVu Sans", "Noto Color Emoji", sans-serif';

export const theme = {
  panel: '#0D0B08',
  inset: '#12100D',
  stroke: '#74461D',
  line: '#9D581A',
  accent: '#C97724',
  gold: '#EEAA4D',
  bright: '#FACC69',
  text: '#F4F7FB',
  muted: '#B99A73',
  dim: '#8A6C47',
  green: '#17B86A',
  red: '#C24545',
} as const;

type Gradient = ReturnType<SKRSContext2D['createLinearGradient']>;

export interface TextStyle {
  size: number;
  /** The text shrinks to this before it is cut. */
  minSize?: number;
  color: string;
  weight?: number;
  align?: 'left' | 'right' | 'center';
  maxWidth?: number;
}

/** Decorated letters such as 𝓛𝓲𝓷𝓪 become normal ones, because no font here has them. */
const plain = (text: string) => text.normalize('NFKC').replace(/\s+/g, ' ').trim();

/** From the first letter, like `dir="auto"` in HTML. A line that starts with a number is Arabic. */
function directionOf(text: string): 'rtl' | 'ltr' {
  const [letter] = /\p{L}/u.exec(text) ?? [];
  return letter && /\p{Script=Arabic}|\p{Script=Hebrew}/u.test(letter) ? 'rtl' : 'ltr';
}

/** A picture in the style of the server cards. Only for the worker thread: drawing is slow. */
export class Drawing {
  private readonly canvas;
  readonly ctx;

  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.canvas = createCanvas(width, height);
    this.ctx = this.canvas.getContext('2d');
    this.ctx.imageSmoothingQuality = 'high';
    this.background();
  }

  finish(): Promise<Buffer> {
    return this.canvas.encode('png');
  }

  /** Returns how wide the text became. `y` is the line the letters stand on. */
  text(value: string, x: number, y: number, style: TextStyle): number {
    const { ctx } = this;
    const { color, weight = 700, align = 'left', maxWidth = Infinity, minSize } = style;
    let { size } = style;
    let shown = plain(value);
    ctx.direction = directionOf(shown);
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = color;
    const measure = (text: string) => {
      ctx.font = `${weight} ${size}px ${FONTS}`;
      return ctx.measureText(text).width;
    };
    while (minSize && size > minSize && measure(shown) > maxWidth) size -= 1;
    if (measure(shown) > maxWidth) {
      const letters = [...shown];
      while (letters.length > 1 && measure(`${letters.join('').trimEnd()}…`) > maxWidth) {
        letters.pop();
      }
      shown = `${letters.join('').trimEnd()}…`;
    }
    ctx.fillText(shown, x, y);
    return measure(shown);
  }

  measure(value: string, { size, weight = 700 }: Pick<TextStyle, 'size' | 'weight'>): number {
    this.ctx.font = `${weight} ${size}px ${FONTS}`;
    return this.ctx.measureText(plain(value)).width;
  }

  box(
    [x, y, width, height]: readonly [number, number, number, number],
    radius: number,
    fill: string | Gradient,
    border?: { color: string; width: number },
  ): void {
    const { ctx } = this;
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, radius);
    ctx.fillStyle = fill;
    ctx.fill();
    if (!border) return;
    ctx.strokeStyle = border.color;
    ctx.lineWidth = border.width;
    ctx.stroke();
  }

  panel(
    area: readonly [number, number, number, number],
    radius: number,
    border = { color: theme.stroke as string, width: 2 },
  ): void {
    const { ctx } = this;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 15;
    this.box(area, radius, theme.panel, border);
    ctx.restore();
  }

  /** The panel at the top, with a gold edge that follows its corners. */
  header(height: number): void {
    const { ctx } = this;
    const area = [44, 42, this.width - 88, height] as const;
    this.panel(area, 30);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(...area, 30);
    ctx.clip();
    ctx.fillStyle = this.gold(area[0], area[2]);
    ctx.fillRect(area[0], area[1], area[2], 7);
    ctx.restore();
  }

  gold(x: number, width: number): Gradient {
    const gradient = this.ctx.createLinearGradient(x, 0, x + width, 0);
    gradient.addColorStop(0, theme.accent);
    gradient.addColorStop(0.5, theme.bright);
    gradient.addColorStop(1, theme.line);
    return gradient;
  }

  dot(x: number, y: number, radius: number, color: string): void {
    this.ctx.beginPath();
    this.ctx.arc(x, y, radius, 0, Math.PI * 2);
    this.ctx.fillStyle = color;
    this.ctx.fill();
  }

  chip(area: readonly [number, number, number, number], label: string, color: string): void {
    const [x, y, width, height] = area;
    this.box(area, height / 2, 'rgba(238,170,77,0.10)', { color, width: 1.5 });
    const size = height > 40 ? 20 : 17;
    const style = { size, minSize: size - 4, color: theme.text, align: 'center' } as const;
    this.text(label, x + width / 2, y + height / 2 + size * 0.36, {
      ...style,
      maxWidth: width - 28,
    });
  }

  /** A round picture, or the first letter of the name if there is none. */
  avatar(image: Image | null, x: number, y: number, radius: number, name: string): void {
    const { ctx } = this;
    this.dot(x, y, radius, '#090806');
    ctx.lineWidth = Math.max(3, radius / 15);
    ctx.strokeStyle = theme.bright;
    ctx.stroke();
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, radius - 8, 0, Math.PI * 2);
    ctx.clip();
    if (image) {
      const scale = ((radius - 8) * 2) / Math.min(image.width, image.height);
      const [width, height] = [image.width * scale, image.height * scale];
      ctx.drawImage(image, x - width / 2, y - height / 2, width, height);
    } else {
      ctx.fillStyle = theme.inset;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
      const [letter = '?'] = [...plain(name)];
      const style = { size: radius * 0.86, color: theme.bright, align: 'center' } as const;
      this.text(letter.toUpperCase(), x, y + radius * 0.3, style);
    }
    ctx.restore();
  }

  private background(): void {
    const { ctx, width, height } = this;
    const base = ctx.createLinearGradient(0, 0, width, height);
    base.addColorStop(0, '#070504');
    base.addColorStop(0.42, '#140904');
    base.addColorStop(1, '#2A1004');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, width, height);
    this.glow(170, 108, 190, 'rgba(201,119,36,0.16)');
    this.glow(width - 180, height - 200, 250, 'rgba(238,170,77,0.09)');
    this.wave(178, 'rgba(238,170,77,0.18)');
    this.wave(height - 290, 'rgba(157,88,26,0.18)');
  }

  private glow(x: number, y: number, radius: number, color: string): void {
    const glow = this.ctx.createRadialGradient(x, y, 0, x, y, radius);
    glow.addColorStop(0, color);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    this.ctx.fillStyle = glow;
    this.ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }

  private wave(y: number, color: string): void {
    const { ctx, width } = this;
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-80, y);
    ctx.bezierCurveTo(width * 0.14, y - 90, width * 0.25, y + 44, width * 0.43, y - 36);
    ctx.bezierCurveTo(width * 0.6, y - 112, width * 0.75, y - 24, width + 80, y - 104);
    ctx.stroke();
  }
}

/** Null for a picture that Discord did not give, or that is not really a picture. */
export async function readImage(data: Uint8Array | null): Promise<Image | null> {
  if (!data) return null;
  try {
    return await loadImage(data);
  } catch {
    // The card shows the first letter of the name instead.
    return null;
  }
}
