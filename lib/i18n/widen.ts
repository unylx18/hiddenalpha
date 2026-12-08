/** Turn string literals into `string` while keeping keys, tuple lengths and function arguments. */
export type Widen<T> =
  T extends (...args: infer A) => infer R
    ? (...args: A) => R extends string ? string : Widen<R>
    : T extends readonly unknown[]
      ? number extends T["length"]
        ? readonly Widen<T[number]>[]
        : { [K in keyof T]: Widen<T[K]> }
      : T extends string
        ? string
        : T extends number
          ? number
          : T extends boolean
            ? boolean
            : T extends object
              ? { [K in keyof T]: Widen<T[K]> }
              : T;
