import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Catalog, Preset } from '@fb/engine';
import { loadCatalogFromDir } from '../src/fs-catalog.ts';

// Plan y2: the legal and DRM wording of the government, media, edtech and medical presets, and its parity across Java,
// TypeScript and Python.

const ROOT = join(import.meta.dirname, '..', '..', '..');
const LANGUAGES = ['java', 'typescript', 'python'] as const;
type Language = (typeof LANGUAGES)[number];
type Text = { en: string; uk: string };
const LOCALES = ['en', 'uk'] as const;
const IDS = ['government', 'media', 'edtech', 'medical'] as const;
const AXE = ['axe-playwright', 'axe-selenium'];

/** The one sentence of the media "what Playwright can test" note that differs per language (F3). */
const DRM_HOW_TO: Record<Language, Text> = {
  java: {
    en: "In this project -Dbrowser.name=edge launches the installed Microsoft Edge, while chrome is Playwright's Chromium. ",
    uk: 'У цьому проєкті -Dbrowser.name=edge запускає встановлений Microsoft Edge, а chrome — це Chromium від Playwright. ',
  },
  typescript: {
    en: "For Chrome or Edge, add a Playwright project with channel: 'chrome' or channel: 'msedge'. ",
    uk: "Для Chrome чи Edge додайте проєкт Playwright із channel: 'chrome' або channel: 'msedge'. ",
  },
  python: {
    en: 'For Chrome or Edge, run pytest --browser chromium --browser-channel chrome (or msedge). ',
    uk: 'Для Chrome чи Edge запускайте pytest --browser chromium --browser-channel chrome (або msedge). ',
  },
};

const catalogs = {} as Record<Language, Catalog>;
beforeAll(async () => {
  for (const language of LANGUAGES) catalogs[language] = await loadCatalogFromDir(join(ROOT, 'catalog', language));
});

const preset = (language: Language, id: string): Preset => catalogs[language].presets!.find((p) => p.id === id)!;
const flat = (text: Text): Text => ({ en: text.en.replace(/\s+/g, ' ').trim(), uk: text.uk.replace(/\s+/g, ' ').trim() });
const notes = (language: Language, id: string): Text[] => preset(language, id).notes.map(flat);
const reasons = (language: Language, id: string, options: string[]): Text[] =>
  preset(language, id)
    .recommends.filter((r) => options.includes(r.option))
    .map((r) => flat(r.reason));
const texts = (language: Language, id: string): Text[] => [...notes(language, id), ...preset(language, id).recommends.map((r) => flat(r.reason))];

describe('government preset: US accessibility law (F1)', () => {
  it('names Section 508 for federal agencies and the ADA Title II rule with both dates, the same in every language', () => {
    for (const language of LANGUAGES) {
      const note = notes(language, 'government')[0]!;
      expect(note, language).toEqual(notes('java', 'government')[0]);
      expect(note.en, language).toMatch(/WCAG 2\.0 AA for federal agencies \(Section 508\)/);
      expect(note.en, language).toMatch(/WCAG 2\.1 AA for state and local governments \(ADA Title II rule, from 26 April 2027, or from 26 April 2028/);
      expect(note.uk, language).toMatch(/WCAG 2\.0 AA для федеральних відомств \(Section 508\)/);
      expect(note.uk, language).toMatch(/ADA Title II, з 26 квітня 2027 року, .* з 26 квітня 2028 року\)/);
    }
  });

  it('gives the same axe reason in Java and Python, naming both US rules', () => {
    const java = reasons('java', 'government', AXE);
    expect(java).toHaveLength(2);
    expect(java[1]).toEqual(java[0]);
    expect(reasons('python', 'government', AXE)).toEqual(java);
    for (const locale of LOCALES) expect(java[0]![locale]).toMatch(/Section 508.*ADA Title II/);
  });
});

