import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Catalog, Preset } from '@fb/engine';
import { loadCatalogFromDir } from '../src/fs-catalog.ts';

// Plan y2: the legal and DRM wording of the government, media, edtech and medical presets. The full expected texts are
// here on purpose: a wrong date, law or browser would otherwise pass as long as it is the same in every language.
// Change them only together with a new check of the sources (docs/decisions.md, R-J620 and after).

const ROOT = join(import.meta.dirname, '..', '..', '..');
const LANGUAGES = ['java', 'typescript', 'python', 'csharp'] as const;
const IDS = ['government', 'media', 'edtech', 'medical'] as const;
type Language = (typeof LANGUAGES)[number];
type Text = { en: string; uk: string };

/** Government, note 1 (F1). */
const GOV: Text = {
  en: [
    'Accessibility is a legal requirement: WCAG 2.1 AA through EN 301 549 for public-sector sites and apps in the',
    'EU (Directive 2016/2102; WCAG 2.2 is the current W3C recommendation); in the US, WCAG 2.0 AA for federal',
    'agencies (Section 508) and WCAG 2.1 AA for state and local governments (ADA Title II rule, from 26 April 2027,',
    'or from 26 April 2028 for populations under 50,000 and special districts). axe-core finds only part of the',
    'failures automatically: plan manual audits with screen readers and keyboard-only checks, and publish the',
    'accessibility statement the EU directive requires.',
  ].join(' '),
  uk: [
    'Доступність — вимога закону: WCAG 2.1 AA через EN 301 549 для сайтів і застосунків публічного сектору в ЄС',
    '(директива 2016/2102; WCAG 2.2 — чинна рекомендація W3C); у США — WCAG 2.0 AA для федеральних відомств',
    '(Section 508) і WCAG 2.1 AA для органів влади штатів і місцевого самоврядування (правило ADA Title II, з 26',
    'квітня 2027 року, а для громад із населенням менш ніж 50 000 і спеціальних округів — з 26 квітня 2028 року).',
    'axe-core автоматично знаходить лише частину порушень: плануйте ручні аудити зі зчитувачами екрана й перевірки',
    'лише з клавіатури та публікуйте заяву про доступність, якої вимагає директива ЄС.',
  ].join(' '),
};
/** Government, both axe reasons (F1). */
const GOV_AXE: Text = {
  en: [
    'EU public sector: WCAG 2.1 AA (EN 301 549). US: WCAG 2.0 AA for federal agencies (Section 508), WCAG 2.1 AA',
    'for state and local governments (ADA Title II, from April 2027).',
  ].join(' '),
  uk: [
    'Публічний сектор ЄС: WCAG 2.1 AA (EN 301 549). США: WCAG 2.0 AA для федеральних відомств (Section 508), WCAG',
    '2.1 AA для органів влади штатів і місцевого самоврядування (ADA Title II, з квітня 2027 року).',
  ].join(' '),
};
/** Media, note 1: the DRM map (F2, F11). */
const DRM_MAP: Text = {
  en: [
    'DRM depends on the browser and the device: Widevine works in Chrome, Edge, Firefox and on Android; PlayReady',
    'in Edge on Windows, on Xbox and on smart TVs; FairPlay only in Safari and on Apple devices.',
  ].join(' '),
  uk: [
    'DRM залежить від браузера й пристрою: Widevine працює в Chrome, Edge, Firefox і на Android; PlayReady — в Edge',
    'на Windows, на Xbox і смарт-ТВ; FairPlay — лише в Safari й на пристроях Apple.',
  ].join(' '),
};
/** Media, note 2, before the how-to of the language (F2). */
const DRM_BEFORE: Text = {
  en: [
    "Playwright's own Chromium, Firefox and WebKit builds have no Widevine, PlayReady or FairPlay, and Playwright",
    'cannot drive branded Firefox or Safari, so its default Firefox and WebKit runs do not test Widevine, PlayReady',
    'or FairPlay playback. Run Widevine checks in branded Chrome or Edge, PlayReady checks in Edge on Windows and',
    "FairPlay checks in Safari on macOS or iOS, or use real devices, each with the DRM vendor's test licence",
    'server.',
  ].join(' '),
  uk: [
    'Власні збірки Chromium, Firefox і WebKit від Playwright не мають Widevine, PlayReady чи FairPlay, а Playwright',
    'не може керувати фірмовими Firefox і Safari, тож його прогони за замовчуванням у Firefox і WebKit не перевіряють',
    'відтворення з Widevine, PlayReady чи FairPlay. Перевірки Widevine запускайте у фірмових збірках (каналах)',
    'Chrome чи Edge, PlayReady — в Edge на Windows, FairPlay — у Safari на macOS чи iOS. Інший варіант — справжні',
    'пристрої. Щоразу працюйте з тестовим сервером ліцензій постачальника DRM.',
  ].join(' '),
};
/** Media, note 2, after the how-to. */
const DRM_AFTER: Text = {
  en: "Measure start-up time and rebuffering with the player's events or a real-device service, not with unit tests.",
  uk: [
    'Час запуску відтворення й повторну буферизацію вимірюйте за подіями плеєра або через сервіс із реальними',
    'пристроями, а не за допомогою модульних тестів.',
  ].join(' '),
};
/** Media, the webkit reason (F4). */
const WEBKIT: Text = {
  en: [
    'Safari plays HLS natively; test the WebKit path too, on macOS for video playback (FairPlay DRM still needs',
    'real Safari).',
  ].join(' '),
  uk: [
    'Safari відтворює HLS нативно; перевіряйте також у WebKit, для відтворення відео — на macOS (DRM FairPlay',
    'однаково потребує справжнього Safari).',
  ].join(' '),
};
/** Media, both axe reasons (F8). */
const MEDIA_AXE: Text = {
  en: 'The European Accessibility Act covers services giving access to audiovisual media.',
  uk: 'Європейський акт про доступність охоплює сервіси доступу до аудіовізуальних медіа.',
};
/** EdTech, note 1 (F8). */
const EDTECH: Text = {
  en: [
    'Which accessibility law applies depends on who runs the platform: public universities and schools fall under',
    'Directive 2016/2102 in the EU (WCAG 2.1 AA via EN 301 549; Member States may exempt schools, except for',
    'essential online administrative functions) and under ADA Title II in the US (WCAG 2.1 AA from April 2027 or',
    '2028, depending on population). Section 508 binds only US federal agencies. The European Accessibility Act has',
    'no education category but may apply depending on the product or service (e.g. e-commerce, e-books). Automated',
    'axe checks find only part of the issues, so plan manual screen-reader checks too.',
  ].join(' '),
  uk: [
    'Які закони про доступність застосовуються, залежить від того, хто керує платформою: державні й комунальні',
    'університети та школи в ЄС підпадають під директиву 2016/2102 (WCAG 2.1 AA через EN 301 549; держави-члени',
    "можуть виключити школи з її дії, але не контент, пов'язаний з основними адміністративними онлайн-функціями), а",
    'в США — під ADA Title II (WCAG 2.1 AA з квітня 2027 або 2028 року, залежно від чисельності населення). Section',
    "508 зобов'язує лише федеральні відомства США. Європейський акт про доступність не має окремої категорії для",
    'освіти, але може застосовуватися залежно від продукту чи послуги (наприклад, електронна комерція, електронні',
    'книги). Автоматичні перевірки axe знаходять лише частину проблем, тож плануйте й ручні перевірки зі зчитувачем',
    'екрана.',
  ].join(' '),
};
/** Medical, note 2 (F8). */
const MEDICAL: Text = {
  en: [
    'Patient portals are often covered by accessibility law: in the US, providers that receive HHS funding must',
    'meet WCAG 2.1 AA under the Section 504 rule from 11 May 2027 (10 May 2028 with fewer than 15 employees), and',
    'public hospitals under ADA Title II; in the EU, public hospitals fall under Directive 2016/2102 (WCAG 2.1 AA',
    'via EN 301 549). The European Accessibility Act has no healthcare category but may apply depending on the',
    'product or service (e.g. e-commerce, e-books); Section 508 binds only US federal agencies. Automated axe',
    'checks find only part of the issues, so plan manual screen-reader checks too.',
  ].join(' '),
  uk: [
    'Портали пацієнтів часто підпадають під закони про доступність: у США постачальники медичних послуг, які',
    'отримують фінансування HHS, мають відповідати WCAG 2.1 AA за правилом Section 504 з 11 травня 2027 року (з 10',
    'травня 2028 року, якщо працівників менше 15), а державні й комунальні лікарні — за ADA Title II; в ЄС державні',
    'й комунальні лікарні підпадають під директиву 2016/2102 (WCAG 2.1 AA через EN 301 549). Європейський акт про',
    'доступність не має окремої категорії для медичних послуг, але може застосовуватися залежно від продукту чи',
    "послуги (наприклад, електронна комерція, електронні книги); Section 508 зобов'язує лише федеральні відомства",
    'США. Автоматичні перевірки axe знаходять лише частину проблем, тож плануйте й ручні перевірки зі зчитувачем',
    'екрана.',
  ].join(' '),
};
/** Medical, both axe reasons (F8). */
const MEDICAL_AXE: Text = {
  en: [
    'Patient portals are often required to meet WCAG 2.1 AA (HHS Section 504 rule, ADA Title II, EU Directive',
    '2016/2102).',
  ].join(' '),
  uk: [
    'Портали пацієнтів часто мають відповідати WCAG 2.1 AA (правило HHS за Section 504, ADA Title II, директива ЄС',
    '2016/2102).',
  ].join(' '),
};
/** Media, note 2: how each generated project launches a branded browser that has Widevine (F3). */
const DRM_HOW_TO: Record<Language, Text> = {
  java: {
    en: [
      'If Playwright drives the browser, -Dbrowser.name=edge launches the installed Microsoft Edge, while chrome is',
      "Playwright's Chromium; Playwright's default argument --disable-component-update can leave even branded Chrome and",
      'Edge without Widevine, so for Widevine checks remove it with setIgnoreDefaultArgs in PlaywrightFactory.',
    ].join(' '),
    uk: [
      'Якщо браузером керує Playwright, -Dbrowser.name=edge запускає встановлений Microsoft Edge, а chrome — це',
      'Chromium від Playwright; Widevine може бути недоступним навіть у фірмових Chrome і Edge через типовий аргумент',
      'Playwright --disable-component-update, тож для перевірок Widevine вилучіть цей аргумент за допомогою',
      'setIgnoreDefaultArgs у PlaywrightFactory.',
    ].join(' '),
  },
  typescript: {
    en: [
      "If Playwright drives the browser, add a Playwright project with channel: 'chrome' or channel: 'msedge' for Chrome",
      "or Edge; Playwright's default argument --disable-component-update can leave even branded Chrome and Edge without",
      "Widevine, so for Widevine checks set launchOptions: { ignoreDefaultArgs: ['--disable-component-update'] } in the use section",
      'of that project.',
    ].join(' '),
    uk: [
      "Якщо браузером керує Playwright, для Chrome чи Edge додайте проєкт Playwright із channel: 'chrome' або",
      "channel: 'msedge'; Widevine може бути недоступним навіть у фірмових Chrome і Edge через типовий аргумент",
      'Playwright --disable-component-update, тож',
      "для перевірок Widevine задайте launchOptions: { ignoreDefaultArgs: ['--disable-component-update'] } у секції",
      'use цього проєкту.',
    ].join(' '),
  },
  python: {
    en: [
      'If Playwright drives the browser, run pytest --browser chromium --browser-channel chrome (or msedge) for Chrome or',
      "Edge; Playwright's default argument --disable-component-update can leave even branded Chrome and Edge without",
      'Widevine, so for Widevine checks add "ignore_default_args": ["--disable-component-update"] to the dictionary that the',
      'browser_type_launch_args fixture returns for chromium.',
    ].join(' '),
    uk: [
      'Якщо браузером керує Playwright, для Chrome чи Edge запускайте pytest --browser chromium --browser-channel',
      'chrome (або msedge); Widevine може бути недоступним навіть у фірмових Chrome і Edge через типовий аргумент',
      'Playwright --disable-component-update, тож для перевірок Widevine додайте "ignore_default_args":',
      '["--disable-component-update"] до словника, який фікстура browser_type_launch_args повертає для chromium.',
    ].join(' '),
  },
  csharp: {
    en: [
      'If Playwright drives the browser, set PW_CHANNEL=chrome (or msedge) for Chrome or Edge and run dotnet test --',
      "Playwright.BrowserName=chromium; Playwright's default argument --disable-component-update can leave even branded Chrome and",
      'Edge without Widevine, so for Widevine checks add',
      "<IgnoreDefaultArgs>['--disable-component-update']</IgnoreDefaultArgs> to LaunchOptions in .runsettings (with Reqnroll,",
      'set BROWSER=chromium and IgnoreDefaultArgs in Hooks/PlaywrightHost.cs).',
    ].join(' '),
    uk: [
      'Якщо браузером керує Playwright, для Chrome чи Edge задайте PW_CHANNEL=chrome (або msedge) і запускайте',
      'dotnet test -- Playwright.BrowserName=chromium; Widevine може бути',
      'недоступним навіть у фірмових Chrome і Edge через типовий аргумент Playwright --disable-component-update, тож для',
      "перевірок Widevine додайте <IgnoreDefaultArgs>['--disable-component-update']</IgnoreDefaultArgs> до LaunchOptions у",
      '.runsettings (з Reqnroll — задайте BROWSER=chromium і IgnoreDefaultArgs у Hooks/PlaywrightHost.cs).',
    ].join(' '),
  },
};

