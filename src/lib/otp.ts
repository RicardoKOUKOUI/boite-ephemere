const LABELED =
  /(?:code(?:\s+de)?(?:\s+v[ée]rification|\s+confirmation|\s+s[ée]curit[ée]|\s+otp)?|otp|pin|passcode|one[-\s]?time(?:\s+password)?|v[ée]rification|confirmation|security\s+code|login\s+code)[^\dA-Za-z]{0,24}([A-Z0-9]{4,8}|\d{3}[\s-]\d{3}|\d{4,8})/i;

const GROUPED = /\b(\d{3}[\s-]\d{3})\b/;
const SIX_DIGIT = /\b(\d{6})\b/g;
const FOUR_TO_EIGHT = /\b(\d{4,8})\b/g;
const ALNUM = /\b([A-Z0-9]{6,8})\b/g;

function normalize(code: string): string {
  return code.replace(/[\s-]/g, "").toUpperCase();
}

function unique(values: string[]): string[] {
  return [...new Set(values.map(normalize).filter(Boolean))];
}

export function extractOtp(...parts: Array<string | null | undefined>): string | null {
  const text = parts
    .filter((part): part is string => Boolean(part && part.trim()))
    .join("\n")
    .replace(/<[^>]+>/g, " ");

  if (!text.trim()) return null;

  const labeled = text.match(LABELED);
  if (labeled?.[1] && /\d/.test(labeled[1])) return normalize(labeled[1]);

  const grouped = text.match(GROUPED);
  if (grouped?.[1]) return normalize(grouped[1]);

  const six = unique([...text.matchAll(SIX_DIGIT)].map((m) => m[1]));
  if (six.length === 1) return six[0];

  const numeric = unique([...text.matchAll(FOUR_TO_EIGHT)].map((m) => m[1])).filter(
    (code) => !/^20\d{2}$/.test(code),
  );
  if (numeric.length === 1 && numeric[0].length >= 4) return numeric[0];

  const alnum = unique([...text.matchAll(ALNUM)].map((m) => m[1])).filter(
    (code) => /\d/.test(code) && /[A-Z]/.test(code),
  );
  if (alnum.length === 1) return alnum[0];

  return null;
}
