import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { defaultSelection, evaluate, resolve } from '@fb/engine';
import type { Catalog, ProjectInfo, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { adrRecords, splitDetails } from '../src/adr.ts';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';
import type { TemplateSource } from '../src/template-source.ts';

const TEMPLATES = join(import.meta.dirname, '../../../templates/java');
const META = { generatorVersion: '0.1.0' };

const project: ProjectInfo = {
  name: 'Demo Tests',
  artifactId: 'demo-tests',
  groupId: 'com.example',
  basePackage: 'com.example.demo',
  version: '0.1.0-SNAPSHOT',
  description: 'Automated tests for the demo product',
  environments: ['dev', 'stage'],
  includeExamples: true,
};

function fsSource(root: string): TemplateSource {
  return {
    list(folder) {
      const dir = join(root, folder);
      if (!existsSync(dir)) return [];
      return (readdirSync(dir, { recursive: true }) as string[])
        .filter((name) => statSync(join(dir, name)).isFile())
        .map((name) => `${folder}/${name.split(sep).join('/')}`)
        .sort();
    },
    read(path) {
      return readFileSync(join(root, path), 'utf8');
    },
  };
}

let catalog: Catalog;
let templates: TemplateSource;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(import.meta.dirname, '../../../catalog/java'));
  templates = fsSource(TEMPLATES);
});

function selectionOf(choices: Record<string, string[]>, structure: 'single' | 'multi' = 'single'): Selection {
  const base = defaultSelection(catalog, project);
  return { ...base, structure, choices: { ...base.choices, ...choices } };
}
const treeOf = (choices: Record<string, string[]> = {}, structure: 'single' | 'multi' = 'single'): FileTree =>
  generate(resolve(catalog, selectionOf(choices, structure)), templates, META);
const stateOf = (choices: Record<string, string[]>, id: string) => evaluate(catalog, selectionOf(choices))[id];
const text = (tree: FileTree, path: string): string => {
  const entry = tree.get(path);
  if (!entry) throw new Error(`missing ${path}; have:\n${[...tree.keys()].join('\n')}`);
  if (typeof entry.content !== 'string') throw new Error(`${path} is binary`);
  return entry.content;
};

const PAGES = 'src/main/java/com/example/demo/ui/selenium/pages';
const DATA = 'src/main/java/com/example/demo/core/data';
const TESTS = 'src/test/java/com/example/demo/tests';

describe('Patterns step', () => {
  it('is an optional multi-select step between Non-functional testing and Version control; AGENTS.md and the ADRs are its defaults', () => {
    const steps = [...catalog.steps].sort((a, b) => a.order - b.order).map((s) => s.id);
    expect(steps.slice(-8)).toEqual(['tms', 'nonfunctional', 'patterns', 'vcs', 'ci', 'quality', 'infrastructure', 'learning']);
    expect(catalog.steps.find((s) => s.id === 'patterns')).toMatchObject({ select: 'multi', required: false, order: 20 });
    expect(defaultSelection(catalog, project).choices['patterns']).toEqual(['adr', 'agents-md']);
    expect(catalog.options.filter((o) => o.step === 'patterns').map((o) => o.id).sort()).toEqual(['adr', 'agents-md', 'loadable-component', 'object-mother', 'page-factory', 'screenplay']);
  });

  it('adds no artifact to the build', () => {
    const plain = text(treeOf({ patterns: [] }), 'pom.xml');
    expect(text(treeOf({ web: ['selenium'], patterns: ['page-factory', 'object-mother', 'agents-md'] }), 'pom.xml')).toBe(
      text(treeOf({ web: ['selenium'], patterns: [] }), 'pom.xml'),
    );
    expect(text(treeOf({ patterns: ['object-mother', 'agents-md'] }), 'pom.xml')).toBe(plain);
  });
});

