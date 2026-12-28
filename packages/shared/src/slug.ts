// The slug is the daycare's public address: minispot.ca/garderie-des-lilas
// Rules (also enforced by a CHECK constraint in the database): lowercase
// letters, digits and single hyphens, 3 to 60 characters.

export const SLUG_MIN_LENGTH = 3;
export const SLUG_MAX_LENGTH = 60;
export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Words that would clash with the app's own pages or confuse visitors. */
export const RESERVED_SLUGS: ReadonlySet<string> = new Set([
  "about",
  "admin",
  "api",
  "app",
  "assets",
  "auth",
  "dashboard",
  "help",
  "health",
  "login",
  "logout",
  "mail",
  "minispot",
  "pricing",
  "privacy",
  "public",
  "register",
  "settings",
  "signup",
  "static",
  "support",
  "terms",
  "www",
]);

/**
 * "Garderie Les Petits Érables!" → "garderie-les-petits-erables"
 * Accents are removed, anything that is not a letter or digit becomes a hyphen.
 */
export function slugify(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // é → e (removes the accent marks NFD split off)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, SLUG_MAX_LENGTH)
    .replace(/-+$/, "");
}

export function isValidSlug(slug: string): boolean {
  return (
    slug.length >= SLUG_MIN_LENGTH &&
    slug.length <= SLUG_MAX_LENGTH &&
    SLUG_PATTERN.test(slug) &&
    !RESERVED_SLUGS.has(slug)
  );
}

/**
 * Candidate slugs in the order we try them: the base, then -2, -3, …
 * A base that is too short or reserved gets a "garderie-" prefix first.
 */
export function slugCandidates(name: string, count = 20): string[] {
  let base = slugify(name);
  if (base.length < SLUG_MIN_LENGTH || RESERVED_SLUGS.has(base)) {
    base = slugify(`garderie ${base}`);
  }
  const candidates = [base];
  for (let i = 2; candidates.length < count; i++) {
    const suffix = `-${i}`;
    candidates.push(base.slice(0, SLUG_MAX_LENGTH - suffix.length).replace(/-+$/, "") + suffix);
  }
  return candidates;
}
