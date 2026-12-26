import type { Lang, Option } from '@fb/engine';

/** What the user types and ticks above the options of a long step (plan v5, R-U291). */
export interface OptionFilter {
  text: string;
  freeOnly: boolean;
  hideDeprecated: boolean;
}

export const NO_FILTER: OptionFilter = { text: '', freeOnly: false, hideDeprecated: false };

/** A step with at least this many options offers the filter. */
export const FILTER_FROM = 8;

/** Lower case without accents, so "selenide" finds "Selenide" and the search does not depend on the keyboard. */
const plain = (text: string): string => text.toLowerCase().normalize('NFKD').replace(/\p{Mn}/gu, '');

/** Every word of the text is in the name, the id or the summary (in the UI language), and the ticked conditions hold. */
export function matchesFilter(option: Option, filter: OptionFilter, lang: Lang): boolean {
  if (filter.freeOnly && option.pricing.model !== 'free') return false;
  if (filter.hideDeprecated && option.status === 'deprecated') return false;
  const haystack = plain(`${option.name} ${option.id} ${option.summary[lang]}`);
  return plain(filter.text)
    .split(/\s+/)
    .every((word) => haystack.includes(word));
}