describe('Page Factory', () => {
  it('needs Selenium (fix on the web step) and is disabled with Serenity BDD', () => {
    const noSelenium = stateOf({ web: ['playwright'] }, 'page-factory');
    if (noSelenium?.state !== 'disabled') throw new Error(`expected disabled, got ${noSelenium?.state}`);
    expect(noSelenium.reasons.some((r) => r.fixStep === 'web')).toBe(true);
    const serenity = stateOf({ web: ['selenium'], approach: ['serenity'] }, 'page-factory');
    if (serenity?.state !== 'disabled') throw new Error(`expected disabled, got ${serenity?.state}`);
    expect(serenity.reasons.some((r) => r.fixStep === 'approach')).toBe(true);
  });

  it('turns the Selenium LoginPage into @FindBy fields and adds BasePage.visible(WebElement)', () => {
    const tree = treeOf({ web: ['selenium'], patterns: ['page-factory'] });
    const login = text(tree, `${PAGES}/LoginPage.java`);
    expect(login).toContain('@FindBy(id = "login-form")');
    expect(login).toContain('PageFactory.initElements(driver, this);');
    expect(text(tree, `${PAGES}/components/LoginForm.java`)).toContain('@FindBy(id = "username")');
    expect(login).not.toContain('By.id');
    expect(login).not.toContain('import org.openqa.selenium.By;');
    expect(text(tree, `${PAGES}/BasePage.java`)).toContain('protected WebElement visible(WebElement element)');
    expect(text(tree, 'README.md')).toContain('### Page Factory');

    const plain = treeOf({ web: ['selenium'], patterns: [] });
    expect(text(plain, `${PAGES}/LoginPage.java`)).toContain('private static final By LOGIN_FORM = By.id("login-form");');
    expect(text(plain, `${PAGES}/components/LoginForm.java`)).toContain('private static final By USERNAME = By.id("username");');
    expect(text(plain, `${PAGES}/BasePage.java`)).not.toContain('visible(WebElement');
    expect(text(plain, 'README.md')).not.toContain('### Page Factory');
  });
});

describe('Loadable Component', () => {
  it('needs Selenium (fix on the web step) and is disabled with Serenity BDD', () => {
    const noSelenium = stateOf({ web: ['playwright'] }, 'loadable-component');
    if (noSelenium?.state !== 'disabled') throw new Error(`expected disabled, got ${noSelenium?.state}`);
    expect(noSelenium.reasons.some((r) => r.fixStep === 'web')).toBe(true);
    const serenity = stateOf({ web: ['selenium'], approach: ['serenity'] }, 'loadable-component');
    if (serenity?.state !== 'disabled') throw new Error(`expected disabled, got ${serenity?.state}`);
    expect(serenity.reasons.some((r) => r.fixStep === 'approach')).toBe(true);
  });

  it('adds LoginPageLoadable and a smoke test for the runner; Cucumber gets no test', () => {
    for (const runner of ['junit6', 'testng']) {
      const tree = treeOf({ runner: [runner], web: ['selenium'], patterns: ['loadable-component'] });
      expect(text(tree, `${PAGES}/LoginPageLoadable.java`)).toContain('extends LoadableComponent<LoginPageLoadable>');
      const test = text(tree, `${TESTS}/ui/selenium/LoadableComponentTest.java`);
      expect(test, runner).toContain(runner === 'testng' ? 'groups = "smoke"' : '@Tag("smoke")');
      expect(text(tree, 'README.md'), runner).toContain('### Loadable Component');
    }
    const cucumber = treeOf({ approach: ['cucumber'], web: ['selenium'], patterns: ['loadable-component'] });
    expect(cucumber.has(`${PAGES}/LoginPageLoadable.java`)).toBe(true);
    expect(cucumber.has(`${TESTS}/ui/selenium/LoadableComponentTest.java`)).toBe(false);
    const plain = treeOf({ web: ['selenium'], patterns: [] });
    expect(plain.has(`${PAGES}/LoginPageLoadable.java`)).toBe(false);
    expect(text(plain, 'README.md')).not.toContain('### Loadable Component');
  });
});
describe('Object Mother', () => {
  it('adds UserMother to core.data and a smoke test for the runner', () => {
    for (const runner of ['junit6', 'testng']) {
      const tree = treeOf({ runner: [runner], patterns: ['object-mother'] });
      expect(text(tree, `${DATA}/UserMother.java`)).toContain('public static DemoUser admin()');
      const test = text(tree, `${TESTS}/data/UserMotherTest.java`);
      expect(test, runner).toContain(runner === 'testng' ? 'groups = "smoke"' : '@Tag("smoke")');
      expect(text(tree, 'README.md'), runner).toContain('### Object Mother');
    }
    const plain = treeOf({ patterns: [] });
    expect(plain.has(`${DATA}/UserMother.java`)).toBe(false);
    expect(plain.has(`${TESTS}/data/UserMotherTest.java`)).toBe(false);
  });

  it('places UserMother in the core module of a multi-module project', () => {
    const tree = treeOf({ patterns: ['object-mother'] }, 'multi');
    expect([...tree.keys()].filter((p) => p.endsWith('/UserMother.java'))).toEqual([`framework/framework-core/${DATA}/UserMother.java`]);
  });
});

