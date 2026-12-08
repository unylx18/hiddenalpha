import { enDict } from "./en.ts";
import { idDict } from "./id.ts";
import type { Locale } from "./locale.ts";
import type { Widen } from "./widen.ts";

export type Dictionary = Widen<typeof idDict>;

export const dictionary: Record<Locale, Dictionary> = {
  id: idDict,
  en: enDict,
};

export function messages(locale: Locale): Dictionary {
  return dictionary[locale];
}