describe('media preset: DRM and playback (F2, F3, F4, F5, F11)', () => {
  it('maps DRM systems to browsers and devices in a first note that is the same in every language', () => {
    for (const language of LANGUAGES) {
      const note = notes(language, 'media')[0]!;
      expect(note, language).toEqual(notes('java', 'media')[0]);
      for (const system of ['Widevine', 'PlayReady', 'FairPlay']) for (const locale of LOCALES) expect(note[locale], language).toContain(system);
      expect(note.en, language).not.toContain('Playwright');
    }
  });

  it('says in a second note what Playwright cannot play; only the how-to sentence differs per language', () => {
    const common = (language: Language): Text => {
      const note = notes(language, 'media')[1]!;
      const howTo = DRM_HOW_TO[language];
      for (const locale of LOCALES) expect(note[locale], `${language} ${locale}`).toContain(howTo[locale]);
      return { en: note.en.replace(howTo.en, ''), uk: note.uk.replace(howTo.uk, '') };
    };
    const java = common('java');
    expect(java.en).toMatch(/^Playwright's own Chromium, Firefox and WebKit builds have no Widevine, PlayReady or FairPlay/);
    expect(java.uk).toMatch(/^Власні збірки Chromium, Firefox і WebKit від Playwright не мають Widevine, PlayReady чи FairPlay/);
    expect(common('typescript')).toEqual(java);
    expect(common('python')).toEqual(java);
  });

  it('recommends macOS for WebKit video playback and limits the European Accessibility Act to access services', () => {
    for (const language of LANGUAGES) {
      const [webkit] = reasons(language, 'media', ['webkit']);
      expect(webkit, language).toEqual(reasons('java', 'media', ['webkit'])[0]);
      expect(webkit!.en, language).toContain('on macOS for video playback');
      expect(webkit!.uk, language).toContain('для відтворення відео — на macOS');
    }
    for (const language of ['java', 'python'] as const) {
      const axe = reasons(language, 'media', AXE);
      expect(axe, language).toHaveLength(2);
      for (const reason of axe) {
        expect(reason, language).toEqual({
          en: 'The European Accessibility Act covers services giving access to audiovisual media.',
          uk: 'Європейський акт про доступність охоплює сервіси доступу до аудіовізуальних медіа.',
        });
      }
    }
  });
});

describe('edtech and medical presets: which accessibility law applies (F8)', () => {
  it('edtech names Directive 2016/2102 and ADA Title II in a note that is the same in every language', () => {
    for (const language of LANGUAGES) {
      const note = notes(language, 'edtech')[0]!;
      expect(note, language).toEqual(notes('java', 'edtech')[0]);
      for (const locale of LOCALES) expect(note[locale], language).toMatch(/2016\/2102.*ADA Title II.*2027.*2028/);
    }
  });

  it('medical has the same accessibility note and axe reasons in Java and Python, with the HHS Section 504 dates', () => {
    const note = notes('java', 'medical')[1]!;
    expect(note.en).toMatch(/Section 504 rule from 11 May 2027 \(10 May 2028 with fewer than 15 employees\).*ADA Title II.*2016\/2102/);
    expect(note.uk).toMatch(/Section 504 з 11 травня 2027 року \(з 10 травня 2028 року, якщо працівників менше 15\).*ADA Title II.*2016\/2102/);
    expect(notes('python', 'medical')[1]).toEqual(note);
    const axe = reasons('java', 'medical', AXE);
    expect(axe).toHaveLength(2);
    expect(reasons('python', 'medical', AXE)).toEqual(axe);
    for (const reason of axe) for (const locale of LOCALES) expect(reason[locale]).toMatch(/Section 504.*ADA Title II.*2016\/2102/);
  });

  it('TypeScript medical recommends no axe option, so it has no accessibility note', () => {
    expect(reasons('typescript', 'medical', AXE)).toEqual([]);
    expect(notes('typescript', 'medical').map((n) => n.en).join(' ')).not.toMatch(/Section 50[48]|ADA Title II|Accessibility Act/);
  });

  it('neither presents Section 508 or the European Accessibility Act as the sector law, nor says the Act excludes a sector', () => {
    for (const language of LANGUAGES) {
      for (const id of ['edtech', 'medical']) {
        for (const text of texts(language, id)) {
          const where = `${language} ${id}`;
          expect(text.en, where).not.toMatch(/Accessibility Act[^.]*(does not (cover|apply)|excludes|only through|only covers)/);
          expect(text.uk, where).not.toMatch(/акт про доступність[^.]*(не (охоплює|поширюється|застосовується)|лише через)/i);
          if (text.en.includes('Accessibility Act')) expect(text.en, where).toContain('may apply depending on the product or service');
          if (text.en.includes('Section 508')) expect(text.en, where).toContain('Section 508 binds only US federal agencies');
          if (text.uk.includes('Section 508')) expect(text.uk, where).toContain("Section 508 зобов'язує лише федеральні відомства США");
        }
      }
    }
  });
});

describe('sources and format of the four presets', () => {
  const ADA = 'https://www.ada.gov/resources/2024-03-08-web-rule/';
  const HHS = 'https://www.ecfr.gov/current/title-45/subtitle-A/subchapter-A/part-84/subpart-I/section-84.84';
  const LAW = [
    'https://eur-lex.europa.eu/eli/dir/2016/2102/oj',
    'https://eur-lex.europa.eu/eli/dir/2019/882/oj',
    ADA,
    'https://www.section508.gov/develop/applicability-conformance/',
  ];

  it('cite the sources of the new wording and the date they were checked', () => {
    const expected: [Language, string, string[]][] = [
      ...LANGUAGES.flatMap((language): [Language, string, string[]][] => [
        [language, 'government', [ADA, 'https://www.ecfr.gov/current/title-28/chapter-I/part-35/subpart-H/section-35.200']],
        [language, 'media', ['https://playwright.dev/docs/browsers']],
        [language, 'edtech', LAW],
      ]),
      ['python', 'media', ['https://playwright.dev/python/docs/test-runners']],
      ['java', 'medical', [...LAW, HHS]],
      ['python', 'medical', [...LAW, HHS]],
    ];
    for (const [language, id, urls] of expected) {
      const { sourceUrls, verifiedAt } = preset(language, id);
      expect(sourceUrls, `${language} ${id}`).toEqual(expect.arrayContaining(urls));
      expect(verifiedAt, `${language} ${id}`).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it('use no backticks: the wizard shows the texts as plain text', () => {
    for (const language of LANGUAGES) {
      for (const id of IDS) for (const text of texts(language, id)) for (const locale of LOCALES) expect(text[locale], `${language} ${id}`).not.toContain('`');
    }
  });
});