describe('AGENTS.md and CLAUDE.md', () => {
  const BIG = {
    runner: ['junit6'],
    approach: ['cucumber'],
    web: ['playwright', 'selenium', 'selenide'],
    api: ['rest-assured'],
    db: ['jdbc', 'postgresql'],
    utilities: ['awaitility'],
    tms: ['zephyr-scale'],
    patterns: ['agents-md', 'object-mother', 'page-factory'],
  };

  it('are generated at the root by default; CLAUDE.md imports AGENTS.md', () => {
    for (const structure of ['single', 'multi'] as const) {
      const tree = treeOf({}, structure);
      expect(text(tree, 'AGENTS.md'), structure).toContain('# AGENTS.md');
      expect(text(tree, 'CLAUDE.md').split('\n')[0], structure).toBe('@AGENTS.md');
    }
    const none = treeOf({ patterns: [] });
    expect(none.has('AGENTS.md')).toBe(false);
    expect(none.has('CLAUDE.md')).toBe(false);
  });

  it('stay under 8 KiB and name no library version, even for a large selection', () => {
    for (const structure of ['single', 'multi'] as const) {
      const agents = text(treeOf(BIG, structure), 'AGENTS.md');
      expect(Buffer.byteLength(agents, 'utf8'), structure).toBeLessThanOrEqual(8192);
      expect(agents, structure).not.toMatch(/\d+\.\d+\.\d+/);
      expect(agents, structure).not.toMatch(/\n{3,}/);
    }
  });

  it('follow the selection: runner, suites, layers, structure', () => {
    const testng = text(treeOf({ runner: ['testng'] }), 'AGENTS.md');
    expect(testng).toContain('with TestNG');
    expect(testng).toContain('groups = "smoke"');
    expect(testng).toContain('./mvnw test -Dtest=FrameworkSmokeTest`');
    const junit = text(treeOf({ runner: ['junit6'] }), 'AGENTS.md');
    expect(junit).toContain('@Tag("smoke")');
    const big = text(treeOf(BIG, 'multi'), 'AGENTS.md');
    expect(big).toContain('-Dsurefire.failIfNoSpecifiedTests=false');
    expect(big).toContain('`tests.steps`');
    expect(big).toContain('UserMother');
    expect(big).toContain('Page Factory `@FindBy`');
    expect(big).toContain('`db`');
    expect(big).toContain('framework-core/');
  });
});

