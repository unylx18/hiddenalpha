import type { Locale } from "../i18n/locale.ts";
import type { Widen } from "../i18n/widen.ts";
import { guideEn } from "./en.ts";
import { guideId } from "./id.ts";

export type GuideContent = Widen<typeof guideId>;
export const guideContent: Record<Locale, GuideContent> = { id: guideId, en: guideEn };
