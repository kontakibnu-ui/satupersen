/**
 * Affiliate codes (PRD.md AFF-1, AFF-2): 8 lowercase letters and digits, without
 * the ones that look alike when a link is read aloud or copied by hand (0 and o,
 * 1, l and i). Pure, so it runs in the proxy, the server, and tests.
 */

export const CODE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
export const CODE_LENGTH = 8;

/** The same rule as the database check on `affiliates.code`. */
const CODE_PATTERN = /^[a-hjkmnp-z2-9]{8}$/;

export function isAffiliateCode(value: unknown): value is string {
  return typeof value === "string" && CODE_PATTERN.test(value);
}

/** `pick(n)` answers a whole number from 0 to n - 1; the server passes crypto's randomInt. */
export function makeAffiliateCode(pick: (n: number) => number): string {
  return Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[pick(CODE_ALPHABET.length)]).join("");
}

/** The address an affiliate shares: the front page with the code (AFF-1). */
export function affiliateLink(appUrl: string, code: string): string {
  return `${appUrl.replace(/\/+$/, "")}/?ref=${code}`;
}
