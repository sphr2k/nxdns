/**
 * Whether an icon is so dark that it disappears on a dark page. Almost transparent pixels do not count. Bright details
 * are enough to see an icon, and so is a strong color, even a dark blue. Hence the strongest channel, not the luminance.
 */
export function isDark(pixels: ArrayLike<number>): boolean {
  let total = 0;
  let dark = 0;
  let bright = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const [red = 0, green = 0, blue = 0, opacity = 0] = [pixels[i], pixels[i + 1], pixels[i + 2], pixels[i + 3]];
    const alpha = opacity / 255;
    if (alpha < 0.25) continue;
    const strength = Math.max(red, green, blue) / 255;
    total += alpha;
    if (strength < 0.35) dark += alpha;
    if (strength > 0.6) bright += alpha;
  }
  return total > 2 && dark / total >= 0.72 && bright / total < 0.12;
}

const known = new Map<string, boolean>();

export function isDarkImage(image: HTMLImageElement): boolean {
  let dark = known.get(image.src);
  if (dark === undefined) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 16;
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0, 16, 16);
    dark = isDark(context.getImageData(0, 0, 16, 16).data);
    known.set(image.src, dark);
  }
  return dark;
}
