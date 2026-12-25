import type { CSSProperties } from "react";

/** Typed helper for inline CSS variables. Kept outside client files so server components can call it. */
export const vars = (v: Record<`--${string}`, string | number>) => v as CSSProperties;