const catalogs = {} as Record<Language, Catalog>;
beforeAll(async () => {
  for (const language of LANGUAGES) catalogs[language] = await loadCatalogFromDir(join(ROOT, 'catalog', language));
});

const preset = (language: Language, id: string): Preset => catalogs[language].presets!.find((p) => p.id === id)!;
const oneLine = (text: string): string => text.replace(/\s+/g, ' ').trim();
const flat = (text: Text): Text => ({ en: oneLine(text.en), uk: oneLine(text.uk) });
const notes = (language: Language, id: string): Text[] => preset(language, id).notes.map(flat);
/** Option id to reason, for the given options the preset recommends. */
const reasons = (language: Language, id: string, options: string[]): Record<string, Text> =>
  Object.fromEntries(
    preset(language, id)
      .recommends.filter((r) => options.includes(r.option))
      .map((r) => [r.option, flat(r.reason)]),
  );
const AXE = ['axe-playwright', 'axe-selenium'];

describe.each(LANGUAGES)('%s preset wording (plan y2)', (language) => {
  /** The TypeScript catalog has axe for Playwright only (R-YR1). */
  const axe = (text: Text): Record<string, Text> =>
    language === 'typescript' ? { 'axe-playwright': text } : { 'axe-playwright': text, 'axe-selenium': text };

  it('government names Section 508 and the ADA Title II rule with both dates (F1)', () => {
    expect(notes(language, 'government')[0]).toEqual(GOV);
    expect(reasons(language, 'government', AXE)).toEqual(axe(GOV_AXE));
  });

  it('media maps the DRM systems, then says what Playwright can test and how (F2, F3, F5, F11)', () => {
    const howTo = DRM_HOW_TO[language];
    expect(notes(language, 'media').slice(0, 2)).toEqual([
      DRM_MAP,
      {
        en: `${DRM_BEFORE.en} ${howTo.en} ${DRM_AFTER.en}`,
        uk: `${DRM_BEFORE.uk} ${howTo.uk} ${DRM_AFTER.uk}`,
      },
    ]);
  });

  it('media recommends macOS for WebKit video and limits the Accessibility Act to access services (F4, F8)', () => {
    expect(reasons(language, 'media', ['webkit'])).toEqual({ webkit: WEBKIT });
    expect(reasons(language, 'media', AXE)).toEqual(axe(MEDIA_AXE));
  });

  it('edtech says which law applies to whom (F8)', () => {
    expect(notes(language, 'edtech')[0]).toEqual(EDTECH);
  });

  it('medical says which law applies to whom (F8, R-YR3)', () => {
    expect(reasons(language, 'medical', AXE)).toEqual(axe(MEDICAL_AXE));
    expect(notes(language, 'medical')[1]).toEqual(MEDICAL);
  });

  // R-YR4: the notes are the same with Selenium, whose project has none of these files, commands or settings.
  it('media names the Playwright commands and settings of the project only under a condition', () => {
    const PROJECT_FACT = /-Dbrowser\.name|PlaywrightFactory|setIgnoreDefaultArgs|--browser-channel|browser_type_launch_args|channel:|launchOptions|PW_CHANNEL|IgnoreDefaultArgs|\.runsettings/;
    for (const [lang, condition] of [['en', 'If Playwright drives the browser, '], ['uk', 'Якщо браузером керує Playwright, ']] as const) {
      const sentences = notes(language, 'media').flatMap((n) => n[lang].split(/(?<=[^.]\.) (?=[A-ZА-ЯІЇЄҐ])/));
      const facts = sentences.filter((s) => PROJECT_FACT.test(s));
      expect(facts, lang).not.toHaveLength(0);
      for (const fact of facts) expect(fact.startsWith(condition), fact).toBe(true);
    }
  });

  it('no other text of the four presets names Section 504, Section 508 or ADA Title II', () => {
    const known = [GOV, GOV_AXE, MEDIA_AXE, EDTECH, MEDICAL, MEDICAL_AXE].map((t) => t.en);
    const others = IDS.flatMap((id) => [
      ...notes(language, id),
      ...preset(language, id).recommends.map((r) => flat(r.reason)),
    ]).filter((t) => !known.includes(t.en));
    for (const { en, uk } of others) {
      expect(`${en} ${uk}`).not.toMatch(/Section 50[48]|ADA Title II/);
    }
  });

  it('uses no backticks: the wizard shows the texts as plain text', () => {
    for (const id of IDS) {
      const { notes: all, recommends } = preset(language, id);
      const text = [...all, ...recommends.map((r) => r.reason)].map((t) => `${t.en} ${t.uk}`).join(' ');
      expect(text, id).not.toContain('`');
    }
  });
});

