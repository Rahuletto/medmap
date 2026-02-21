export const APP_FONTS = {
  regular: 'SFProDisplay-Regular',
  semibold: 'SFProDisplay-Semibold',
} as const;

const HEADING_VARIANTS = new Set(['h1', 'h2', 'h3', 'h4']);

export function getFontFamilyForText({
  className,
  variant,
}: {
  className?: string;
  variant?: string;
}) {
  if (!className) return APP_FONTS.regular;

  if (/\bfont-mono\b/.test(className)) {
    return undefined;
  }

  if (variant && HEADING_VARIANTS.has(variant)) {
    return APP_FONTS.semibold;
  }

  if (/\bfont-(semibold|bold|extrabold|black)\b/.test(className)) {
    return APP_FONTS.semibold;
  }

  if (/\btext-(2xl|3xl|4xl|5xl)\b/.test(className) || /\btext-\[\d+px\]\b/.test(className)) {
    return APP_FONTS.semibold;
  }

  return APP_FONTS.regular;
}
