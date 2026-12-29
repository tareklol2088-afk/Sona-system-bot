import { createCanvas, loadImage } from '@napi-rs/canvas';
import { expect, it } from 'vitest';
import { drawColorsCard } from './card.js';
import { palettes } from './palettes.js';

it.each([
  [1, 336],
  [7, 464],
  [20, 720],
  [43, 1360],
])('fits %i colors with equal side and bottom margins', async (count, height) => {
  const image = await loadImage(
    await drawColorsCard({
      title: 'الألوان',
      colors: [...palettes.soft, ...palettes.vivid, ...palettes.cool].slice(0, count),
      shape: 'round',
      transparent: true,
    }),
  );
  expect([image.width, image.height]).toEqual([1000, height]);
  const ctx = createCanvas(image.width, image.height).getContext('2d');
  ctx.drawImage(image, 0, 0);
  const pixel = (x: number, y: number) => [...ctx.getImageData(x, y, 1, 1).data];
  expect(pixel(900, 180)).toEqual([254, 173, 191, 255]);
  expect(pixel(944, 220)[3]).toBe(0);
  expect(pixel(900, height - 57)[3]).toBe(255);
  expect(pixel(900, height - 56)[3]).toBe(0);
  if (count >= 5) {
    expect(pixel(55, 220)[3]).toBe(0);
    expect(pixel(56, 220)).toEqual([165, 216, 154, 255]);
  }
});

it('draws a white digit on a dark circle and leaves its corners clear', async () => {
  const image = await loadImage(
    await drawColorsCard({
      title: 'الألوان',
      colors: ['#142133'],
      shape: 'circle',
      transparent: true,
    }),
  );
  const ctx = createCanvas(image.width, image.height).getContext('2d');
  ctx.drawImage(image, 0, 0);
  expect(ctx.getImageData(812, 174, 1, 1).data[3]).toBe(0);
  const { data } = ctx.getImageData(830, 190, 60, 60);
  expect(
    data.some((red, i) => i % 4 === 0 && red === 255 && data[i + 1] === 255 && data[i + 2] === 255),
  ).toBe(true);
});
