# Plan 3d3 research: step 16 patterns and the generated `AGENTS.md` (2026-12-06)

Scope: source-verified input for the plan that adds step 16 "Patterns and architecture" (`docs/decisions.md`, "Крок 16") and the
`AGENTS.md` / `CLAUDE.md` option from the roadmap in `docs/superpowers/plans/2026-12-04-plan-3a-runners-bdd.md` (lines ~15-35).
Part A covers the patterns: what the generator emits today, sources for the optional patterns, and a catalog PROPOSAL. Part B covers
the `AGENTS.md` convention, a tool-support table, and a PROPOSAL for the generated file.

## Method

- Facts about the current generator were taken from the repository (`templates/java/**`, `packages/generator/src/**`, `catalog/java/**`)
  using `Select-String` / `Get-ChildItem`. The evidence is a path, plus a line number where useful. `M/` = `src/main/java/{{packagePath}}/`
  and `T/` = `src/test/java/{{packagePath}}/` inside a template folder under `templates/java/`.
- Some "not emitted" findings rest only on a grep that found nothing. Those are marked as grep-based.
- Web pages were read with a fetch tool on 2026-12-06. GitHub sources were read with `gh api repos/<owner>/<repo>/contents/<path>`.
  Maven Central facts come from `curl.exe -s https://repo1.maven.org/maven2/<group>/<artifact>/maven-metadata.xml` (`<release>`, `<lastUpdated>`).
- Anything not confirmed from a primary source is marked **NOT VERIFIED**. Everything labelled **PROPOSAL** is a suggestion for the plan,
  not a fact.
- Rulings are numbered R-P1… (proposed; to be confirmed in `docs/decisions.md`).

---

# Part A — Step 16: patterns and architecture

## 1. Gap analysis: step 16 defaults vs what the generator emits today

Target, from `docs/decisions.md` step 16:
- Layers: `tests → steps → pages / api / db → core`, plus `data`.
- Default patterns: POM, Page Component, Fluent, Builder, Factory, ThreadLocal, Strategy, Service Object, Facade (steps),
  Template Method (`BaseTest`), Singleton only for `Config`, Decorator/Listener.
- Optional patterns: Page Factory, Screenplay, Object Mother, Repository/DAO.

| Pattern | Emitted today? | Where (evidence) | Notes |
|---|---|---|---|
| Page Object Model | **Yes** | `web-playwright/M/ui/playwright/pages/{BasePage,LoginPage}.java.hbs`; `web-selenium/M/ui/selenium/pages/{BasePage,LoginPage}.java.hbs` (BasePage l.15-48, `WebDriverWait`); `web-selenide/M/ui/selenide/pages/{BasePage,LoginPage}.java.hbs` (BasePage l.16-41) | No assertions in the page objects (1). |
| Page Component | **No** (grep-based) | `Select-String -Pattern component` over `templates/java/**/*.java.hbs` found no component class | Selenium docs describe "Page Component Objects" (§2.1). This is a default in step 16, so it is a gap. |
| Fluent interface | **Yes** | Playwright `LoginPage` l.31-42: `open()` / `loginAs()` return `this`. The Javadoc says "Actions return the page object, so calls can be chained". | Same style in the Selenium and Selenide `LoginPage`. |
| Builder | **Partial** | Library builders only: `RequestSpecBuilder` (`api-rest-assured/M/api/ApiClient.java.hbs` l.42-55), `JsonMapper.builder()` / `GsonBuilder` (api-common `Json`) | No project-owned test-data builder. `core/M/core/data/TestDataFactory.java.hbs` (l.19-77) has static `user()`, `uniqueId()`, `random(Class)` and record `DemoUser`. That is factory/mother-like, not a Builder (2). |
| Factory | **Yes** | `PlaywrightFactory` (web-playwright, l.26), `DriverFactory` (web-selenium, l.21), `SelenideFactory` (web-selenide, l.23); `ApiClient.create()` (l.32); `*UserService.create()` (okhttp/retrofit/httpclient/playwright-api); `MongoClients` / `RedisClients.fromConfig()`; `DataSources.create`; `Ui.session()` / `Ui.loginScreen()` (`web-shared/M/ui/Ui.java.hbs` l.30-70) | |
| ThreadLocal | **Yes** | `PlaywrightFactory` l.28-33 (Playwright/Browser/Context/Page); `DriverFactory` l.23; `TeardownRegistry` l.20 (`ThreadLocal.withInitial`, `forCurrentThread()`) | Selenide keeps one browser per thread itself (`SelenideFactory` Javadoc l.15-16). |
| Strategy | **Partial** | Only when `has.multiWeb` (`packages/generator/src/generate.ts` l.183): interface `BrowserSession` (`web-shared/M/ui/BrowserSession.java.hbs` l.8) with `PlaywrightSession` / `SeleniumSession` / `SelenideSession`; interface `LoginScreen` (l.6); enum `UiEngine` (l.19, `from()` l.31-40) chosen by `ui.engine` | Not emitted with a single engine (3). |
| Service Object | **Yes** | `api-rest-assured/M/api/services/UserService.java.hbs` (l.8-26); `RetrofitUserService`, `OkHttpUserService`, `HttpClientUserService`, `PlaywrightUserService` | The REST Assured service calls `.statusCode(200)`, so a check sits inside the service layer (4). |
| Facade (steps) | **Only for BDD** | Cucumber `tests.steps.*` (`bdd-cucumber/.../LoginSteps`), `bdd-scenarios` `UserSteps` / `CommonSteps` / `ConfigSteps` / `ScenarioContext`; Serenity `T/tests/actions/EnvironmentActions` (`@Step` library, l.12) | With approach `classic`, tests call page objects and services directly, so there is no `steps` layer (5). |
| Template Method (`BaseTest`) | **Yes** | `runner-jupiter/T/tests/BaseTest.java.hbs` l.71 (`abstract`, `@BeforeAll startDemoSut`, `softly()` l.83-100); `runner-testng/T/tests/BaseTest.java.hbs` l.69; `PlaywrightTest` / `SeleniumTest` / `SelenideTest extends BaseTest` (hooks `openPage` / `closePage` / `closeBrowser`) | |
| Singleton only for `Config` | **Not a GoF singleton** | `core/M/core/config/Config.java.hbs` l.4 (`public final class Config`) and l.6 (`private Config()`): a static facade. `ConfigLoader` l.68 is a static utility with a `ConcurrentHashMap` cache (l.73-81). | Other lazy JVM-wide holders exist: `DemoSut.shared()`, `ApiStubs.shared()`, the `ExtentReport` holder (`reports-extent/T/tests/support/ExtentReport.java.hbs` l.28-45). These break "Singleton only for Config" in the letter, though they are test-infrastructure singletons (6). |
| Decorator / Listener | **Listener yes; Decorator no** (Decorator grep-based) | Listeners: `ScreenshotOnFailure` (JUnit `AfterTestExecutionCallback` / TestNG `IInvokedMethodListener`, per engine), `TestNameMdcExtension` (`runner-jupiter/T/tests/support`, l.12), `ExtentReportExtension` / `ExtentReportListener`, Cucumber `Hooks`, `RetryAnalyzer`, REST Assured `AllureRestAssured` filter | No class whose role is a Decorator (**NOT VERIFIED** beyond grep). |
| *Optional:* Page Factory | **No** (grep-based) | No `@FindBy` / `PageFactory` in templates | §2.2 |
| *Optional:* Screenplay | **No** (grep-based) | No `Actor` / `screenplay` in templates | §2.3 |
| *Optional:* Object Mother | **Partial** | `TestDataFactory.user()` returns a canned `DemoUser` | §2.4 |
| *Optional:* Repository/DAO | **Yes, already emitted per DB library** | `db-jdbc/M/db/jdbc/JdbcUserRepository.java.hbs`, `db-spring-jdbc/.../SpringJdbcUserRepository`, `db-jdbi/.../JdbiUserRepository`, `db-mybatis/.../MyBatisUserRepository` (+ `UserMapper`), `db-hibernate/.../HibernateUserRepository` (+ `UserEntity`); `DbUser` record in `db-common`. The README states the rule (`core/README.md.hbs` l.376): "Tests call repositories…; Assertions stay in the tests, and tests do not write SQL." | Only for `relationalDb` (`generate.ts` l.191). MongoDB and Redis get client factories only (`MongoClients`, `RedisClients`), with no repository (7). |
| Principle: no `Thread.sleep` | **Yes** | `Select-String -Pattern 'Thread.sleep'` over `templates/java` returns 0 matches | |
| Principle: secrets only in env | **Yes** | `.gitignore` l.7-10 ignores `.env` / `.env.*` and keeps `!.env.example`; `.env.example.hbs` has `BASE_URL`, `API_BASE_URL`, `APP_USERNAME`, `APP_PASSWORD`, plus DB keys | |
| README section on patterns/principles | **No** | `core/README.md.hbs` has structure (l.48-147), test data rules (l.438), adding a service (l.335), suites (l.546-556), but no patterns section | Spec §5.5 wants a tooltip with a code example in the wizard. Nothing is planned for the generated README yet (8). |

