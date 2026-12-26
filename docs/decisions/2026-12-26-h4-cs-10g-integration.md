# C#: етап 10g — інтеграція з етапами 10d, 10e, 10f і 10h

- ✅ **Рішення R-C209:** як етап 10g працює разом з іншими етапами — ціна помилки: середня (опція мовчки не діє або
  ключ хмари потрапляє не туди).
  1. **Доповнення до R-C171.** З Reqnroll лишаються всі тестові класи, яким не потрібен базовий тест: бази даних,
     протоколи, інфраструктура, утиліти, пристрої, тестові дані. Не генеруються лише класи на `BaseTest` і
     `ApiBaseTest`, наскрізний приклад, мобільні тести, `ConfigTests` і тести API користувачів, які замінюють фічі. До цього
     опції етапів 10c–10h з Reqnroll не мали жодного тесту, а README і категорія `Docker` їх обіцяли.
  2. **Віддалені браузери з Reqnroll.** `Hooks/PlaywrightHost.cs` відкриває браузер у хмарі `CLOUD_BROWSER`, потім на
     сервері `PW_TEST_CONNECT_WS_ENDPOINT`, потім локально: той самий порядок, що в `BaseTest`. Selenium і Atata йдуть через
     `DriverFactory`.
  3. **Playwright WebSocket і Reqnroll** не поєднуються (правило в YAML з поясненням): уся опція — один тестовий клас на
     `BaseTest`, тож вибір мовчки нічого не дав би.
  4. **MSTest із Reqnroll.** Єдиний `[AssemblyCleanup]` проєкту належить Reqnroll, тому контейнери баз даних прибирає хук
     `[AfterTestRun]`, а не `DbTestRun`. Файли до результату з ReportPortal додає `ResultFiles` (R-C310), також в Atata.
  5. **Хмари пристроїв і браузерів** лишаються окремими опціями: `browserstack` і `sauce-labs` (крок `mobile`),
     `browserstack-web` і `sauce-labs-web` (крок `infrastructure`); тексти посилаються одна на одну. Обліковий запис
     постачальника один: ті самі змінні, по одному рядку в `.env.example` і `compose.yaml`. Перемикачі `MOBILE_CLOUD` і
     `CLOUD_BROWSER` окремі. Адресу пристроїв задає лише `APPIUM_URL`; `SAUCE_REGION` стосується браузерів.
  6. **Маскування** лишається у двох класах (`MobileConfig.Masked`, `CloudBrowser.Masked`): мобільний код генерується і без
     кроку `infrastructure`. З `dotnetenv` `MobileConfig` спершу завантажує `.env`, як `EnvironmentVariables`.
  7. **Atata без хмарних браузерів і Selenium Grid.** Правила цих опцій і далі вимагають Playwright або Selenium, тож для
     Atata вони недоступні з поясненням. Код `DriverFactory` спільний, але сесію Atata на віддаленому браузері не перевірено.
  8. **Users.feature** генерується лише з RestSharp або request API Playwright: з самим HttpClient чи Refit її кроки не
     компілювалися. Їхні тестові класи лишаються.

## Відкладені відомі обмеження

- **Хмарні браузери Selenium (10h)** використовують типовий `RemoteWebDriver`, який виконує переспрямування. Адреси хабів
  сталі та https, тож ризик низький; мобільний `MobileCommandExecutor` переспрямувань не виконує.
