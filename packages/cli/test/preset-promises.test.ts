import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { applyPreset, defaultSelection } from '@fb/engine';
import type { Catalog, Preset, ProjectInfo } from '@fb/engine';
import { loadCatalogFromDir } from '../src/fs-catalog.ts';

// What the summary of a domain preset promises against what the preset recommends and selects (package W). The other
// preset tests compare a preset with its combo or with the Java preset, so a promise nobody keeps would pass them, as it
// did for eleven TypeScript presets (R-YR1). Plan 10i: C# too.

const ROOT = join(import.meta.dirname, '..', '..', '..');
const LANGUAGES = ['java', 'typescript', 'python', 'csharp'] as const;
type Language = (typeof LANGUAGES)[number];

interface PromiseRule {
  /** The words of the English and of the Ukrainian summary that promise it. */
  en: RegExp;
  uk: RegExp;
  /** The options that keep it: one of them must be recommended. */
  keeps: Record<Language, string[]>;
  /** The language has no such option: a note of the preset must say so. */
  gap?: Partial<Record<Language, RegExp>>;
}

const same = (...ids: string[]): Record<Language, string[]> => ({ java: ids, typescript: ids, python: ids, csharp: ids });
const API = { java: ['rest-assured'], typescript: ['playwright-request'], python: ['playwright-request'], csharp: ['restsharp'] };
const TOKENS = { java: ['nimbus-jose-jwt'], typescript: ['jose'], python: ['joserfc'], csharp: ['jwt'] };

const PROMISES: Record<string, PromiseRule> = {
  accessibility: { en: /accessib/i, uk: /доступн/i, keeps: same('axe-playwright') },
  load: { en: /\b(peaks?|performance|load)\b/i, uk: /пік|навантаж|продуктивн/i, keeps: { java: ['gatling'], typescript: ['k6'], python: ['locust'], csharp: ['k6'] } },
  'security scan': { en: /security (checks|scans)/i, uk: /(перевірки|сканування)( доступності й)? безпеки/i, keeps: same('zap') },
  'dependency audit': {
    en: /security (checks|scans)/i,
    uk: /(перевірки|сканування)( доступності й)? безпеки/i,
    keeps: { java: ['dependency-check'], typescript: ['dependency-audit'], python: ['pip-audit'], csharp: ['nuget-audit'] },
  },
  'visual layout': { en: /visual layout/i, uk: /візуальн/i, keeps: { java: ['visual-comparator'], typescript: ['playwright-visual'], python: ['visual-comparator'], csharp: ['visual-comparator'] } },
  Kafka: { en: /kafka|event-driven|game events/i, uk: /kafka|подієв|ігрові події/i, keeps: { java: ['kafka-clients'], typescript: ['kafka'], python: ['kafka'], csharp: ['kafka'] } },
  MQTT: { en: /mqtt|iot/i, uk: /mqtt|iot/i, keeps: { java: ['mqtt-hivemq'], typescript: ['mqtt'], python: ['mqtt'], csharp: ['mqtt'] } },
  WebSocket: { en: /websocket/i, uk: /websocket/i, keeps: { java: ['websocket-okhttp'], typescript: ['ws'], python: ['websockets'], csharp: ['websocket'] } },
  gRPC: { en: /grpc/i, uk: /grpc/i, keeps: { java: ['grpc-java'], typescript: ['grpc-js'], python: ['grpc'], csharp: ['grpc'] } },
  SNMP: { en: /snmp/i, uk: /snmp/i, keeps: { java: ['snmp-snmp4j'], typescript: ['net-snmp'], python: ['snmp'], csharp: ['snmp'] } },
  SOAP: { en: /\bsoap\b/i, uk: /\bsoap\b/i, keeps: { java: ['soap-rest-assured'], typescript: ['soap'], python: ['soap'], csharp: ['soap'] } },
  PDF: { en: /\bpdf\b|policy documents/i, uk: /\bpdf\b|документи полісів|полісні документи/i, keeps: { java: ['pdfbox'], typescript: ['pdfjs-dist'], python: ['pypdf'], csharp: ['pdfpig'] } },
  'e-mail': { en: /e-mail/i, uk: /лист(и|ами)|пошт/i, keeps: { java: ['greenmail'], typescript: ['mailpit'], python: ['mailpit'], csharp: ['mailpit'] } },
  'tokens and sign-on': { en: /jwt|tokens|single sign-on|\beid\b/i, uk: /jwt|токен|єдин\S+ вхід|\beid\b/i, keeps: TOKENS },
  'signed data': {
    en: /signed/i,
    uk: /підписан/i,
    keeps: { java: ['bouncy-castle'], typescript: ['jose'], python: ['cryptography'], csharp: ['bouncy-castle'] },
  },
  FHIR: { en: /fhir/i, uk: /fhir/i, keeps: { java: ['hapi-fhir'], typescript: ['fhir-kit-client'], python: ['fhir'], csharp: ['fhir'] } },
  'synthetic data': { en: /synthetic/i, uk: /синтетичн/i, keeps: { java: ['datafaker'], typescript: ['faker'], python: ['faker'], csharp: ['bogus'] } },
  'tables of data': { en: /large tables/i, uk: /велик\S+ таблиц/i, keeps: same('data-excel') },
  'bulk data': { en: /bulk data/i, uk: /масов\S+ обмін/i, keeps: same('data-csv') },
  SWIFT: { en: /swift/i, uk: /swift/i, keeps: { java: ['prowide-swift'], typescript: [], python: [], csharp: [] }, gap: { typescript: /SWIFT/, python: /SWIFT/, csharp: /SWIFT/ } },
  'streaming manifests': { en: /\b(hls|dash)\b/i, uk: /\b(hls|dash)\b/i, keeps: same('streaming-manifests') },
  'every browser': { en: /every browser/i, uk: /(усіх|кожному) браузер/i, keeps: same('firefox') },
  'every browser (WebKit)': { en: /every browser/i, uk: /(усіх|кожному) браузер/i, keeps: same('webkit') },
  'mobile app': {
    en: /mobile automation|companion apps?|courier apps|on mobile/i,
    uk: /мобільн|застосунки[- ]компаньйони|застосунки кур/i,
    keeps: { java: ['appium-android'], typescript: [], python: [], csharp: ['appium-android'] },
    gap: { typescript: /Appium|mobile/i, python: /Appium|mobile/i },
  },
  API: { en: /\bapis?\b/i, uk: /\bapi\b/i, keeps: API },
};