Notes to the table:
1. Selenium and Selenide `message()` wait for visibility. That is a page "loaded" synchronisation, not an assertion. Playwright `message()` returns a `Locator`, and the caller asserts with `PlaywrightAssertions` (`bdd-cucumber` `LoginSteps` l.90). This matches both sources in §2.1.
2. Gap for the default **Builder**: a project-owned `UserBuilder` (or a `toBuilder()` on the test-data record) is missing.
3. **PROPOSAL:** keep the Strategy wiring only for `multiWeb`. Generating `BrowserSession` for a single engine would add indirection with no runtime choice (KISS). In the step-16 tooltip, describe Strategy as "used when ≥ 2 web engines are selected".
4. **PROPOSAL:** this is acceptable, because a status precondition is the service's contract. If the plan wants the rule "no assertions outside tests", the service should return the `Response` / DTO and the test should check the status. See R-P5.
5. Gap for the default **Facade (steps)** with approach `classic`. See R-P4.
6. See R-P6.
7. Repository is effectively default-on for relational DB options. See R-P3.
8. See R-P7.

## 2. Optional patterns: definitions and compatibility (facts)

### 2.1 Page Object and Page Component (context for all optional patterns)

- Selenium, "Page object models" (https://www.selenium.dev/documentation/test_practices/encouraged/page_object_models/, last modified 2026-09-16 per the page footer):
  - "Page objects themselves should never make verifications or assertions". The one exception is a single check that the page loaded, made while the page object is being instantiated.
  - The page has a "Page Component Objects" section: composition of components with a `BaseComponent(WebElement root)`, and an example the page calls "the behavioral Strategy Pattern from GoF".
  - Methods may return another page object or component, or `this` for a fluent syntax.
- Martin Fowler, "PageObject" (https://martinfowler.com/bliki/PageObject.html, 2013-09-10):
  - "A page object wraps an HTML page, or fragment, with an application-specific API".
  - "I favor having no assertions in page objects".
  - Page objects should "not usually be built for each page, but rather for the significant elements".
  - A DSL such as Cucumber can be layered over page objects.
- Playwright Java, "Page object models" (https://playwright.dev/java/docs/pom): page objects "wrap over a Playwright Page". Locators are created in the constructor (`page.locator(...)`), and there is no annotation-based initialisation.

### 2.2 Page Factory (`@FindBy` + `PageFactory.initElements`)

Facts:

| Fact | Source |
|---|---|
| `org.openqa.selenium.support.PageFactory` is still a public, **non-deprecated** class on Selenium `trunk`: no `@Deprecated` and no `@deprecated` in the file. Its Javadoc is "Factory class to make using Page Objects simpler and easier". | `gh api repos/SeleniumHQ/selenium/contents/java/src/org/openqa/selenium/support/PageFactory.java` (class at l.34); same check on `FindBy.java` |
| The last commits touching `PageFactory.java` are formatting/Javadoc only: 2023-05-15 "Automatically format the code", 2021-11-04, 2021-08-03. The class is maintained but not developed. | `gh api "repos/SeleniumHQ/selenium/commits?path=java/src/org/openqa/selenium/support/PageFactory.java&per_page=3"` |
| The Selenium documentation page for PageFactory sits under **Legacy → Selenium 2**. Its banner says: "This page describes Selenium 2 and 3 and is kept for reference". It points to "Page Object Models" "for current guidance". | https://www.selenium.dev/documentation/legacy/selenium_2/page_factory/ |
| `selenium-support` (which contains `PageFactory`) is still released with Selenium: latest 4.54.0, `lastUpdated` 2026-11-23. The catalog pins Selenium 4.54.0. | `maven-metadata.xml` of `org/seleniumhq/selenium/selenium-support`; `catalog/java/options/web/selenium.yaml` |
| Playwright has no PageFactory equivalent. The POM docs construct `Locator` fields in the constructor. The `com.microsoft.playwright` package in `playwright-1.65.2.jar` (564 classes) has no `FindBy` / `PageFactory` / `initElements` class. The only "Annotation" class is `options/WebMCPToolAnnotations`, which is unrelated. | https://playwright.dev/java/docs/pom; jar listing from the local `~/.m2` copy via `System.IO.Compression.ZipFile` |
| Selenide's docs say: "No PageFactory, no initElements, no annotations". They add that Selenide supports `@FindBy` on `SelenideElement` / `ElementsCollection` fields, with `page(Class)` / `open(url, Class)` ("Classic page objects", "if you want it, Selenide supports it"). The same page lists the disadvantages of that style ("isn't dynamic enough") and recommends private lazy fields like `$("#username")`. | https://selenide.org/documentation/page-objects.html |
| "Selenium 4 deprecated PageFactory" is a common claim. No such statement was found in Selenium docs or source. | **NOT VERIFIED** (the claim is likely false; see the first row) |

Compatibility summary:

| Engine | Page Factory possible? | How | Recommendation |
|---|---|---|---|
| Selenium | Yes | `selenium-support` (already in `selenium-java`, **NOT VERIFIED** that the catalog's `selenium-java` artifact pulls `selenium-support` transitively) | Offer as an opt-in style, labelled "legacy style per Selenium docs" |
| Selenide | Yes, but discouraged by Selenide | `@FindBy` + `page(Class)` | Do not offer, or offer only with warnWith |
| Playwright | No | — | Disable (G8) |
| Serenity (approach) | Serenity's `PageObject` supports `@FindBy` | **NOT VERIFIED** (not fetched) | Out of scope; Screenplay is the Serenity option |

Runner: Page Factory is runner-agnostic. It only changes how page fields are initialised.

### 2.3 Screenplay

| Fact | Source |
|---|---|
| Definition: "we model *actors* who interact with an application… to perform *tasks*… Actors have *abilities*… Actors can also answer *questions*". | https://serenity-bdd.github.io/docs/screenplay/screenplay_fundamentals |
| Screenplay "can be written using any framework that works with Serenity BDD". JUnit 5 with `SerenityJUnit5Extension` is "(Recommended)". JUnit 4 is "deprecated as of Serenity 5.0.0 and will be removed in Serenity 6.0.0". Cucumber uses `@Suite @IncludeEngines("cucumber")` with plugin `SerenityReporterParallel`. | same page |
| Artifacts: `serenity-screenplay` and `serenity-screenplay-webdriver` (plus `serenity-junit5` or `serenity-cucumber`). | same page |
| Maven Central: `serenity-screenplay`, `serenity-screenplay-webdriver`, `serenity-screenplay-rest`, `serenity-ensure`, `serenity-junit5`, `serenity-cucumber` and `serenity-core` are all at **5.4.2** (`lastUpdated` 2026-11-02). The catalog's `approach/serenity.yaml` pins 5.4.2. | `maven-metadata.xml` per artifact under `net/serenity-bdd/`; `catalog/java/options/approach/serenity.yaml` |
| `serenity-playwright` and `serenity-screenplay-playwright` exist, but they lag at **5.3.11** (`lastUpdated` 2026-07-15). The catalog's Serenity option `conflictsWith [playwright, selenide]` already. | `maven-metadata.xml`; `catalog/java/options/approach/serenity.yaml` |
| `serenity-screenplay-db` does not exist on Central (HTTP 404). Screenplay DB interactions have no dedicated module. | `curl.exe -w "%{http_code}"` on its `maven-metadata.xml` |
| Standalone Java Screenplay libraries: a GitHub search (`gh api "search/repositories?q=screenplay+language:Java&sort=stars"`, 1294 results) shows mostly demos/starters. The only library-like project is `mkutz/Shakespeare` (18★). Its last release is v0.8.4 on 2025-03-01, it is 0.x, and its last push was 2025-12-02. | `gh api repos/mkutz/Shakespeare/releases`; search output |
| Whether Shakespeare is published to Maven Central (the `io/github/mkutz/shakespeare-core` path returned no metadata) | **NOT VERIFIED** |

Implications:
- Under G10, Shakespeare (21 months without a release, 0.x) should not be offered.
- Screenplay in Java is therefore effectively Serenity-only.
- With the current catalog, Serenity implies Selenium WebDriver and JUnit 6 (`requiresAnyOf [junit6]`). So Screenplay needs `approach=serenity`, `web=selenium`, and `runner=junit6`.
- With TestNG it is impossible. Serenity's docs list only JUnit 4/5 and Cucumber.

### 2.4 Object Mother (and Test Data Builder)

- Martin Fowler, "Object Mother" (https://martinfowler.com/bliki/ObjectMother.html, 2006-10-24):
  - "a kind of class used in testing to help create example objects".
  - "Object Mother is just a catchy name for such a factory".
  - Separate mothers per type, such as `CustomerMother` and `ProductMother`.
  - Fault: "heavy coupling in that many tests will depend on the exact data in the mothers".
- The generator's `TestDataFactory.user()` already plays the mother role (§1). An Object Mother option would split it into named personas per entity (`UserMother.admin()`, `UserMother.newcomer()`), built on top of Datafaker/Instancio when selected (`has.testData`, `generate.ts` l.197).
- The usual remedy for mother coupling is to pair mothers with Test Data Builders (Nat Pryce, "Test Data Builders"). That source was not fetched: **NOT VERIFIED**.

### 2.5 Repository / DAO vs the DB step

- Fowler, PoEAA "Repository" (https://martinfowler.com/eaaCatalog/repository.html, Edward Hieatt and Rob Mee): it "mediates between the domain and data mapping layers using a collection-like interface". It "minimize[s] duplicate query logic".
- Today the generator emits a `*UserRepository` for every relational library: JDBC, Spring JDBC, Jdbi, MyBatis and Hibernate (§1). For MyBatis it adds a mapper, and for Hibernate an entity.
- So Repository is already part of `relationalDb` generation, not an optional extra.
- MongoDB and Redis have only client factories (`db-mongodb/.../MongoClients`, `db-redis/.../RedisClients`). A repository would be new work there.

## 3. PROPOSAL — modelling step 16 in the catalog

### 3.1 Step

```yaml
# catalog/java/steps/patterns.yaml  (PROPOSAL)
id: patterns
order: 13          # before ci; ci moves to 14 (order is an integer, step.schema.json l.10)
title: { en: Patterns and architecture, uk: Патерни та архітектура }
select: multi
required: false
```

- The **default patterns are not options** (R-P1).
  - They are always emitted, because the layers and the generator templates are built on them.
  - Toggling POM or Template Method off would need a second template set for no user value.
  - The wizard shows them as a read-only list with tooltips. This needs either a small `step.schema.json` extension (e.g. `notes` / `alwaysOn: [{id, title, summary, example}]`) or UI-only data.
- Only the optional patterns are catalog options. Each is library-less like `approach/classic.yaml`: `versions: [{label: current, version: n/a, artifacts: []}]`, `license.spdx: NOASSERTION` with a note, `pricing: free`.
- The exception is Screenplay, which carries Serenity artifacts.

### 3.2 Options

| id | default | depth | module | constraints (schema types) | autoInclude / flag | Notes |
|---|---|---|---|---|---|---|
| `page-factory` | false | full | ui | `requiresAnyOf [selenium]`, fixStep `web`, reason "PageFactory is part of selenium-support"; `alternatives: []` | flag `pageFactory` | With `multiWeb`, only the Selenium pages use `@FindBy`. Selenide is excluded on purpose (Selenide docs discourage it). Tooltip says "legacy style per Selenium docs" (§2.2). |
| `screenplay` | false | full | tests-ui (Screenplay `tasks/questions` live with the tests; **PROPOSAL**) | `requiresAnyOf [serenity]`, fixStep `approach`. Serenity's own constraints then force junit6 + selenium. | artifacts `serenity-screenplay`, `serenity-screenplay-webdriver` (5.4.2, aligned with `serenity-core`); flag `screenplay` | "Auto-suggest with Serenity" (decisions step 16) has no schema type for "suggest". **PROPOSAL:** UI-only hint when `serenity` is selected, or a new constraint type. The schema only has requiresAnyOf / conflictsWith / warnWith (`option.schema.json`). See R-P2. |
| `object-mother` | false | full | core | none | flag `objectMother`; uses `has.testData` if present | Emits `data/mothers/UserMother` and changes `TestDataFactory` to delegate to it. |
| `repository` | — | — | — | — | — | **Not an option** (R-P3): already emitted with `relationalDb`. It is listed in the read-only defaults as "Repository (with a relational DB)". |

New derived flags (`pageFactory`, `screenplay`, `objectMother`) belong in the flag map in `packages/generator/src/generate.ts` (l.174-217). This follows the plan 3a rule that templates test only `has.<flag>` and that no option id appears in engine logic.

### 3.3 Generator work for the missing defaults (PROPOSAL)

- **Page Component:**
  - Add `ui/<engine>/components/BaseComponent` (root locator / `WebElement` / `SelenideElement`) and one demo component, e.g. `HeaderComponent` used by `LoginPage`.
  - One template per engine (Playwright `Locator root`, Selenium `WebElement root`, Selenide `SelenideElement root`).
- **Builder:**
  - Add a `UserBuilder` in `core/data` (or a nested `DemoUser.Builder`).
  - `TestDataFactory.user()` returns `UserBuilder.aUser().build()`.
- **Facade (steps) for `classic`:**
  - Add a `steps` package (e.g. `steps/LoginSteps` as a plain class) between tests and pages, matching the layer rule. Alternatively, document that in `classic` the layer is optional (R-P4).

### 3.4 Tooltip examples (illustrative, 5–10 lines each; not compiled)

Illustrative only. Names follow the generated project (`LoginPage`, `DemoUser`). These snippets have not been compiled.

**POM + Fluent** (Playwright)
```java
public final class LoginPage {
  private final Page page;
  public LoginPage(Page page) { this.page = page; }
  public LoginPage open() { page.navigate(Config.baseUrl() + "/login"); return this; }
  public LoginPage loginAs(String user, String pass) {
    page.getByLabel("Username").fill(user);
    page.getByLabel("Password").fill(pass);
    page.getByRole(AriaRole.BUTTON, new Page.GetByRoleOptions().setName("Log in")).click();
    return this;
  }
}
```

**Page Component** (Selenium)
```java
public class HeaderComponent {
  private final WebElement root;
  public HeaderComponent(WebElement root) { this.root = root; }
  public String userName() { return root.findElement(By.cssSelector(".user")).getText(); }
  public void logout() { root.findElement(By.linkText("Logout")).click(); }
}
// in a page: new HeaderComponent(driver.findElement(By.tagName("header")))
```

**Builder**
```java
DemoUser admin = UserBuilder.aUser()
    .withRole("admin")
    .withEmail(TestDataFactory.uniqueId() + "@example.test")
    .build();
```

**Factory + ThreadLocal**
```java
public final class DriverFactory {
  private static final ThreadLocal<WebDriver> DRIVER = new ThreadLocal<>();
  public static WebDriver driver() {
    if (DRIVER.get() == null) DRIVER.set(new ChromeDriver());
    return DRIVER.get();
  }
  public static void quit() { DRIVER.get().quit(); DRIVER.remove(); }
}
```

**Strategy** (several web engines)
```java
public interface BrowserSession { void open(String url); void close(); }
// PlaywrightSession, SeleniumSession, SelenideSession implement it
BrowserSession session = Ui.session();   // picked by -Dui.engine=selenide
session.open(Config.baseUrl());
```

**Service Object**
```java
public final class UserService {
  private final RequestSpecification spec = ApiClient.create();
  public Response getUser(int id) {
    return given(spec).pathParam("id", id).get("/users/{id}");
  }
}
// test: assertThat(users.getUser(1).statusCode()).isEqualTo(200);
```

**Facade (steps)**
```java
public final class LoginSteps {
  private final LoginPage loginPage = new LoginPage(PlaywrightFactory.page());
  public void logInAsDefaultUser() {
    DemoUser user = TestDataFactory.user();
    loginPage.open().loginAs(user.username(), user.password());
  }
}
```

**Template Method** (`BaseTest`)
```java
public abstract class BaseTest {
  @BeforeEach void setUp() { openSession(); }
  @AfterEach  void tearDown() { TeardownRegistry.forCurrentThread().runAll(); closeSession(); }
  protected abstract void openSession();
  protected abstract void closeSession();
}
```

**Singleton (`Config` only)**
```java
public final class Config {
  private Config() {}
  public static String baseUrl() { return ConfigLoader.get("base.url"); }
  public static String env()     { return ConfigLoader.env(); }   // from -Denv=dev
}
```

**Listener**
```java
public final class ScreenshotOnFailure implements AfterTestExecutionCallback {
  @Override public void afterTestExecution(ExtensionContext ctx) {
    if (ctx.getExecutionException().isPresent()) Screenshots.save(ctx.getDisplayName());
  }
}
// @ExtendWith(ScreenshotOnFailure.class) on the base test
```

**Page Factory** (optional; Selenium only)
```java
public class LoginPage {
  @FindBy(id = "username") private WebElement username;
  @FindBy(id = "password") private WebElement password;
  @FindBy(css = "button[type=submit]") private WebElement submit;
  public LoginPage(WebDriver driver) { PageFactory.initElements(driver, this); }
  public void loginAs(String u, String p) { username.sendKeys(u); password.sendKeys(p); submit.click(); }
}
```

**Screenplay** (optional; Serenity only)
```java
Actor alice = Actor.named("Alice").whoCan(BrowseTheWeb.with(driver));
alice.attemptsTo(
    Open.url(Config.baseUrl() + "/login"),
    Enter.theValue("alice").into("#username"),
    Click.on("button[type=submit]"));
alice.should(seeThat(TheWebPage.title(), containsString("Dashboard")));
```

**Object Mother** (optional)
```java
public final class UserMother {
  private UserMother() {}
  public static DemoUser admin()    { return new DemoUser("admin", Env.get("APP_PASSWORD"), "admin"); }
  public static DemoUser newcomer() { return new DemoUser("new-" + RunId.get(), "Secret#1", "user"); }
}
// test: loginPage.loginAs(UserMother.admin())
```

**Repository** (with a relational DB; already emitted)
```java
public final class JdbcUserRepository {
  private final DataSource ds;
  public JdbcUserRepository(DataSource ds) { this.ds = ds; }
  public Optional<DbUser> findByEmail(String email) { /* SQL lives here, not in tests */ }
}
// test: assertThat(users.findByEmail(email)).isPresent();
```

The Screenplay snippet uses Serenity class names (`Actor`, `BrowseTheWeb`, `Open`, `Enter`, `Click`, `seeThat`, `TheWebPage`). They were not checked against the 5.4.2 API: **NOT VERIFIED**. `Env.get`, `RunId.get`, `UserBuilder` and `Screenshots.save` are illustrative names, not confirmed in the templates.

---

# Part B — The generated `AGENTS.md`

## 4. Facts about the AGENTS.md convention

From https://agents.md (fetched 2026-12-06):
- AGENTS.md is "a simple, open format for guiding coding agents", "a README for agents". The site says it is used by "over 60k open-source projects".
- Required fields: "No. AGENTS.md is just standard Markdown. Use any headings you like".
- Suggested sections: project overview, build and test commands, code style guidelines, testing instructions, security considerations. Also commit / PR guidelines.
- Nested files: "Agents automatically read the nearest file in the directory tree, so the closest one takes precedence". Conflicts: "The closest AGENTS.md to the edited file wins; explicit user chat prompts override everything".
- Test commands: "Will the agent run testing commands found in AGENTS.md automatically? Yes—if you list them."
- Stewardship: "AGENTS.md is now stewarded by the Agentic AI Foundation under the Linux Foundation".
- Ecosystem list on the site includes Codex, Jules, Factory, Aider, goose, opencode, Zed, Warp, VS Code, Devin, UiPath, Junie, Amp, Cursor, RooCode, Gemini CLI, Kilo Code, Phoenix, Semgrep, GitHub Copilot coding agent, Ona, Windsurf and Augment Code. These are the site's claims. The tools verified against their own docs are listed in the table below.
- Aider and Gemini CLI need configuration (FAQ): `.aider.conf.yml` → `read: AGENTS.md`; `.gemini/settings.json` → `{ "context": { "fileName": "AGENTS.md" } }`.

### 4.1 Tool support table

| Tool | File(s) it reads | Reads `AGENTS.md`? | Source |
|---|---|---|---|
| OpenAI Codex | `~/.codex/AGENTS(.override).md`, then per directory from the project root down to cwd: `AGENTS.override.md` → `AGENTS.md` → `project_doc_fallback_filenames`. Files are concatenated root→cwd, so closer files come later. Limit `project_doc_max_bytes` = 32 KiB. | **Yes, native** | https://developers.openai.com/codex/guides/agents-md (redirects to learn.chatgpt.com/docs/agent-configuration/agents-md) |
| GitHub Copilot cloud agent (GitHub.com, VS Code, JetBrains, Eclipse, Xcode) | `.github/copilot-instructions.md`, `.github/instructions/**/*.instructions.md`, `AGENTS.md` / `CLAUDE.md` / `GEMINI.md` | **Yes** | https://docs.github.com/en/copilot/reference/custom-instructions-support (body via `docs.github.com/api/article/body?pathname=...`) |
| GitHub Copilot code review (GitHub.com) | repo-wide, path-specific, and `AGENTS.md` / `CLAUDE.md` / `GEMINI.md` / `REVIEW.md` | **Yes** | same |
| GitHub Copilot Chat on GitHub.com | personal, `.github/copilot-instructions.md`, organization | **No** (not listed) | same |
| GitHub Copilot Chat in VS Code | `.github/copilot-instructions.md`, `.github/instructions/**`, `AGENTS.md` | **Yes** | same |
| GitHub Copilot Chat in Visual Studio / JetBrains / Eclipse / Xcode | Agent instructions are not listed for Chat in these IDEs (only for the cloud agent). The per-IDE Chat rows were summarised from the table, not read cell by cell. | **No** | same (**NOT VERIFIED** in detail) |
| GitHub Copilot CLI | Agent instructions: `AGENTS.md`, `CLAUDE.md`, `GEMINI.md` | **Yes** | same |
| GitHub docs: where agent files live | "You can create one or more `AGENTS.md` files, stored anywhere within the repository… the nearest `AGENTS.md` file in the directory tree will take precedence. Alternatively, you can use a single `CLAUDE.md` or `GEMINI.md` file stored in the root" | — | https://docs.github.com/en/copilot/how-tos/configure-custom-instructions/add-repository-instructions |
| Claude Code | `CLAUDE.md`, `.claude/CLAUDE.md`, `CLAUDE.local.md`, `.claude/rules/`. Reads `AGENTS.md` **only when no `CLAUDE.md` / `.claude/CLAUDE.md` / `CLAUDE.local.md` exists** in cwd or above, and only from v2.1.277. Not in some sessions (plugin disabled, first session after an upgrade, some Bedrock / telemetry-off sessions before v2.1.281). Recommended bridge: a `CLAUDE.md` with `@AGENTS.md` import. Does not read `AGENTS.override.md` / `AGENTS.local.md`. | **Yes, conditionally** | https://code.claude.com/docs/en/memory.md, sections "AGENTS.md", "When AGENTS.md support is unavailable", "Share one file with other coding tools" |
| Cursor | `.cursor/rules/*.mdc` (frontmatter `description` / `globs` / `alwaysApply`) and `AGENTS.md` ("Simple alternative to .cursor/rules") | **Yes** | https://cursor.com/docs/context/rules. On 2026-12-06 this URL redirected to `docs.grok.com/build/agents-window/rules`, a "Grok Build" page. **NOT VERIFIED** that this still describes the Cursor product. |
| Jules (Google) | "automatically looks for a file named AGENTS.md in the root of your repository" | **Yes** (root only per docs) | https://jules.google/docs/ |
| Gemini CLI | `GEMINI.md` by default; configurable via `context.fileName` (string or string[]) | **Only if configured** | `gh api repos/google-gemini/gemini-cli/contents/docs/reference/configuration.md` (l.1695-1699, l.2988); agents.md FAQ |
| Aider | Whatever is passed via `--read` / `/read` or `read:` in `.aider.conf.yml` (docs example: `CONVENTIONS.md`) | **Only if configured** | https://aider.chat/docs/usage/conventions.html |
| Zed (Zed Agent) | Personal `~/.config/zed/AGENTS.md` (Windows `%APPDATA%\Zed\AGENTS.md`). Project: "the **first matching** file" of `.rules`, `.cursorrules`, `.windsurfrules`, `.clinerules`, `.github/copilot-instructions.md`, `AGENT.md`, `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`. | **Yes, but `.github/copilot-instructions.md` wins over it** | `gh api repos/zed-industries/zed/contents/docs/src/ai/instructions.md` (l.12, l.28-38); `https://zed.dev/docs/ai/rules` returns 404, the live page is https://zed.dev/docs/ai/instructions |
| Factory, goose, opencode, Warp, Devin, Junie, Amp, RooCode, Kilo Code, Windsurf, Augment, Ona, Phoenix, Semgrep | — | Claimed by agents.md | **NOT VERIFIED** against each tool's docs |

Key consequences (facts from the rows above):
1. With `AGENTS.md` alone, a repository is covered natively by Codex, the Copilot cloud agent, code review and CLI, Copilot Chat in VS Code, Cursor, Jules, Zed, and Claude Code ≥ 2.1.277 (when there is no `CLAUDE.md`).
2. Copilot Chat on GitHub.com does not read `AGENTS.md`; it reads `.github/copilot-instructions.md`. Per the table, Copilot Chat in Visual Studio and the other IDEs does not either.
3. Two files interact in ways that need care:
   - If a `CLAUDE.md` exists, Claude Code reads only `CLAUDE.md`. A `CLAUDE.md` must therefore import `@AGENTS.md`.
   - Zed picks `.github/copilot-instructions.md` **before** `AGENTS.md`. A pointer-only `copilot-instructions.md` would leave Zed with just the pointer.

## 5. PROPOSAL — content of the generated `AGENTS.md`

### 5.1 Option and files

- **Option:** `agents-md` (in step `ci`/"Project hygiene", next to `.editorconfig`; or in step 16. See R-P8). Settings: `default: true`, `depth: full`, `module: root`, library-less, flag `agentsMd`.
- **Files emitted:**
  - `AGENTS.md` (root). Target size ≤ 8 KiB, well under Codex's 32 KiB combined default.
  - `CLAUDE.md` containing only:
    ```markdown
    @AGENTS.md

    <!-- Claude Code: AGENTS.md above is the single source of truth. Add Claude-only notes below. -->
    ```
    This is the bridge the Claude Code docs recommend for older versions and for sessions where Claude Code cannot read `AGENTS.md` (§4.1).
  - **No** `.github/copilot-instructions.md` by default (R-P9). Reasons:
    - The Copilot cloud agent, code review, CLI and VS Code Chat already read `AGENTS.md`.
    - A pointer file would shadow `AGENTS.md` in Zed.
    - Duplicating the full text creates two sources that drift once users edit one of them.
  - Optional checkbox **PROPOSAL:** "Also write `.github/copilot-instructions.md` (full copy for Copilot Chat on GitHub.com / Visual Studio)".
- Multi-module (spec §5.7): one root `AGENTS.md`. Nested `AGENTS.md` per module only if a later plan needs module-specific rules. Closest-wins makes this possible later without breaking anything.
- `framework-builder.json` records `agentsMd` in the selection, like every option (`core/framework-builder.json.hbs`).

### 5.2 Template (generated text in English; `{{…}}` = Handlebars, `[if …]` = selection-driven block)

```markdown
# AGENTS.md — {{projectName}}

Guidance for AI coding agents working in this repository. It is advice, not a gate: CI (`mvnw test`) is the real check.
Humans: start with README.md.

## Project overview
Test-automation framework generated by AQA Framework Builder {{generatorVersion}} (catalog {{catalogVersion}}).
| Area | Choice |
|---|---|
| Java / build | Java {{javaVersion}}, Maven (wrapper) |
| Runner | {{runnerName}} [if bdd: + {{approachName}}] |
| Web | {{webEngines}} [if multiWeb: default engine from `ui.engine`] |
| API | {{apiLibs}} |
| DB | {{dbLibs}} |
| Reports | {{reports}} |
| Config / DI | {{configLibs}} |

## Build and test commands
- Unix/macOS: `./mvnw test -Psmoke -Denv={{defaultEnv}}`
- Windows: `.\mvnw.cmd test -Psmoke -Denv={{defaultEnv}}`
- Full regression: `-Pregression`; one class: `-Dtest=LoginTest`
- [if multiWeb] Another engine: add `-Dui.engine=selenide`
- [if anyDb && testcontainers] Database tests need Docker: add `-Pdocker`
- [if allure] Report: `./mvnw -N allure:serve` (as in README, `core/README.md.hbs` l.660)
- Always run the smoke suite before finishing a change. Fix failures; do not skip or disable tests.

## Architecture and layers
`tests → steps → pages / api / db → core`, plus `data`. Dependencies point only to the right.
- `tests/` — test classes only: arrange via steps/data, act, assert. [if bdd: features in `src/test/resources/features`, glue in `tests/steps`]
- `steps/` — business-level actions (Facade) reused by tests.
- [if web] `ui/<engine>/pages/` — page objects: locators + actions, return `this` or the next page. **No assertions.**
- [if httpApi] `api/services/` — one service class per API resource; tests assert on the returned response/DTO.
- [if relationalDb] `db/<lib>/` — repositories hold all SQL; tests never write SQL.
- `core/` — config (`Config`, `ConfigLoader`), factories, `TeardownRegistry`, `RunId`.
- Patterns in use: [generated list from step 16, e.g. POM, Page Component, Fluent, Factory, ThreadLocal, Builder, Template Method (`BaseTest`) [if pageFactory: Page Factory] [if screenplay: Screenplay] [if objectMother: Object Mother]].

## Coding conventions
- Java {{javaVersion}}; follow `.editorconfig` [if spotless: and run `./mvnw spotless:apply`].
- Keep `Config` the only singleton; new settings go to `src/test/resources/config/<env>.properties` and are read via `Config`.
- Prefer small, single-purpose classes (SOLID, DRY, KISS). Do not add dependencies without updating `pom.xml` deliberately.

## Writing tests
- Tag fast critical checks as smoke: [junit: `@Tag("smoke")`] [testng: `groups = "smoke"`] [bdd: `@smoke` on the scenario].
- Never use `Thread.sleep`; use the engine's waits [playwright: auto-waiting/`assertThat(locator)`] [selenium: `WebDriverWait`] [selenide: `shouldBe(...)`].
- No assertions in page objects, services or repositories; assert in tests [or steps for BDD] with {{assertionsLib}}.
- Tests are independent and can run in parallel: no shared mutable state, no order dependence.
- Create data via `TestDataFactory` [if objectMother: / `*Mother`]; make it unique with `RunId`.
- Register cleanup with `TeardownRegistry.forCurrentThread()` right after creating data.

## Secrets and environments
- Secrets only via environment variables or a local `.env` (git-ignored). Never commit credentials, tokens or `.env`.
- Add new keys to `.env.example` with a placeholder value.
- Environment is chosen with `-Denv=<name>`; do not hard-code URLs.

## Do not touch
- `framework-builder.json` (generator metadata; regenerate instead of editing).
- `mvnw`, `mvnw.cmd`, `.mvn/wrapper/**`.
- Generated reports and `target/`.

## How to add …
- **A page object:** copy `ui/{{engine}}/pages/LoginPage.java`, extend `BasePage`, keep locators private, expose actions.
- [if httpApi] **An API client:** add `api/services/<Resource>Service` next to `UserService`, reuse `ApiClient` (see README "Adding a service").
- [if relationalDb] **A DB check:** add a method to the `*UserRepository` style class; the test asserts on its result.
- **A test:** extend [junit/testng: `BaseTest` or the engine base `{{EngineTest}}`] [bdd: write a scenario + step definitions].

## Pull request checklist
- [ ] `mvnw test -Psmoke -Denv={{defaultEnv}}` passes locally.
- [ ] New tests are tagged and independent; no `Thread.sleep`; no secrets.
- [ ] Layer rules respected (no assertions in page objects/services/repositories).
- [ ] README updated if commands or structure changed.
```

### 5.3 What varies by selection

| Selection (step) | Sections affected | Variation (source of truth in the generator) |
|---|---|---|
| Runner (`junit5` / `junit6` / `testng`) | Writing tests, How to add | `@Tag("smoke")` vs `groups = "smoke"`; `BaseTest` path (`runner-jupiter` / `runner-testng`); smoke profile `pom.ts` l.331-349 |
| Approach (`classic` / `cucumber` / `serenity`) | Overview, Layers, Writing tests | `@smoke` feature tags (`bdd-cucumber/pom/root/smoke.xml.hbs` adds `cucumber.filter.tags=@smoke` for TestNG); steps layer present / absent (R-P4); Serenity `@Step` libraries |
| Web engines | Commands, Layers, Waits | `ui/<engine>/pages`; `-Dui.engine` only if `multiWeb`; wait idiom per engine |
| API | Layers, How to add | `api/services/*Service`; omitted when there is no `httpApi` |
| DB | Commands, Layers, How to add | repositories, `-Pdocker` with Testcontainers (README l.424) |
| Reports | Commands | `allure:serve` etc. |
| Config / DI | Conventions, Secrets | `.env` via dotenv / `ConfigLoader`; Spring / Guice wiring notes |
| Step 16 optional patterns | Layers ("Patterns in use"), Writing tests | Page Factory / Screenplay / Object Mother lines |
| Step 17 hygiene (Spotless etc.) | Conventions | Formatter command |

All variation is driven by existing or new `has.<flag>` values. No option ids appear in the template (plan 3a global constraint).

## 6. Proposed rulings (risks and open questions)

- **R-P1.** Step 16 defaults are always-on generator behaviour, not catalog options. Only Page Factory, Screenplay and Object Mother become options. The step shows the defaults read-only with tooltip + example. This needs a decision on a `step.schema.json` extension vs UI-only data.
- **R-P2.** Screenplay: `requiresAnyOf [serenity]` (fixStep `approach`).
  - "Auto-suggest with Serenity" is implemented as a UI hint, not a new constraint type, unless the schema is extended.
  - Playwright Screenplay is out, because Serenity already conflicts with Playwright and `serenity-screenplay-playwright` lags at 5.3.11.
  - Standalone Java Screenplay libraries are not offered (G10: `mkutz/Shakespeare` last released 2025-03-01, 0.x).
- **R-P3.** Repository/DAO is not an option. It stays emitted with every relational DB library. MongoDB/Redis repositories are a separate, optional follow-up.
- **R-P4.** The `steps` layer for approach `classic`: either generate a minimal `steps` package (layers become uniform) or document it as optional. Recommendation: generate it, because decisions step 16 lists Facade (steps) as a default.
- **R-P5.** Status checks inside API services (REST Assured `UserService` `.statusCode(200)`): keep them as service contract checks, or move them into tests. Decide before `AGENTS.md` states "no assertions in services".
- **R-P6.** "Singleton only for `Config`": accept the existing test-infrastructure holders (`DemoSut.shared()`, `ApiStubs.shared()`, `ExtentReport`) as an explicit exception, or rename the rule to "no singletons in business layers".
- **R-P7.** Add a short "Patterns and principles" section to the generated README that mirrors the step-16 list, so humans see what AGENTS.md tells agents.
- **R-P8.** Where the `agents-md` option lives (step 16 vs step 17 hygiene). Recommendation: step 17, next to `.editorconfig` and Spotless, because it is repository hygiene, not architecture.
- **R-P9.** Emit `AGENTS.md` + `CLAUDE.md` (`@AGENTS.md`) by default. Do not emit `.github/copilot-instructions.md` by default (Zed precedence, duplication drift). Offer it as an opt-in full copy.
- **R-P10.** Keep `AGENTS.md` short (≤ 8 KiB) and free of version numbers that drift. Versions live in `pom.xml` and `framework-builder.json`.
- **R-P11.** The Page Factory tooltip must say "legacy style (Selenium docs, Legacy → Selenium 2)". It must not say "deprecated", because the class is not deprecated (§2.2).

## 7. Summary

| Item | Status today | Proposal |
|---|---|---|
| POM, Fluent, Factory, ThreadLocal, Template Method, Service Object, Listener | Emitted | Keep; show as read-only defaults |
| Page Component | Missing | Add per-engine `BaseComponent` + demo |
| Builder (test data) | Missing (library builders only) | Add `UserBuilder` |
| Strategy | Only with `multiWeb` | Keep |
| Facade (steps) | Only BDD | R-P4 |
| Singleton `Config` | Static facade + other holders | R-P6 |
| Page Factory | Missing | Option, Selenium only |
| Screenplay | Missing | Option, Serenity only |
| Object Mother | Partial (`TestDataFactory.user()`) | Option, `UserMother` |
| Repository/DAO | Emitted for relational DB | Not an option (R-P3) |
| AGENTS.md / CLAUDE.md | Not emitted | `AGENTS.md` + `CLAUDE.md` `@AGENTS.md`; no Copilot file by default |

## 8. NOT VERIFIED (collected)

1. No Decorator class in the templates. This rests only on a grep for class roles, not a full review.
2. "Selenium 4 deprecated PageFactory". No primary source found; the source code shows it is not deprecated.
3. That the catalog's `selenium-java` artifact brings `selenium-support` (`PageFactory`) transitively.
4. Serenity `PageObject` support for `@FindBy` (not fetched).
5. Whether `mkutz/Shakespeare` is published on Maven Central (`io/github/mkutz/shakespeare-core` returned no metadata).
6. Nat Pryce "Test Data Builders" as the remedy for Object Mother coupling (not fetched).
7. The Serenity Screenplay class names in the tooltip example (`BrowseTheWeb`, `Open`, `Enter`, `Click`, `seeThat`, `TheWebPage`) against the 5.4.2 API. Also the illustrative helper names (`Env.get`, `RunId.get`, `UserBuilder`, `Screenshots.save`).
8. That `https://cursor.com/docs/context/rules`, which redirects to `docs.grok.com`, still describes the Cursor product.
9. AGENTS.md support claimed on agents.md for Factory, goose, opencode, Warp, Devin, Junie, Amp, RooCode, Kilo Code, Windsurf, Augment, Ona, Phoenix and Semgrep.
10. Cell-by-cell detail of the Copilot Chat rows for Visual Studio, JetBrains, Eclipse and Xcode. They were summarised: agent instructions are listed only for the cloud agent and CLI rows there.
11. That the `.github/copilot-instructions.md` pointer approach would let Copilot Chat on GitHub.com follow a link to `AGENTS.md`. Untested.
