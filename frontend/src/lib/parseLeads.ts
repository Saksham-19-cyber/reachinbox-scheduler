const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

/** Pull every email address out of CSV / plain text, lower-cased and de-duplicated, in order. */
export function extractEmails(text: string): string[] {
  const seen = new Set<string>();
  for (const match of text.match(EMAIL_RE) ?? []) seen.add(match.toLowerCase());
  return [...seen];
}

export const isEmail = (s: string) => new RegExp(`^${EMAIL_RE.source}$`, "i").test(s.trim());
