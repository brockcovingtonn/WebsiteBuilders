type Rgb = [number, number, number];

const toRgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const toHex = (c: Rgb) => "#" + c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");

function luminance(hex: string) {
  const [r, g, b] = toRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Text colour that reads on top of `bg`. */
export const textOn = (bg: string) => (contrast(bg, "#ffffff") >= 4.5 ? "#ffffff" : contrast(bg, "#14171a") >= 4.5 ? "#14171a" : contrast(bg, "#ffffff") > contrast(bg, "#14171a") ? "#ffffff" : "#14171a");

/** Darkens a colour just enough to be readable as text on a light page. */
export function inkOf(hex: string, bg = "#f4f4f2") {
  let c = toRgb(hex);
  for (let i = 0; i < 30 && contrast(toHex(c), bg) < 4.6; i++) c = c.map((v) => v * 0.92) as Rgb;
  return toHex(c);
}

export function mix(a: string, b: string, amount: number) {
  const [x, y] = [toRgb(a), toRgb(b)];
  return toHex(x.map((v, i) => v * amount + y[i] * (1 - amount)) as Rgb);
}

/** Lightens a colour just enough to stand out on a dark page. */
export function glowOf(hex: string, bg: string, min: number) {
  let c = hex;
  for (let i = 0; i < 30 && contrast(c, bg) < min; i++) c = mix(c, "#ffffff", 0.9);
  return c;
}
