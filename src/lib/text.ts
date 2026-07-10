/**
 * Free-text answer normalization: Unicode NFKC (composes width/compatibility
 * variants), trimmed, internal whitespace collapsed, optionally lowercased.
 * Deliberately does NOT strip diacritics — language-learning content depends
 * on them ("côte" ≠ "cote").
 */
export function normalizeText(
  input: string,
  options: { caseSensitive?: boolean } = {},
): string {
  const collapsed = input.normalize("NFKC").trim().replace(/\s+/g, " ");
  return options.caseSensitive ? collapsed : collapsed.toLowerCase();
}
