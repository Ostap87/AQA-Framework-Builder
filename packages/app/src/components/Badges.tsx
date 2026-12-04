import { useContext } from 'react';
import type { Option } from '@fb/engine';
import { LangContext, useT } from '../i18n/useT.ts';
import type { UiKey } from '../i18n/ui.ts';

interface BadgeSpec {
  kind: string;
  icon: string;
  key: UiKey;
  note?: string;
}

/**
 * Badges for an option: default, paid / freemium, deprecated (+ note), restrictive license (+ note).
 * Each badge is `role="img"` with a full text name in the active language, and shows its short
 * label next to the icon so meaning never depends on the icon alone.
 */
export function Badges({ option }: { option: Option }) {
  const t = useT();
  const lang = useContext(LangContext);
  const badges: BadgeSpec[] = [];
  if (option.default === true) badges.push({ kind: 'default', icon: '⭐', key: 'badge.default' });
  if (option.pricing.model === 'paid') badges.push({ kind: 'paid', icon: '💲', key: 'badge.paid' });
  if (option.pricing.model === 'freemium') badges.push({ kind: 'freemium', icon: '🆓💲', key: 'badge.freemium' });
  if (option.status === 'deprecated') {
    badges.push({ kind: 'deprecated', icon: '⚠', key: 'badge.deprecated', note: option.deprecatedNote?.[lang] });
  }
  if (option.license.restrictive === true) {
    badges.push({ kind: 'restrictive', icon: '⚖', key: 'badge.restrictive', note: option.license.note?.[lang] });
  }
  if (badges.length === 0) return null;

  return (
    <span className="badges">
      {badges.map((b) => {
        const label = t(b.key);
        const name = b.note ? `${label}: ${b.note}` : label;
        return (
          <span key={b.kind} className={`badge badge-${b.kind}`} role="img" aria-label={name} title={name}>
            <span className="badge-icon">{b.icon}</span> {label}
          </span>
        );
      })}
    </span>
  );
}
