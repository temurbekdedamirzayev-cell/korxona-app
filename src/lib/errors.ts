import type { Dict } from "./i18n";

type Leaf<T, P extends string = ""> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : Leaf<T[K], `${P}${K}.`>;
}[keyof T & string];
export type DictKey = Leaf<Dict>;

/** An error whose message is safe to show to the end user. `key` is an i18n path. */
export class AppError extends Error {
  constructor(
    public key: DictKey,
    public detail?: string,
  ) {
    super(key);
  }
}

export function translate(t: Dict, key: string): string {
  const v = key.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], t);
  return typeof v === "string" ? v : key;
}
