export type Leaf = { path: string; kind: "string" | "function" };

/** Flat key paths for both dictionaries, so a missing translation fails the unit test. */
export function leaves(value: unknown, path = ""): Leaf[] {
  if (typeof value === "function") return [{ path, kind: "function" }];
  if (typeof value === "string") return [{ path, kind: "string" }];
  if (Array.isArray(value)) return value.flatMap((item, i) => leaves(item, `${path}[${i}]`));
  if (value && typeof value === "object") {
    return Object.keys(value).flatMap(key => leaves((value as Record<string, unknown>)[key], path ? `${path}.${key}` : key));
  }
  throw new Error(`Unexpected dictionary value at ${path || "<root>"}`);
}
