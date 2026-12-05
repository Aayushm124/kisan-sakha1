/**
 * Tiny typed translations, no library.
 *
 * Each section file pairs English with Hindi through `section(en, hi)`. The
 * Hindi object must have exactly the same keys as the English one, so a
 * missing or misspelt translation fails the TypeScript build instead of
 * showing a raw key on the site.
 */

export type Lang = "en" | "hi";

export const LANGS: { code: Lang; label: string; short: string }[] = [
  { code: "en", label: "English", short: "EN" },
  { code: "hi", label: "हिन्दी", short: "हि" },
];

/** Same keys and nesting as T, every value a string. */
export type Shape<T> = { [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };

export interface Section<T> {
  en: T;
  hi: Shape<T>;
}

export function section<const T extends Record<string, unknown>>(en: T, hi: Shape<T>): Section<T> {
  return { en, hi };
}

/** "a.b.c" paths to every string in a nested object. */
export type Leaves<T, Prefix extends string = ""> = {
  [K in keyof T & string]: T[K] extends string ? `${Prefix}${K}` : Leaves<T[K], `${Prefix}${K}.`>;
}[keyof T & string];

export type Vars = Record<string, string | number>;

/** Replaces {name} placeholders. Unknown placeholders are left as they are. */
export function interpolate(template: string, vars?: Vars) {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match));
}

export function lookup(tree: unknown, path: string): string | undefined {
  let node = tree;
  for (const part of path.split(".")) {
    if (node === null || typeof node !== "object") return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === "string" ? node : undefined;
}