describe('Architecture decision records (plan 3f, R-P2/R-P3)', () => {
  const adrPaths = (tree: FileTree): string[] => [...tree.keys()].filter((p) => p.startsWith('docs/adr/')).sort();

  it('splitDetails removes the labels and splits at "When not"', () => {
    expect(splitDetails('Why chosen: fast\n  and small. When not: you need X.')).toEqual({ why: 'fast and small.', whenNot: 'you need X.' });
    expect(splitDetails('Plain text.')).toEqual({ why: 'Plain text.', whenNot: '' });
  });

  it('the defaults write an index and one numbered record per step with a choice, at the project root', () => {
    const resolved = resolve(catalog, selectionOf({}, 'multi'));
    const records = adrRecords(resolved);
    const tree = generate(resolved, templates, META);
    expect(adrPaths(tree)).toEqual(['docs/adr/README.md', ...records.map((r) => `docs/adr/${r.file}.md`)].sort());
    expect(records.map((r) => r.number)).toEqual(records.map((_, i) => String(i + 1).padStart(4, '0')));
    expect(records.find((r) => r.file.endsWith('-web'))?.title).toBe('Web UI: Playwright for Java');
    const index = text(tree, 'docs/adr/README.md');
    for (const r of records) expect(index).toContain(`| ${r.number} | [${r.title}](${r.file}.md) | accepted | ${r.date} |`);
  });

  it('a record is MADR: front matter from the catalog, considered options without hidden variants, the auto-added options', () => {
    const resolved = resolve(catalog, selectionOf({ web: ['playwright', 'stagehand'] }));
    const records = adrRecords(resolved);
    const api = records.find((r) => r.file.endsWith('-api'))!;
    const restAssured = resolved.options.find((o) => o.option.id === 'rest-assured')!;
    expect(api.date).toBe(restAssured.option.verifiedAt);
    expect(api.chosen[0]).toMatchObject({ name: 'REST Assured', version: restAssured.variant.version });
    expect(api.chosen[0]?.added).not.toBe('');
    const hidden = new Set(catalog.options.filter((o) => o.status === 'hidden').map((o) => o.name));
    for (const r of records) for (const o of r.considered) expect(hidden.has(o.name), o.name).toBe(false);
    const web = text(generate(resolved, templates, META), `docs/adr/${records.find((r) => r.file.endsWith('-web'))!.file}.md`);
    expect(web).toMatch(/^---\nstatus: accepted\ndate: \d{4}-\d{2}-\d{2}\ndecision-makers: AQA Framework Builder 0\.1\.0, catalog /);
    expect(web).toContain('Chosen options: "Playwright for Java", "stagehand"');
    expect(web).toContain('* stagehand (chosen) (deprecated)');
    for (const heading of ['## Context and Problem Statement', '## Considered Options', '## Decision Outcome', '### Consequences', '## Pros and Cons of the Options', '## More Information']) {
      expect(web).toContain(heading);
    }
    expect(web).not.toMatch(/\n\n\n/);
  });

  it('options with no library get no version; README and AGENTS.md point to docs/adr', () => {
    const tree = treeOf();
    const patterns = adrRecords(resolve(catalog, selectionOf({}))).find((r) => r.file.endsWith('-patterns'))!;
    expect(patterns.chosen.map((c) => c.version)).toEqual(['', '']);
    expect(text(tree, 'README.md')).toContain('### Architecture decision records');
    expect(text(tree, 'AGENTS.md')).toContain('`docs/adr/`');
  });

  it('the patterns record lists the built-in patterns that apply to the selection', () => {
    const recordOf = (choices: Record<string, string[]>) => adrRecords(resolve(catalog, selectionOf(choices))).find((r) => r.file.endsWith('-patterns'))!;
    const web = recordOf({ web: ['selenium'] });
    expect(web.builtIn.map((b) => b.title)).toContain('Page Component');
    expect(recordOf({ web: [] }).builtIn.map((b) => b.title)).not.toContain('Page Component');
    expect(adrRecords(resolve(catalog, selectionOf({}))).find((r) => r.file.endsWith('-api'))?.builtIn).toEqual([]);
    expect(web.builtIn.map((b) => b.title)).toContain('Driver factory (Factory Method)');
    const apiOnly = recordOf({ web: [], api: ['rest-assured'] }).builtIn;
    expect(apiOnly.map((b) => b.title)).toContain('Service Object');
    expect(apiOnly.map((b) => b.title)).not.toContain('Driver factory (Factory Method)');
    for (const b of apiOnly) expect(b.summary, b.title).not.toMatch(/browser|driver|screenshot|page/i);
    const tree = treeOf({ web: ['selenium'] });
    expect(text(tree, `docs/adr/${web.file}.md`)).toContain('* Page Component: ');
  });

  it('the built-in list follows the README: example-only patterns need the examples, Strategy needs two web engines', () => {
    const titlesOf = (choices: Record<string, string[]>, includeExamples = true) => {
      const base = defaultSelection(catalog, { ...project, includeExamples });
      const resolved = resolve(catalog, { ...base, choices: { ...base.choices, ...choices } });
      return adrRecords(resolved).find((r) => r.file.endsWith('-patterns'))!.builtIn.map((b) => b.title);
    };
    const one = titlesOf({ web: ['selenium'], api: ['rest-assured'] });
    expect(one).toEqual(expect.arrayContaining(['Page Object', 'Page Component', 'Fluent interface', 'Service Object']));
    expect(one).not.toContain('Strategy');
    expect(titlesOf({ web: ['selenium', 'playwright'] })).toContain('Strategy');
    const bare = titlesOf({ web: ['selenium'], api: ['rest-assured'] }, false);
    expect(bare).toContain('Base Page');
    for (const title of ['Page Object', 'Page Component', 'Fluent interface', 'Facade (steps layer)', 'Service Object']) expect(bare).not.toContain(title);
    expect(one).toContain('Facade (steps layer)');
    for (const approach of ['cucumber', 'serenity']) expect(titlesOf({ web: ['selenium'], approach: [approach] }), approach).not.toContain('Facade (steps layer)');
  });
  it('without the adr option there is no docs/adr and no README section', () => {
    const tree = treeOf({ patterns: ['agents-md'] });
    expect(adrPaths(tree)).toEqual([]);
    expect(text(tree, 'README.md')).not.toContain('Architecture decision records');
    expect(text(tree, 'AGENTS.md')).not.toContain('docs/adr');
  });

  it('is deterministic: the same selection gives the same records', () => {
    const a = treeOf({}, 'multi');
    const b = treeOf({}, 'multi');
    for (const path of adrPaths(a)) expect(b.get(path)?.content, path).toBe(a.get(path)?.content);
  });
});

