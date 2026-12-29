// Selected in OKLCH and stored as the exact sRGB values used for Discord roles.
export const palettes = {
  soft: [
    '#FEADBF',
    '#FFB297',
    '#F0BD7D',
    '#D2CB7D',
    '#A5D89A',
    '#DA7F95',
    '#DB8566',
    '#CA9246',
    '#AAA245',
    '#77B06A',
    '#7EDDC0',
    '#71D9ED',
    '#9CCCFF',
    '#C4BFFE',
    '#EDB0E6',
    '#3FB596',
    '#25B1C8',
    '#64A3E3',
    '#9B92E2',
    '#C783C0',
  ],
  vivid: [
    '#FF98A8',
    '#FF9D7F',
    '#FFA332',
    '#DAB904',
    '#80D362',
    '#FE2F6F',
    '#F64F01',
    '#CB7B00',
    '#A98F04',
    '#46AB01',
    '#01DBA0',
    '#07D1EA',
    '#83C0FF',
    '#B7AFFF',
    '#FF90D1',
    '#0BAA7C',
    '#0AA3B6',
    '#0694FB',
    '#8E76FE',
    '#F031B3',
  ],
  earth: [
    '#FFB0BD',
    '#FFB49B',
    '#F7BC77',
    '#DCCA73',
    '#B4D788',
    '#F68CA1',
    '#F69370',
    '#E5A14B',
    '#C7B144',
    '#99C163',
    '#DC758A',
    '#DD7C59',
    '#CC8A30',
    '#AF9A26',
    '#82A94B',
    '#BC6476',
    '#BD694C',
    '#AF7528',
    '#968320',
    '#6F9040',
  ],
  cool: [
    '#8EDCBA',
    '#7BDAE8',
    '#9FCEFE',
    '#C6C1FE',
    '#E8B5EA',
    '#40CD9B',
    '#07C7DC',
    '#6FB6FE',
    '#ADA3FF',
    '#DE91E2',
    '#00B583',
    '#0EADBF',
    '#339EFE',
    '#9785FB',
    '#CD70D3',
    '#079C71',
    '#0B96A5',
    '#0087E8',
    '#8368F3',
    '#BD4FC5',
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
  return y / (luminance('#313338') + 0.05) >= 3 && 1.05 / y >= 1.6;
}