describe('sources of the preset wording (plan y2)', () => {
  const ADA = 'https://www.ada.gov/resources/2024-03-08-web-rule/';
  const ADA_CFR = 'https://www.ecfr.gov/current/title-28/chapter-I/part-35/subpart-H/section-35.200';
  const HHS_CFR = 'https://www.ecfr.gov/current/title-45/subtitle-A/subchapter-A/part-84/subpart-I/section-84.84';
  const SECTION_508 = 'https://www.section508.gov/develop/applicability-conformance/';
  const LAW = [
    'https://eur-lex.europa.eu/eli/dir/2016/2102/oj',
    'https://eur-lex.europa.eu/eli/dir/2019/882/oj',
    ADA,
    SECTION_508,
    'https://www.section508.gov/manage/laws-and-policies/',
  ];
  const MEDIA = [
    'https://playwright.dev/docs/browsers',
    'https://www.microsoft.com/playready/features/microsoftEndpoints',
  ];

  it.each(LANGUAGES)('%s: government, media, edtech and medical cite them', (language) => {
    const sources = (id: string): string[] => preset(language, id).sourceUrls ?? [];
    expect(sources('government')).toEqual(expect.arrayContaining([SECTION_508, ADA, ADA_CFR]));
    expect(sources('media')).toEqual(expect.arrayContaining(MEDIA));
    expect(sources('edtech')).toEqual(LAW);
    expect(sources('medical')).toEqual([...LAW, HHS_CFR]);
  });

  it('python media cites the pytest plugin options', () => {
    expect(preset('python', 'media').sourceUrls).toContain('https://playwright.dev/python/docs/test-runners');
  });

  it('csharp media cites the .NET runner settings', () => {
    expect(preset('csharp', 'media').sourceUrls).toContain('https://playwright.dev/dotnet/docs/test-runners');
  });

  it.each(LANGUAGES)('%s: the date the sources were checked', (language) => {
    expect(preset(language, 'government').verifiedAt).toBe('2026-12-23');
    expect(preset(language, 'edtech').verifiedAt).toBe('2026-12-23');
    expect(preset(language, 'medical').verifiedAt).toBe('2026-12-23');
    // The earlier dates stay: not every media source opened on 2026-12-23 (R-J627).
    expect(preset(language, 'media').verifiedAt).toBe(language === 'python' ? '2026-12-19' : '2026-12-20');
  });
});
