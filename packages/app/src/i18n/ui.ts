import type { I18n, Lang } from '@fb/engine';

/**
 * UI chrome strings. Catalog texts (`I18n` fields) come from the catalog itself; the generated
 * project is always English. `{name}` placeholders are filled by `translate`.
 */
const en = {
  'app.title': 'AQA Framework Builder',
  'nav.back': 'Back',
  'nav.next': 'Next',
  'nav.build': 'Build',
  'step.project': 'Project',
  'lang.label': 'Language',
  'lang.en': 'English',
  'lang.uk': 'Українська',
  'action.export': 'Export',
  'action.import': 'Import',
  'action.copyLink': 'Copy link',
  'nav.steps': 'Wizard steps',
  'nav.compact': 'Step {current} of {total}: {title}',
  'status.complete': 'Complete',
  'status.requiredEmpty': 'Required, not chosen',
  'status.issue': 'Needs attention',
  'hint.single': 'Choose one',
  'hint.singleOptional': 'Choose one or none',
  'hint.multi': 'Choose any',
  'option.none': 'None',
  'option.noneSummary': 'Skip this step.',
  'option.why': 'Why choose it',
  'option.docs': 'Documentation',
  'option.newTab': '(opens in a new tab)',
  'option.unavailable': 'Not available right now:',
  'option.goToStep': 'Go to step {title}',
  'option.alternatives': 'Alternatives: {names}',
  'badge.default': 'Default',
  'badge.paid': 'Paid',
  'badge.freemium': 'Freemium',
  'badge.deprecated': 'Deprecated',
  'badge.restrictive': 'Restrictive license',
  'project.placeholder': 'Project details come next.',
  'notice.more': 'and {count} more',
  'notice.dismiss': 'Dismiss',
  'notice.dropped': 'Skipped {count} item(s) that this catalog does not know: {items}',
  'error.import.invalidJson': 'The file is not valid JSON.',
  'error.import.notSelection': 'The file does not contain a framework selection (the "choices" object is missing).',
  'error.import.unsupportedFormat': 'The file has an unsupported format or a newer format version.',
  'error.share.noConfig': 'The link does not contain a configuration.',
  'error.share.invalid': 'The link is damaged or cannot be read.',
} as const;

export type UiKey = keyof typeof en;

const uk: Record<UiKey, string> = {
  'app.title': 'Конструктор AQA-фреймворку',
  'nav.back': 'Назад',
  'nav.next': 'Далі',
  'nav.build': 'Зібрати',
  'step.project': 'Проєкт',
  'lang.label': 'Мова',
  'lang.en': 'English',
  'lang.uk': 'Українська',
  'action.export': 'Експортувати',
  'action.import': 'Імпортувати',
  'action.copyLink': 'Скопіювати посилання',
  'nav.steps': 'Кроки майстра',
  'nav.compact': 'Крок {current} з {total}: {title}',
  'status.complete': 'Готово',
  'status.requiredEmpty': 'Обов’язковий, нічого не вибрано',
  'status.issue': 'Потребує уваги',
  'hint.single': 'Виберіть один варіант',
  'hint.singleOptional': 'Виберіть один варіант або жодного',
  'hint.multi': 'Виберіть будь-які варіанти',
  'option.none': 'Жодного',
  'option.noneSummary': 'Пропустити цей крок.',
  'option.why': 'Чому варто обрати',
  'option.docs': 'Документація',
  'option.newTab': '(відкриється в новій вкладці)',
  'option.unavailable': 'Зараз недоступно:',
  'option.goToStep': 'Перейти до кроку «{title}»',
  'option.alternatives': 'Альтернативи: {names}',
  'badge.default': 'За замовчуванням',
  'badge.paid': 'Платний',
  'badge.freemium': 'Freemium (частково безплатний)',
  'badge.deprecated': 'Застарілий',
  'badge.restrictive': 'Ліцензія з обмеженнями',
  'project.placeholder': 'Далі — дані проєкту.',
  'notice.more': 'і ще {count}',
  'notice.dismiss': 'Закрити',
  'notice.dropped': 'Пропущено елементів, невідомих цьому каталогу: {count}. Це: {items}',
  'error.import.invalidJson': 'Файл не є коректним JSON.',
  'error.import.notSelection': 'У файлі немає вибору фреймворку (відсутній об’єкт "choices").',
  'error.import.unsupportedFormat': 'Файл має непідтримуваний формат або новішу версію формату.',
  'error.share.noConfig': 'У посиланні немає конфігурації.',
  'error.share.invalid': 'Посилання пошкоджене або його неможливо прочитати.',
};

export const UI: Record<Lang, Record<UiKey, string>> = { en, uk };

/** A UI string in both languages, for messages produced outside React (model errors). */
export function uiMessage(key: UiKey): I18n {
  return { en: UI.en[key], uk: UI.uk[key] };
}
