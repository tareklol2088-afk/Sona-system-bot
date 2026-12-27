// Selected in OKLCH and stored as the exact sRGB values used for Discord roles.
export const palettes = {
  soft: [
    '#BD787E',
    '#D38E7D',
    '#EAA48F',
    '#B58453',
    '#CEB373',
    '#A29F5C',
    '#A9AA94',
    '#9BC188',
    '#809681',
    '#67AF90',
    '#6AC5BC',
    '#3F9FA3',
    '#64B1D1',
    '#6493C3',
    '#9AB6EE',
    '#959AAE',
    '#AB98D5',
    '#A77DB0',
    '#C9AEC6',
    '#CD8EB0',
  ],
  vivid: [
    '#F71C81',
    '#FE2D17',
    '#E88669',
    '#C06804',
    '#F5A618',
    '#AFAA31',
    '#838700',
    '#1FD212',
    '#04A930',
    '#33CD95',
    '#08AB9D',
    '#3FC5E2',
    '#238EBE',
    '#4BA4FE',
    '#5071FD',
    '#AEA8FF',
    '#A959FE',
    '#EF83FD',
    '#FD0FED',
    '#B06593',
  ],
  earth: [
    '#FE8F9B',
    '#B56868',
    '#F17169',
    '#D09287',
    '#D76039',
    '#FD8E57',
    '#E6A888',
    '#BC8459',
    '#B86B13',
    '#E08708',
    '#8B7D6A',
    '#ECAA22',
    '#B7AD9A',
    '#C29C01',
    '#937C19',
    '#9A9882',
    '#BCBA69',
    '#919A41',
    '#9CB52A',
    '#6A8A02',
  ],
  cool: [
    '#1FB663',
    '#1B9666',
    '#16CDA7',
    '#64A193',
    '#83C1BB',
    '#0DBABC',
    '#4B8990',
    '#0BA1BF',
    '#2EC4F7',
    '#78A8C5',
    '#0484CA',
    '#0195FB',
    '#70A4FD',
    '#3B76F8',
    '#ACB3E7',
    '#8166FF',
    '#8676B7',
    '#B284FD',
    '#BC4FF4',
    '#E899FA',
  ],
} as const;

export function luminance(hex: string): number {
  const linear = (offset: number) => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(1) + 0.7152 * linear(3) + 0.0722 * linear(5);
}

export function readable(hex: string): boolean {
  const y = luminance(hex) + 0.05;
  return y / (luminance('#313338') + 0.05) >= 3 && 1.05 / y >= 2;
}

export function digitColor(hex: string) {
  const y = luminance(hex) + 0.05;
  return y / 0.05 >= 1.05 / y ? '#000000' : '#FFFFFF';
}
