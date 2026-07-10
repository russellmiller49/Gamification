const SLUG_MAX_LENGTH = 60;
const SUFFIX_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"; // no lookalikes

export function slugify(input: string): string {
  const slug = input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "") // strip diacritics
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, SLUG_MAX_LENGTH)
    .replace(/-+$/g, "");
  return slug.length > 0 ? slug : "game";
}

export function randomSlugSuffix(length = 4): string {
  let suffix = "";
  for (let i = 0; i < length; i += 1) {
    suffix += SUFFIX_ALPHABET[Math.floor(Math.random() * SUFFIX_ALPHABET.length)];
  }
  return suffix;
}

export function withSuffix(baseSlug: string): string {
  return `${baseSlug}-${randomSlugSuffix()}`;
}
