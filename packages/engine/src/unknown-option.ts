import { closest } from './closest.ts';
import type { Catalog, I18n, StepId } from './types.ts';

export interface UnknownOptionHint {
  reason: I18n;
  /** The step whose `implicitDefault` (Maven, npm, uv) the id names: it is chosen by leaving that step empty. */
  implicitDefaultOf?: StepId;
}

const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** Why the catalog does not know `optionId` (written under `stepId`, when given), and what to write instead. */
export function explainUnknownOption(catalog: Catalog, optionId: string, stepId?: StepId): UnknownOptionHint {
  const steps = [...catalog.steps].sort((a, b) => a.order - b.order);
  const visible = catalog.options.filter((o) => o.status !== 'hidden');
  const idsOf = (id: StepId) => visible.filter((o) => o.step === id).map((o) => o.id).join(', ');

  const wanted = plain(optionId);
  const implicit = steps.find((s) => s.implicitDefault !== undefined && plain(s.implicitDefault.title.en) === wanted);
  if (implicit !== undefined) {
    const { title } = implicit.implicitDefault!;
    const others = idsOf(implicit.id);
    const elsewhere = stepId !== undefined && stepId !== implicit.id;
    return {
      implicitDefaultOf: implicit.id,
      reason: {
        en: `${title.en} is what step "${implicit.id}" uses when nothing is chosen there, so it has no option id: leave "${implicit.id}" out or empty${others === '' ? '' : ` (other choices: ${others})`}.${elsewhere ? ` Remove it from step "${stepId}".` : ''}`,
        uk: `${title.uk} — те, що крок "${implicit.id}" використовує, коли там нічого не обрано, тож id опції він не має: не вказуйте "${implicit.id}" або лишіть порожнім${others === '' ? '' : ` (інші варіанти: ${others})`}.${elsewhere ? ` Приберіть його з кроку "${stepId}".` : ''}`,
      },
    };
  }

  const step = steps.find((s) => s.id === stepId);
  const noStep: I18n | undefined =
    stepId === undefined || step !== undefined ? undefined : { en: `There is no step "${stepId}"`, uk: `Кроку "${stepId}" немає` };
  const own = visible.find((o) => o.id === optionId);
  if (own !== undefined && stepId !== undefined) {
    return {
      reason: noStep
        ? { en: `${noStep.en}; "${own.id}" belongs to step "${own.step}".`, uk: `${noStep.uk}; "${own.id}" належить до кроку "${own.step}".` }
        : { en: `"${own.id}" belongs to step "${own.step}", not to "${stepId}".`, uk: `"${own.id}" належить до кроку "${own.step}", а не "${stepId}".` },
    };
  }

  // The step's own options first, then the whole catalog.
  const pools = [visible.filter((o) => o.step === step?.id), visible];
  const near =
    pools.map((pool) => pool.find((o) => plain(o.id) === wanted || plain(o.name) === wanted)?.id).find((id) => id !== undefined) ??
    pools.map((pool) => closest(optionId, pool.map((o) => o.id))).find((id) => id !== undefined);
  if (near !== undefined) {
    const where = visible.find((o) => o.id === near)!.step;
    const other = where === step?.id || stepId === undefined ? { en: '', uk: '' } : { en: ` It belongs to step "${where}".`, uk: ` Вона належить до кроку "${where}".` };
    return { reason: { en: `Did you mean "${near}"?${other.en}`, uk: `Можливо, малася на увазі опція "${near}"?${other.uk}` } };
  }
  if (step !== undefined) {
    const ids = idsOf(step.id);
    return {
      reason:
        ids === ''
          ? { en: `Step "${step.id}" has no options to choose.`, uk: `Крок "${step.id}" не має опцій для вибору.` }
          : { en: `The options of step "${step.id}" are: ${ids}.`, uk: `Опції кроку "${step.id}": ${ids}.` },
    };
  }
  const start = noStep ?? { en: `It is not in the ${catalog.language} catalog`, uk: `Її немає в каталозі ${catalog.language}` };
  const list = steps.map((s) => s.id).join(', ');
  return { reason: { en: `${start.en}. The steps are: ${list}.`, uk: `${start.uk}. Кроки: ${list}.` } };
}
