import { useContext } from 'react';
import type { I18n, Option } from '@fb/engine';
import { LangContext, useT } from '../i18n/useT.ts';
import type { UiKey } from '../i18n/ui.ts';
import type { Popularity } from '../model/popularity.ts';

interface BadgeSpec {
  kind: string;
  icon: string;
  key: UiKey;
  vars?: Record<string, string>;
  note?: string;
}

const POPULAR: Record<Popularity['measure'], UiKey> = { npm: 'badge.popularNpm', pypi: 'badge.popularPypi', nuget: 'badge.popularNuget', stars: 'badge.popularStars' };

const DEFAULT_BADGE: BadgeSpec = { kind: 'default', icon: '⭐', key: 'badge.default' };

/**
 * Badges for an option: default, recommended for the domain (💡, plan 3l), paid / freemium, deprecated (+ note),
 * restrictive license (+ note), stale facts (+ age).
 * Each badge is `role="img"` with a full text name in the active language, and shows its short
 * label next to the icon so meaning never depends on the icon alone.
 */
export function Badges({
  option,
  warnings = [],
  stale,
  recommendedFor,
  popularity,
}: {
  option: Option;
  warnings?: I18n[];
  stale?: { date: string; days: number };
  /** The title of the chosen domain when it recommends this option. */
  recommendedFor?: string;
  /** Set for the most downloaded or starred option of a step whose options are comparable (plan v5). */
  popularity?: Popularity | undefined;
}) {
  const t = useT();
  const lang = useContext(LangContext);
  const badges: BadgeSpec[] = [];
  if (option.default === true) badges.push(DEFAULT_BADGE);
  if (recommendedFor !== undefined) {
    badges.push({ kind: 'recommended', icon: '💡', key: 'badge.recommended', vars: { domain: recommendedFor } });
  }
  if (popularity !== undefined) {
    badges.push({
      kind: 'popular',
      icon: '📈',
      key: POPULAR[popularity.measure],
      note: t(popularity.measure === 'stars' ? 'badge.popularStarsNote' : popularity.measure === 'nuget' ? 'badge.popularTotalDownloadsNote' : 'badge.popularDownloadsNote', {
        count: popularity.count.toLocaleString(lang),
        compared: popularity.compared,
        date: popularity.collectedAt,
      }),
    });
  }
  if (option.pricing.model === 'paid') badges.push({ kind: 'paid', icon: '💲', key: 'badge.paid' });
  if (option.pricing.model === 'freemium') badges.push({ kind: 'freemium', icon: '🆓💲', key: 'badge.freemium' });
  if (option.status === 'deprecated') {
    badges.push({ kind: 'deprecated', icon: '⚠', key: 'badge.deprecated', note: option.deprecatedNote?.[lang] });
  }
  // Looks like `deprecated` (a warning that does not block) but has its own text and the combination's reason.
  warnings.forEach((w) => {
    badges.push({ kind: 'caveat', icon: '⚠', key: 'badge.caveat', note: w[lang] });
  });
  if (option.license.restrictive === true) {
    badges.push({ kind: 'restrictive', icon: '⚖', key: 'badge.restrictive', note: option.license.note?.[lang] });
  }
  if (stale !== undefined) {
    badges.push({ kind: 'stale', icon: '\u23F3', key: 'badge.stale', note: t('badge.staleNote', { date: stale.date, days: stale.days }) });
  }
  if (badges.length === 0) return null;

  return (
    <span className="badges">
      {badges.map((b, i) => (
        <BadgeView key={`${b.kind}-${i}`} spec={b} />
      ))}
    </span>
  );
}

function BadgeView({ spec }: { spec: BadgeSpec }) {
  const t = useT();
  const label = t(spec.key, spec.vars);
  const name = spec.note ? `${label}: ${spec.note}` : label;
  return (
    <span className={`badge badge-${spec.kind}`} role="img" aria-label={name}>
      <span className="badge-icon">{spec.icon}</span> {label}
    </span>
  );
}

/** The "Default" badge alone, for a step's implicit default (plan y4b), which is not an option. */
export function DefaultBadge() {
  return (
    <span className="badges">
      <BadgeView spec={DEFAULT_BADGE} />
    </span>
  );
}

/** The ⚠ caveat badges (one per `warnWith` reason) of an option, e.g. in the Summary. */
export function CaveatBadges({ warnings }: { warnings: I18n[] }) {
  const lang = useContext(LangContext);
  if (warnings.length === 0) return null;
  return (
    <span className="badges">
      {warnings.map((w, i) => (
        <BadgeView key={i} spec={{ kind: 'caveat', icon: '⚠', key: 'badge.caveat', note: w[lang] }} />
      ))}
    </span>
  );
}