describe('Default patterns (plan 3d4, R-P3/R-P5/R-P6/R-P7)', () => {
  const UI = 'src/main/java/com/example/demo/ui';

  it('UserBuilder is always generated next to TestDataFactory and starts from TestDataFactory.user()', () => {
    for (const includeExamples of [true, false]) {
      const base = defaultSelection(catalog, { ...project, includeExamples });
      const tree = generate(resolve(catalog, base), templates, META);
      const builder = text(tree, `${DATA}/UserBuilder.java`);
      expect(builder).toContain('public static UserBuilder aUser()');
      expect(builder).toContain('TestDataFactory.user()');
      expect(builder).toContain('public DemoUser build()');
    }
    expect(text(treeOf({ patterns: ['object-mother'] }), `${DATA}/UserMother.java`)).toContain('UserBuilder.aUser()');
  });

  it('every web engine gets a LoginForm page component that LoginPage delegates to', () => {
    for (const engine of ['playwright', 'selenium', 'selenide']) {
      const tree = treeOf({ web: [engine] });
      const form = text(tree, `${UI}/${engine}/pages/components/LoginForm.java`);
      expect(form, engine).toContain('public final class LoginForm');
      expect(form, engine).toContain('public void submit(String user, String secret)');
      expect(text(tree, `${UI}/${engine}/pages/LoginPage.java`), engine).toContain('.submit(user, secret);');
    }
    const pf = treeOf({ web: ['selenium'], patterns: ['page-factory'] });
    expect(text(pf, `${UI}/selenium/pages/components/LoginForm.java`)).toContain('PageFactory.initElements(new DefaultElementLocatorFactory(root), this);');
    expect(text(pf, `${UI}/selenium/pages/LoginPage.java`)).toContain('@FindBy(id = "login-form")');
    const none = generate(resolve(catalog, defaultSelection(catalog, { ...project, includeExamples: false })), templates, META);
    expect([...none.keys()].filter((p) => p.includes('/components/'))).toEqual([]);
  });

  it('the classic approach gets a LoginSteps facade per web engine that the smoke test uses; BDD does not', () => {
    for (const engine of ['playwright', 'selenium', 'selenide']) {
      for (const runner of ['junit6', 'testng']) {
        const tree = treeOf({ web: [engine], runner: [runner] });
        const steps = text(tree, `${UI}/${engine}/steps/LoginSteps.java`);
        expect(steps, engine).toContain('public LoginPage logInAs(DemoUser user, String secret)');
        const smoke = text(tree, `${TESTS}/ui/${engine}/LoginSmokeTest.java`);
        expect(smoke, `${engine} ${runner}`).toContain('UserBuilder.aUser().withName(DEMO_USERNAME).build()');
        expect(smoke, `${engine} ${runner}`).toContain('.logInAs(user, DEMO_PASSWORD)');
      }
    }
    const bdd = treeOf({ web: ['selenium'], approach: ['cucumber'] });
    expect([...bdd.keys()].filter((p) => p.includes('/ui/selenium/steps/'))).toEqual([]);
  });

  it('a multi-module project places the components and the facade in the UI library module', () => {
    const tree = treeOf({ web: ['playwright', 'selenium'] }, 'multi');
    const placed = [...tree.keys()].filter((p) => p.endsWith('/LoginForm.java') || p.endsWith('/steps/LoginSteps.java'));
    expect(placed).toHaveLength(4);
    for (const p of placed) expect(p).toMatch(/^framework\/framework-ui\//);
  });

  it('the README always lists the default patterns, only those that exist in the project', () => {
    const plain = text(treeOf({ web: ['selenium'], api: ['rest-assured'] }), 'README.md');
    expect(plain).toContain('## Architecture and patterns');
    expect(plain).toContain('### Built-in patterns');
    for (const p of ['**Base Page**', '**Page Component**', '**Facade (steps layer)**', '**Builder**', '**Service Object**', '`DriverFactory`', 'SeleniumTest'])
      expect(plain, p).toContain(p);
    expect(plain).not.toContain('**Strategy**');
    expect(plain).not.toContain('PlaywrightFactory');
    expect(plain).toContain('### Deliberately not used');
    expect(plain).toContain('**Singleton WebDriver**');
    expect(plain).not.toContain('they are Selenium API');
    expect(text(treeOf({ web: ['playwright'] }), 'README.md')).toContain('they are Selenium API');
    const multi = text(treeOf({ web: ['playwright', 'selenium'] }), 'README.md');
    expect(multi).toContain('**Strategy**');
    expect(multi).toContain('`PlaywrightFactory`');
    const bdd = text(treeOf({ web: ['selenium'], approach: ['cucumber'] }), 'README.md');
    expect(bdd).not.toContain('**Facade (steps layer)**');
    expect(bdd).not.toContain('**Template Method**');
    const bare = generate(resolve(catalog, defaultSelection(catalog, { ...project, includeExamples: false })), templates, META);
    const bareReadme = text(bare, 'README.md');
    expect(bareReadme).toContain('### Built-in patterns');
    expect(bareReadme).not.toContain('**Page Component**');
    expect(bareReadme).not.toContain('**Service Object**');
    const mobile = text(treeOf({ mobile: ['appium-android'] }), 'README.md');
    for (const p of ['**Screen Object**', '**Base Screen**', '`MobileDriverFactory`']) expect(mobile, p).toContain(p);
    expect(plain).not.toContain('MobileDriverFactory');
  });

  it('without examples the Page Factory and Loadable Component sections name no example class', () => {
    const base = defaultSelection(catalog, { ...project, includeExamples: false });
    const selection = { ...base, choices: { ...base.choices, web: ['selenium'], patterns: ['page-factory', 'loadable-component'] } };
    const readme = text(generate(resolve(catalog, selection), templates, META), 'README.md');
    const section = (md: string, heading: string): string => md.slice(md.indexOf(heading)).split(/\n#{2,3} /)[0]!;
    expect(readme).toContain('### Loadable Component');
    expect(readme).toContain('With this option, Selenium page objects declare');
    for (const heading of ['### Page Factory', '### Loadable Component'])
      expect(section(readme, heading), heading).not.toMatch(/LoginPageLoadable|LoadableComponentTest|LoginForm/);
    const examples = text(treeOf({ web: ['selenium'], patterns: ['page-factory', 'loadable-component'] }), 'README.md');
    expect(examples).toContain('`ui.selenium.pages.LoginPageLoadable` extends');
  });
});

describe('Screenplay (plan 3d4, R-P9)', () => {
  const SERENITY = { runner: ['junit6'], approach: ['serenity'], web: ['selenium'] };
  const SP = `${TESTS}/screenplay`;

  it('needs Serenity BDD (fix on the approach step) and Selenium (fix on the web step)', () => {
    const classic = stateOf({ web: ['selenium'] }, 'screenplay');
    if (classic?.state !== 'disabled') throw new Error(`expected disabled, got ${classic?.state}`);
    expect(classic.reasons.some((r) => r.fixStep === 'approach')).toBe(true);
    expect(stateOf(SERENITY, 'screenplay')?.state).toBe('enabled');
  });

  it('adds the two Screenplay artifacts on the Serenity version, test scope', () => {
    const pom = text(treeOf({ ...SERENITY, patterns: ['screenplay'] }), 'pom.xml');
    expect(pom).toContain('<screenplay.version>5.4.2</screenplay.version>');
    for (const a of ['serenity-screenplay', 'serenity-screenplay-webdriver']) {
      expect(pom).toMatch(new RegExp(`<artifactId>${a}</artifactId>\\s*<version>\\$\\{screenplay\\.version\\}</version>`));
      expect(pom).toMatch(new RegExp(`<artifactId>${a}</artifactId>\\s*<scope>test</scope>`));
    }
  });

  it('replaces the page-object login steps by an actor with a task and a question; the stage is set per scenario', () => {
    const tree = treeOf({ ...SERENITY, patterns: ['screenplay'] });
    const steps = text(tree, `${TESTS}/steps/LoginSteps.java`);
    expect(steps).toContain('OnStage.theActorCalled("Demo user")');
    expect(steps).toContain('user().attemptsTo(LogIn.as(username, password));');
    expect(steps).toContain('user().asksFor(TheStatusMessage.text())');
    expect(steps).not.toContain('new LoginPage');
    expect(text(tree, `${TESTS}/hooks/ScreenplayStage.java`)).toContain('OnStage.setTheStage(new OnlineCast());');
    expect(text(tree, `${SP}/LogIn.java`)).toContain('Open.url(BasePage.appBaseUrl() + "/login.html")');
    expect(text(tree, `${SP}/LoginTargets.java`)).toContain('Target.the("user name field").located(By.id("username"))');
    expect(text(tree, `${SP}/TheStatusMessage.java`)).toContain('return Text.of(LoginTargets.STATUS_MESSAGE);');
    expect(text(tree, 'README.md')).toContain('### Screenplay');

    const plain = treeOf(SERENITY);
    expect(text(plain, `${TESTS}/steps/LoginSteps.java`)).toContain('new LoginPage(Serenity.getDriver())');
    expect([...plain.keys()].filter((p) => p.includes('/screenplay/') || p.endsWith('ScreenplayStage.java'))).toEqual([]);
  });

  it('without examples it adds only the dependencies', () => {
    const base = defaultSelection(catalog, { ...project, includeExamples: false });
    const tree = generate(resolve(catalog, { ...base, choices: { ...base.choices, ...SERENITY, patterns: ['screenplay'] } }), templates, META);
    expect([...tree.keys()].filter((p) => p.includes('/screenplay/') || p.endsWith('ScreenplayStage.java'))).toEqual([]);
    expect(text(tree, 'pom.xml')).toContain('<artifactId>serenity-screenplay-webdriver</artifactId>');
  });
});
