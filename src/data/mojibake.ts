// Windows-1252 characters in 0x80–0x9F, mapped back to their byte values.
const CP1252: Record<number, number> = {
  0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87,
  0x02c6: 0x88, 0x2030: 0x89, 0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91,
  0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98,
  0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b, 0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f,
};

/** Typical signs of UTF-8 read as Windows-1252/Latin-1: "Ã¶" for "ö", "â€“" for "–". */
const SUSPECT = /[ÂÃ][\u0080-¿–—‘-„†-•…‰‹›€™ŒœŠšŸŽžƒˆ˜]|â€/;

/**
 * Repairs text whose UTF-8 bytes were decoded as Windows-1252 (e.g. "MalmÃ¶" -> "Malmö"),
 * which happens when a CSV is opened in a spreadsheet with the wrong encoding. Returns the
 * input unchanged if it does not look garbled or cannot be repaired cleanly.
 */
export function fixMojibake(text: string): string {
  if (!SUSPECT.test(text)) return text;
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    const b = c <= 0xff ? c : CP1252[c];
    if (b === undefined) return text; // a character that cannot come from cp1252: not mojibake
    bytes[i] = b;
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return text;
  }
}