const project: ProjectInfo = {
  name: 'Demo', artifactId: 'demo-tests', groupId: 'com.example', basePackage: 'com.example.demo', version: '1.0.0',
  description: '', environments: ['dev'], includeExamples: true,
};

const catalogs = {} as Record<Language, Catalog>;
beforeAll(async () => {
  for (const l of LANGUAGES) catalogs[l] = await loadCatalogFromDir(join(ROOT, 'catalog', l));
});

/** The promises of `preset` that nothing keeps. */
function broken(language: Language, preset: Preset): string[] {
  const recommended = new Set(preset.recommends.map((r) => r.option));
  const notes = preset.notes.map((n) => n.en).join('\n');
  return Object.entries(PROMISES)
    .filter(([, rule]) => rule.en.test(preset.summary.en))
    .filter(([, rule]) => {
      const gap = rule.gap?.[language];
      return gap === undefined ? !rule.keeps[language].some((id) => recommended.has(id)) : !gap.test(notes);
    })
    .map(([name]) => `${language}/${preset.id}: ${name}`);
}

describe('domain presets keep what their summaries promise', () => {
  it('every promise is covered by a recommended option, or a note names the gap', () => {
    expect(LANGUAGES.flatMap((l) => catalogs[l].presets!.flatMap((p) => broken(l, p)))).toEqual([]);
  });

  it('the Ukrainian summary makes the same promises as the English one', () => {
    const differences = LANGUAGES.flatMap((l) =>
      catalogs[l].presets!.flatMap((p) =>
        Object.entries(PROMISES)
          .filter(([, rule]) => rule.en.test(p.summary.en) !== rule.uk.test(p.summary.uk))
          .map(([name]) => `${l}/${p.id}: ${name} (en ${PROMISES[name]!.en.test(p.summary.en)})`),
      ),
    );
    expect(differences).toEqual([]);
  });

  it('choosing the domain on the defaults selects the option, unless it is paid, restrictive or not preselected', () => {
    const missing = LANGUAGES.flatMap((l) =>
      catalogs[l].presets!.flatMap((preset) => {
        const { selection, skipped } = applyPreset(catalogs[l], defaultSelection(catalogs[l], project), preset.id);
        const chosen = new Set(Object.values(selection.choices).flat());
        const excused = new Set(skipped.filter((s) => ['paid', 'restrictive', 'not-preselected'].includes(s.why)).map((s) => s.option));
        return Object.entries(PROMISES)
          .filter(([, rule]) => rule.en.test(preset.summary.en) && rule.keeps[l].length > 0)
          .filter(([, rule]) => !rule.keeps[l].some((id) => chosen.has(id) || excused.has(id)))
          .map(([name]) => `${l}/${preset.id}: ${name}`);
      }),
    );
    expect(missing).toEqual([]);
  });

  it('finds a promise nobody keeps', () => {
    const medical = catalogs.java.presets!.find((p) => p.id === 'medical')!;
    const without = (id: string) => ({ ...medical, recommends: medical.recommends.filter((r) => r.option !== id) });
    expect(broken('java', without('axe-playwright'))).toEqual(['java/medical: accessibility']);
    expect(broken('java', without('hapi-fhir'))).toEqual(['java/medical: FHIR']);
    const finance = catalogs.python.presets!.find((p) => p.id === 'finance')!;
    expect(broken('python', { ...finance, notes: [] })).toEqual(['python/finance: SWIFT']);
  });

  it('every rule is used by some preset and names existing options', () => {
    for (const [name, rule] of Object.entries(PROMISES)) {
      expect(LANGUAGES.some((l) => catalogs[l].presets!.some((p) => rule.en.test(p.summary.en))), name).toBe(true);
      for (const l of LANGUAGES) {
        const ids = new Set(catalogs[l].options.map((o) => o.id));
        expect(rule.keeps[l].filter((id) => !ids.has(id)), `${l} ${name}`).toEqual([]);
        expect(rule.keeps[l].length > 0 || rule.gap?.[l] !== undefined, `${l} ${name}`).toBe(true);
      }
    }
  });
});
