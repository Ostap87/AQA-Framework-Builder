# Framework Builder — журнал рішень

Тут фіксуються узгоджені рішення по кроках. Статуси: ✅ узгоджено · 🟡 на обговоренні · ⏳ ще не розглядали.

## Загальні правила

| # | Рішення | Статус |
|---|---------|--------|
| G1 | Застосунок-майстер: користувач крок за кроком обирає мету, домен, мову, бібліотеки, патерни, CI; кнопка **Build** генерує готовий скелет проєкту (структура, Maven/Gradle, конфіги, resources, page objects, README). Тривалість для користувача — 15–60 хв. | ✅ |
| G2 | Перша мова — **Java**. Інші мови — пізніше. | ✅ |
| G3 | Кожна опція має короткий опис: навіщо її обирають, у чому краща за аналоги. Без «води». | ✅ |
| G4 | Кількість рекомендованих аналогів пропорційна ринку: ~4–5 реально вживаних → показуємо всі; ~20 → ~10; ~100 → 25–30. Відбір — за фактичним використанням у галузі, не за кількістю відгуків. | ✅ |
| G5 | Доменні пресети (medical, insurance, finance, automotive, sport, health тощо) — рекомендація, не обов'язкова умова. | ✅ |
| G6 | Під час розробки код перевіряється агентами-рецензентами (один пише, інший перевіряє). Усередині застосунку AI-агенти не працюють. | ✅ |
| G7 | Порядок роботи: спершу узгоджуємо каталог по кроках → дизайн → план → реалізація. | ✅ |
| G8 | **Сумісність:** якщо опція несумісна з уже зробленим вибором (версія Java, тест-раннер, інша бібліотека), вона показується **disabled** з поясненням: з чим саме не працює, до якого кроку повернутися й що змінити, і який сумісний аналог можна взяти замість неї. Для цього кожна бібліотека в каталозі має дані про сумісність (версії Java, раннери, конфлікти). | ✅ |
| G9 | Перед реалізацією — окремий прохід перевірки каталогу: актуальні версії й сумісність кожної бібліотеки з Java 21/25 та обраними раннерами за офіційними джерелами. | ✅ |
| G10 | Інструменти, які більше не підтримуються (архівовані, без релізів і розвитку), **не пропонуються взагалі**. (Відрізняється від G8: несумісне — disabled; непідтримуване — приховане.) | ✅ |
| G11 | **Версії:** за замовчуванням — найпопулярніша на сьогодні версія; додатково — попередня, якою ще масово користуються, і новіша, якщо вона є. | ✅ |
| G12 | **Платність:** кожна опція має позначку моделі ліцензування, видиму одразу (не лише в tooltip): **💲 Платна** (лише комерційна), **🆓💲 Freemium** (безкоштовний рівень з обмеженнями; в tooltip — які саме), без позначки — безкоштовна / open source. Умови перевіряються в G9. | ✅ |
| G13 | Винятки з G10 за рішенням користувача: непідтримувані опції показуються з ⚠ і tooltip — Owner, ExtentReports, Reflections, uchagani/stagehand, ChainTest, Apache JMeter + jmeter-maven-plugin, Guice. | ✅ |
| G14 | **Ліцензії:** обмежувальні ліцензії позначаються одразу біля назви — **⚖ AGPL / FSL / пропрієтарна безкоштовна** — з tooltip, що це означає для комерційного продукту (jPOS — AGPL, Liquibase 5 — FSL, Gatling charts — пропрієтарна безкоштовна). | ✅ |

## Кроки майстра

| Крок | Тема | Статус |
|------|------|--------|
| 1 | Мова, версія Java, система збирання | ✅ |
| 2 | Тест-раннер (JUnit / TestNG) | ✅ |
| 3 | Підхід: TDD / BDD (Cucumber, Serenity, …) | ✅ |
| 4 | Web UI (Playwright, Selenium, Selenide, …) | ✅ |
| 5 | Mobile: Android / iOS | ✅ |
| 6 | API (REST Assured, …) + серіалізація JSON | ✅ |
| 7 | Інші протоколи: GraphQL, gRPC, SOAP, WebSocket, Kafka, RabbitMQ, MQTT + формати Protobuf, Avro | ✅ |
| 8 | Database (JDBC, ORM, драйвери, Testcontainers) | ✅ |
| 8a | Hardware / QAT: Modbus TCP, MQTT, OPC UA, SNMP, SCPI, послідовний порт (план 3h) | ✅ |
| 9 | Assertions | ✅ |
| 10 | Тестові дані | ✅ |
| 11 | Конфігурація та DI | ✅ |
| 12 | Логування | ✅ |
| 13 | Звіти | ✅ |
| 14 | Утиліти (Lombok, Guava, Commons, Awaitility, PDFBox, JSoup, AWS SDK, MinIO, Bouncy Castle, …) | ✅ |
| 15 | Нефункціональне тестування: accessibility (axe-core), visual, performance (Gatling/JMeter), security (OWASP ZAP) | ✅ |
| 16 | Патерни проєктування та архітектура | ✅ |
| 17 | CI/CD і VCS (GitHub, GitLab, Jenkins, TeamCity, Bitbucket, …) | ✅ |
| 18 | Інфраструктура (Docker, Selenium Grid, Keycloak, WireMock, device farms, …) | ✅ |
| 19 | Доменні пресети | ✅ |
| 20 | Дані проєкту (назва, groupId, package) + підсумок і Build | ✅ |

## Деталі узгоджених кроків

### Крок 1 — Мова, версія, збирання ✅
- За замовчуванням: **Java 21 LTS + Maven** з Maven Wrapper (`mvnw`).
- За G11: попередня масова — **Java 17 LTS**; новіша — **Java 25 LTS** (несумісні з нею бібліотеки стають disabled, G8).
- Примітка: найсвіжіші знайдені публічні дані (New Relic, 2024) показували Java 17 як найпоширенішу в production; новіших даних не знайдено. Дефолт 21 — ваше рішення, перевіримо в G9.
- Альтернатива збирання: Gradle (Kotlin DSL).

### Крок 2 — Тест-раннер ✅
- За замовчуванням: **JUnit 6** (Jupiter API). Альтернативи: **TestNG**, **JUnit 5** (для сумісності).
- Генератор: `junit-platform.properties` для JUnit або `testng.xml` для TestNG.

### Крок 3 — Підхід ✅
- Перемикач **Classic / BDD**. За замовчуванням: **Classic (code-first)**.
- BDD: основний — **Cucumber-JVM**; альтернатива — **Serenity BDD**.
- JBehave **прибрано** за G10: останній реліз core — 5.2.0 (вересень 2023), активного розвитку немає.
- Karate — розглядаємо на кроці 6 (API).
- Для BDD генератор створює `src/test/resources/features`, пакети `steps`, `hooks` і runner-клас під обраний раннер.

### Крок 4 — Web UI ✅
- Основні (можна обрати один або кілька): **Playwright for Java** (за замовчуванням), **Selenium WebDriver 4**, **Selenide**.
- Якщо обрано кілька — спільний інтерфейс + `DriverFactory` з реалізацією під кожен рушій.
- Додаткові (вимкнені за замовчуванням): WebDriverManager, Selenium-Jupiter (сумісність з JUnit 6 — G9), `io.github.uchagani:stagehand` (Page Objects для Playwright), Browserbase Stagehand Java (AI; лише Java ≤ 21 → disabled на Java 25).
- Selenoid — не пропонується (G10, архівовано 17.12.2024).
- **Стан (план 3e3):** вибір браузерів — окремий крок майстра «Браузери» (`browsers`, порядок 5): Chrome, Firefox, Edge, WebKit (лише Playwright). Перший обраний — браузер за замовчуванням (`browser.name`); два й більше — матриця в CI.

### Крок 5 — Mobile ✅
- Необов'язковий крок (за замовчуванням вимкнений); користувач обирає Android / iOS / обидва.
- За замовчуванням: **Appium 3 + java-client 10** (потребує Selenium ≥ 4.35 — зв'язок із кроком 4, G8).
- Альтернативи: **Appium 2 + java-client 9** (попередня, G11; новіші iOS-драйвери вимагають Appium 3), **Espresso** (лише Android, потрібен код застосунку).
- Додатково: Selenide-Appium (якщо обрано Selenide; підтримку перевірити в G9).
- **Стан (план 3g):** крок «Mobile» (`mobile`, порядок 6, після «Браузерів»): Appium Android (UiAutomator2) і iOS (XCUITest) на **java-client 11.1.0** (Selenium ≥ 4.50; каталог — 4.54.0), хмари BrowserStack і Sauce Labs як набори capabilities. java-client 10 і Appium 2 не пропонуються, Espresso й Selenide-Appium відкладено (R-P1, R-P3 плану 3g).
- Не Java → не пропонуються: XCUITest (Swift), Maestro, Detox.
- iOS запускається лише на macOS + Xcode; на Windows — через хмарні ферми (крок 17). README попереджає про це.

### Крок 6 — API + JSON ✅
- **6.1 API-клієнти** (multi-select), усі в каталозі: **REST Assured** (за замовчуванням; 6.x, попередня 5.x; 7.0 — після GA), **Karate**, **Retrofit** (3.x, попередня 2.x), **OkHttp** (5.x, попередня 4.12), **Java HttpClient**, **Playwright APIRequestContext** (лише якщо обрано Playwright, G8).
- **6.2 JSON:** **Jackson 2.x** (за замовчуванням), **Jackson 3.x**, **Gson** (maintenance mode — з позначкою). Jakarta JSON-B — **не включаємо**.
- **6.3 Додаткові**, усі в каталозі: JSON Schema validation (REST Assured module), JsonUnit / JSONAssert, Pact JVM. За замовчуванням вимкнені — моє рішення, можна змінити.
- Генератор: `ApiClient` (базові `RequestSpecification`), пакети `models` (DTO), `services`, `resources/schemas`.
- Номер актуальної версії REST Assured 6.x — уточнити в G9 (джерела розходяться).

### Крок 7 — Інші протоколи та формати ✅
- Необов'язковий; користувач позначає лише наявні в продукті протоколи. За замовчуванням для кожного — варіант із ⭐.
- **GraphQL:** REST Assured ⭐ (`.graphql` файли), Spring `HttpGraphQlTester` (лише Spring).
- **gRPC:** grpc-java ⭐ + генерація з `.proto` (Maven-плагін — G9), WireMock gRPC extension.
- **Protobuf:** protobuf-java ⭐ + protobuf-java-util. **Avro:** Apache Avro + avro-maven-plugin (ліцензії Confluent-серіалізаторів — G9).
- **SOAP:** REST Assured + XmlPath ⭐, Apache CXF (WSDL → клієнт), Spring-WS (лише Spring).
- **WebSocket:** OkHttp ⭐, Jakarta WebSocket (Tyrus), Playwright `routeWebSocket` (лише Playwright).
- **Kafka:** kafka-clients ⭐, Spring Kafka (лише Spring), Testcontainers Kafka. **RabbitMQ:** RabbitMQ Java Client. **MQTT:** HiveMQ MQTT Client.
- Генератор: `resources/graphql/`, `src/test/proto/`, `resources/wsdl/`, пакети `messaging/` (producer/consumer + Awaitility) і `grpc/`, брокери в compose.
- **Стан (план 3i):** крок «Інші протоколи» (`protocols`, порядок 8, після «API»; наступні кроки зсунулися на один). Опції: **GraphQL** і **SOAP** через REST Assured (`.graphql`-файли, `XmlPath`, `resources/wsdl/`), **gRPC** (grpc-java 1.86.0, сервер у процесі, генерація з `.proto` через `protobuf-maven-plugin`), **Protocol Buffers** (protobuf-java + util 4.36.2), **Apache Avro** 1.12.2 (`avro-maven-plugin`), **WebSocket** (OkHttp 4.12.0, Tyrus 2.2.2, Playwright `routeWebSocket`), **Kafka** (kafka-clients 4.4.0) і **RabbitMQ** (amqp-client 5.38.0 без Netty), для брокерів — тести Testcontainers із тегом `docker`. Набір «API та протоколи». **MQTT** не дублюється — це опція `mqtt-hivemq` кроку «Hardware / QAT» (R-P3 плану 3i). Spring `HttpGraphQlTester`, Spring-WS, Spring Kafka, Apache CXF, WireMock gRPC extension, серіалізатори Confluent і compose із брокерами відкладено (R-P1 плану 3i).

### Крок 8 — Database ✅
- **8.1 Доступ** (multi-select): **JDBC** (за замовчуванням, з обгорткою `DbClient`), **Spring JdbcTemplate** (без Spring Boot), **Jdbi 3**, **Hibernate ORM** (7.x, попередня 6.x), **MyBatis**. jOOQ — **не включаємо**.
- **8.2 Драйвери** (multi-select): **PostgreSQL** (за замовчуванням), MySQL, MariaDB, Oracle (`ojdbc` — артефакт уточнити в G9), MS SQL Server, **SQLite** (xerial `sqlite-jdbc`), MongoDB, Redis (Jedis / Lettuce), H2.
- **8.3 Пул:** HikariCP — автоматично для JDBC / JdbcTemplate / Jdbi.
- **8.4 Тестове середовище БД** (за замовчуванням вимкнено): Testcontainers (2.x, попередня 1.x; потрібен Docker; JUnit 6 — G9), Flyway, Liquibase.
- Генератор: `DbClient`, `ConnectionManager`, `src/test/resources/db/`, налаштування БД для кожного середовища.


### Крок 8a — Hardware / QAT ✅
- Необов'язковий крок (за замовчуванням нічого не обрано), додано в плані 3h: кваліфікаційні та приймальні тести (QAT) для заліза й прошивки.
- **Стан (план 3h):** крок «Hardware / QAT» (`hardware`, порядок 9, після «Database»; наступні кроки зсунулися на один; із плану 3i — порядок 10). Протоколи: **Modbus TCP** (j2mod 3.4.0), **MQTT 3.1.1** (HiveMQ MQTT Client 1.4.2), **OPC UA** (Eclipse Milo 1.1.8), **SNMP v2c** (SNMP4J 3.13.2); прилади: **SCPI через TCP** (згенерований код, без бібліотеки) і **послідовний порт** (jSerialComm 2.11.4). Кожна опція генерує симулятор, який smoke-тест запускає в процесі на loopback, і спільне ядро QAT (`Device`, `TestStation`, `Limits`, `Measurement`, `TestRecord` у JSON за мотивами OpenHTF).
- Python-інструменти (OpenHTF, pytest-embedded) не генеруються; CAN, BLE, USB, CoAP, PLC4X, ATML/STDF, JVisa, Renode/QEMU/OpenOCD, Robot Framework remote, labgrid/LAVA і Pi4J відкладено (R-P1 плану 3h).

### Крок 9 — Assertions ✅
- За замовчуванням: **AssertJ** (soft assertions, recursive comparison). Альтернатива: **Google Truth**. Вбудовані JUnit / TestNG — завжди доступні.
- Hamcrest — автоматично лише разом із REST Assured.
- Автоматично з інструментами: Playwright `assertThat(locator)`, Selenide `shouldHave/shouldBe`.
- Генератор: приклад soft assertions у `BaseTest` під обраний раннер.

### Крок 10 — Тестові дані ✅
- **10.1 Генерація** (multi-select): **Datafaker 2.x** (за замовчуванням), **Instancio** (підтримка — G9), **EasyRandom**. Java Faker (DiUS) — не пропонується (G10), Datafaker 1.x — не пропонується.
- **10.2 Джерела даних:** **JSON** (Jackson, за замовчуванням), YAML (Jackson YAML), CSV (Apache Commons CSV), Excel (Apache POI); інтеграція з `@ParameterizedTest` / `@DataProvider`.
- Генератор: `TestDataFactory`, `src/test/resources/testdata/{env}/`, приклад data-driven тесту.
- Protobuf — додано до кроку 7 (разом із gRPC / Kafka).

### Крок 11 — Конфігурація та DI ✅
- **11.1 Конфігурація** (усі в каталозі): **власний `ConfigLoader`** (файли `.properties` + `-D` + env + `.env`; за замовчуванням), Typesafe Config (файли `.conf`), SmallRye Config, Spring `@ConfigurationProperties` (лише зі Spring, G8; **відкладено у плані 3c2, рішення R-P2**: анотація живе в `spring-boot`, а не в Spring Framework), **Owner (aeonbits)** — **виняток із G10 за рішенням користувача**: показується з підказкою при наведенні «⚠ Давно не підтримується (останній реліз 1.0.12)».
- Секрети: `.env` (dotenv-java) локально, CI secrets — крок 16; `.env` у `.gitignore`.
- **11.2 DI** (усі в каталозі): **без DI-контейнера** (за замовчуванням), Spring, Guice (статус — G9), PicoContainer (лише з BDD; автоматично пропонується при BDD).
- Генератор: `src/main/resources/config/{env}.properties` (для Typesafe Config — `{env}.conf`; YAML-файли конфігурації не генеруються, рішення R-P1 плану 3c2), `ConfigLoader`, `Config`, `.env.example`. Пріоритет: `-D` > змінна середовища > `.env` > файл.
- UI-правило: опції з позначкою «не підтримується» мають іконку ⚠ і tooltip з поясненням.

### Крок 12 — Логування ✅
- **SLF4J** (завжди) + **Logback** (за замовчуванням) або **Log4j 2** (≥ 2.17.1). Log4j 1.x — не пропонується.
- Генератор: консоль + файл `target/logs/`, MDC з назвою тесту, лог тесту прикріплюється до звіту, рівні логування по середовищах через конфіг.

### Крок 13 — Звіти ✅
- **13.1** (multi-select): **Allure Report 2** (за замовчуванням; середовище виконання звіту закріплено на 2.46.2, бо `allure-maven` 3.x без `reportVersion` будує Allure 3), Allure Report 3 (новіша; потребує опції Allure Report — адаптери ті самі; `allure-maven` сам завантажує Node.js ≥ 22.18; генерацію звіту не запускали ні локально, ні в CI; потрібен ручний запуск користувачем), ReportPortal (лише агент і конфігурація; сервер — крок 18), ChainTest ⚠ (статус — G9), **ExtentReports ⚠** (згортається автором; tooltip).
- **13.2 Автоматично:** Surefire JUnit XML (завжди), Cucumber HTML/JSON (BDD), Serenity reports (Serenity), Playwright trace/video (лише для падінь).
- Вкладення при падінні: скриншот, page source, лог тесту, HTTP request/response (Allure REST Assured filter).
- **13.3 TMS-інтеграція** (за замовчуванням вимкнено): Azure DevOps Test Plans, TestRail, Xray, Zephyr, Qase, Allure TestOps — деталі в G9. **Виконано в плані 3d3** окремим кроком майстра «Управління тестами» (13, один вибір): Qase, Xray, Zephyr Scale, TestRail, Allure TestOps; Azure Test Plans і Zephyr Essential не пропонуються (R-P6 плану 3d3). **План 3d4:** Azure Test Plans перенесено в план 3e2 разом з Azure Pipelines (R-P2 плану 3d4). **План 3e2:** опція `azure-test-plans` (лише з Azure Pipelines): `PublishTestResults@2` завжди публікує результати JUnit, а параметр запуску `testPlan` вмикає задачу `AzureTestPlan@0`. 13.3 виконано повністю (Zephyr Essential не пропонується).

### Крок 14 — Утиліти ✅
> Нумерація кроків майстра: Assertions — 7, Logging — 10, Reports — 11, Utilities — 12, CI — 13 (нумерація специфікації — 9, 12, 13, 14, 17). Крок «Утиліти» з'явився в плані 3d (частина C — повтори); решту утиліт додав план 3d2. Крок має групи A–H із заголовками (поле кроку `groups`, поле опції `group`).
За замовчуванням увімкнено: **Lombok, Apache Commons Lang3, Awaitility**; AspectJ — автоматично з Allure. Решта — опції:
- A «Генерація коду»: Lombok (за замовчуванням), MapStruct (⚠ Java 25 не задокументовано), Manifold (Java 8–27 за документацією)
- B «Базові помічники»: Lang3 (за замовчуванням), Commons IO, Commons Text, Guava
- C «Очікування та повтори»: Awaitility (за замовчуванням); JUnit Pioneer (лише JUnit 5); для TestNG — `IRetryAnalyzer`; Surefire `rerunFailingTestsCount`
- D «Сканування classpath»: Reflections ⚠ (tooltip: останній реліз 0.10.2, жовтень 2021, понад 5 років тому), ClassGraph (5.0.2 для Java 17/21, 6.0.2 для Java 25)
- E «Документи та HTML»: PDFBox, jsoup; Apache POI — через наявну опцію `data-excel` (окремої опції немає)
- F «SDK хмарних сховищ»: AWS SDK v2 (v1 — не пропонується, EOS 31.12.2025), Azure SDK, Google Cloud, MinIO; один хмарний SDK на проєкт
- G «Безпека та токени»: Bouncy Castle, Nimbus JOSE + JWT
- H «Пошта, валідація, моки, SSH»: Jakarta Mail (Angus), GreenMail (⚠ з JUnit 6), Hibernate Validator, Mockito (⚠ з JUnit 6), JSch (mwiede)

### Крок 15 — Нефункціональне тестування ✅
- Необов'язковий, за замовчуванням вимкнено. Не-Java інструменти (k6, Locust, Lighthouse) — не включаємо.
- **15.1 A11y:** axe-core (Deque) Selenium / Playwright ⭐ + `AccessibilityChecker` → Allure.
- **15.2 Visual:** власний `VisualComparator` ⭐ (у Playwright Java немає `toHaveScreenshot`), Applitools Eyes 💲, Percy 💲.
- **15.3 Perf:** Gatling ⭐ (Gatling Enterprise — 💲), JMeter DSL (Abstracta), JMeter + `jmeter-maven-plugin`.
- **15.4 Security:** ZAP by Checkmarx ⭐ (Docker + Java API client — G9), OWASP Dependency-Check.
- **15.5 Resilience:** Toxiproxy (Testcontainers).
- Maven-профілі `-Pa11y`, `-Pperf`, `-Psecurity`; окремі нічні/щотижневі запуски в CI.

### Позначки платності (G12) — попередній перелік, перевірити в G9
- **💲 Платні:** Applitools Eyes, Percy, Moon (Aerokube), Allure TestOps, TestRail, Xray, Zephyr, Gatling Enterprise.
- **🆓💲 Freemium / залежить від умов:** BrowserStack, Sauce Labs, TestMu AI, AWS Device Farm, Firebase Test Lab, Azure Playwright Workspaces, Browserbase Stagehand, Qase, SonarCloud / SonarQube (платні редакції), TeamCity, CircleCI, GitHub Actions / Azure Pipelines (ліміти хвилин), Okta, Auth0, Microsoft Entra ID, **Docker Desktop** (безкоштовний для малого бізнесу, освіти й особистого використання; платний для великих компаній).

### Крок 16 — Патерни та архітектура ✅
- Шари: `tests → steps → pages / api / db → core`, плюс `data`; кожен шар викликає лише нижчий.
- За замовчуванням: POM, Page Component, Fluent, Builder, Factory, ThreadLocal, Strategy, Service Object, Facade (steps), Template Method (`BaseTest`), Singleton лише для `Config`, Decorator/Listener.
- Опції: Page Factory, Screenplay (авто-пропозиція з Serenity), Object Mother, Repository/DAO.
- Принципи в коді та README: SOLID, DRY, KISS, незалежні тести, без `Thread.sleep`.
- UI майстра: tooltip з поясненням і прикладом коду 5–10 рядків для кожного патерну.
- **Стан (план 3d3):** крок майстра «Патерни та архітектура» (14, кілька виборів): Page Factory, Object Mother і `AGENTS.md` / `CLAUDE.md` (за замовчуванням). **План 3f:** записи архітектурних рішень (ADR, MADR 4.0.0, за замовчуванням) у `docs/adr/`. Screenplay, Page Component, Builder тестових даних, шар steps для classic, Decorator і перелік патернів за замовчуванням у майстрі — план 3d4 (R-P1 плану 3d3). Repository/DAO не є опцією: кожен вибір реляційної БД уже його генерує. **План 3d4:** усі 12 патернів за замовчуванням генеруються (нові `LoginForm` — Page Component для кожного web-рушія, `UserBuilder`, фасад `LoginSteps` для classic), README завжди має розділ «Architecture and patterns» з переліком «Default patterns», а крок майстра показує їх списком «Завжди включено» без перемикачів; опція Screenplay — лише із Serenity BDD і Selenium. Крок 16 виконано повністю.

### Крок 17 — CI/CD і VCS ✅
- **17.1 Хостинг** (один): **GitHub** (за замовчуванням), GitLab, Bitbucket, Azure DevOps Repos; + шаблони PR/MR, `CODEOWNERS`.
- **17.2 CI** (multi-select): **GitHub Actions** (за замовчуванням), GitLab CI, Jenkins (declarative), TeamCity (Kotlin DSL), Azure Pipelines, Bitbucket Pipelines, CircleCI.
- У кожному конфігу: smoke на PR, нічний regression, ручний запуск з вибором середовища; теги + Maven-профілі (`mvnw test -Psmoke -Denv=stage`); паралель і матриця; кеш Maven; секрети з CI; артефакти (Allure, логи, trace, скриншоти); публікація Allure.
- **17.3 Якість коду:** за замовчуванням `.editorconfig`, `.gitignore`, Spotless; опції — Checkstyle, PMD/SpotBugs, SonarQube/SonarCloud, Dependabot/Renovate.
- **Стан (план 3e):** 17.1 виконано — крок майстра «Система контролю версій» (`vcs`, 15, один вибір, обов'язковий, GitHub за замовчуванням) з GitHub, GitLab, Bitbucket Cloud і Azure DevOps Repos. 17.2 частково — крок `ci` (16) став множинним вибором і отримав Jenkins (declarative `Jenkinsfile`); GitLab CI, Azure Pipelines, Bitbucket Pipelines, TeamCity, CircleCI і «паралель і матриця» — план 3e2 (R-P1 плану 3e). 17.3 виконано, крім SonarQube/SonarCloud (план 3e2): крок «Якість коду» (`quality`, 17, кілька виборів) — Spotless (за замовчуванням), Checkstyle, PMD, SpotBugs, Dependabot, Renovate. **План 3e2:** 17.2 виконано — GitLab CI, Azure Pipelines, Bitbucket Pipelines, TeamCity (Kotlin DSL) і CircleCI; тести, перевірки коду й Sonar — паралельні задачі в кожному CI; матрицю браузерів перенесено в план 3e3 (R-P3 плану 3e2). 17.3 виконано — SonarQube Server / SonarQube Cloud (`sonar`, група «Платформи»).

### Крок 18 — Інфраструктура ✅
- **18.1:** **Docker** (`Dockerfile` + `docker-compose.yml`, за замовчуванням), Podman.
- **18.2 Браузери:** **локально** (за замовчуванням), Selenium Grid 4 (лише Selenium/Selenide), Playwright у Docker, Moon, BrowserStack, Sauce Labs, TestMu AI (ex-LambdaTest), Azure Playwright Workspaces (Java — G9; інакше disabled).
- **18.3 Mobile:** локальний Appium + Android Emulator (за замовчуванням), iOS Simulator (macOS), BrowserStack App Automate, Sauce Labs, TestMu AI, AWS Device Farm, Firebase Test Lab (Espresso).
- **18.4 Моки:** **WireMock** (за замовчуванням), MockServer.
- **18.5 Auth:** `AuthClient` (токени + кеш); провайдери: **Keycloak** (за замовчуванням, Testcontainers + realm у compose), Entra ID, Okta, Auth0, generic OIDC.
- **18.6 Сервіси в compose:** Kafka, RabbitMQ, ReportPortal, SonarQube — за потреби.
- **18.7 Secrets vault** (опція): HashiCorp Vault, Azure Key Vault, AWS Secrets Manager.

### Крок 19 — Доменні пресети ✅
- За замовчуванням: **Generic** (без пресету). Пресет лише попередньо позначає опції (💡 «рекомендовано для …» з поясненням) і додає в README розділ «Domain notes».
- 10 доменів: Medical/Healthcare (HAPI FHIR, Synthea, dcm4che, TMS), Health & Fitness, Finance/Banking/FinTech (Prowide, jPOS, Bouncy Castle + mTLS), Insurance (Excel/CSV, PDFBox, SOAP), Automotive (Appium AAOS, HiveMQ MQTT; ⚠ HIL/CAN — не Java), Sport/Betting (WebSocket, Kafka, Gatling), E-commerce/Retail, Telecom (gRPC, Kafka, SNMP4J), Logistics, EdTech (axe-core, WCAG).
- Пізніше за потреби: Government, Media/Streaming, Gaming, Travel.
- Версії доменних бібліотек — G9.

### Крок 20 — Дані проєкту, підсумок, Build ✅
- **20.1 Поля:** назва; `artifactId` (kebab-case з назви); `groupId` (перевірка формату); базовий package (перевірка зарезервованих слів); версія `1.0.0-SNAPSHOT`; опис; автор/команда; ліцензія (**Proprietary** / MIT / Apache-2.0); середовища `dev/stage/prod` з базовими URL; приклади тестів (**так**).
- **20.2 Підсумок:** усі вибори з кнопкою «змінити»; перевірка G8 блокує Build; список залежностей з версіями; попередній перегляд дерева файлів.
- **20.3 Build:** **ZIP**; опція `git init` + перший коміт; **експорт/імпорт налаштувань у JSON**.
- Критерій якості: `.\mvnw.cmd test -Psmoke -Denv=dev` проходить одразу на прикладах (з WireMock).

> Примітка: номери кроків після 14 зсунулися (додано крок 15). Посилання вище: «CI secrets — крок 16» → тепер **17**; «інфраструктура / хмарні ферми / сервер ReportPortal — крок 17» → тепер **18**.
- Генератор: `MobileDriverFactory`, capabilities у `src/test/resources/mobile/` (android/ios), базовий mobile page object (`@AndroidFindBy` / `@iOSXCUITFindBy`). **План 3g:** capabilities — у `src/main/resources/mobile/` бібліотеки `framework-mobile` (R-P10 плану 3g).

## Результати G9 (2026-12-03)

Джерела й таблиці: [catalog-verification.md](catalog-verification.md). Пункти з 🔵 застосовано автоматично за вже узгодженими правилами; пункти з ✅ затверджено користувачем 2026-12-03.

**Крок 1–4**
- 🔵 Java 21 за замовчуванням підтверджено: JetBrains 2025 — Java 21 ≈ 40 %, Java 17 ≈ 39 %.
- 🔵 Cucumber 8.x / Serenity 5.x — для JUnit 6 (Java 17+); Cucumber 7.34.x / Serenity 4.x — для JUnit 5 (G8 — версія підбирається автоматично).
- 🔵 `cucumber-testng` у Cucumber 8 позначено «deprecated for removal» → BDD + TestNG показується з ⚠.
- 🔵 Playwright `@UsePlaywright` зібрано під JUnit 5; офіційного переходу на JUnit 6 немає → генератор використовує **власне JUnit-розширення** для Playwright (моє рішення — безпечніше).
- 🔵 Selenium-Jupiter: Java 17+, не працює з TestNG → disabled з TestNG (G8).
- ✅ Browserbase `stagehand-java` — репозиторій **архівовано 22.10.2026** → приховано (G10).
- ✅ `io.github.uchagani:stagehand` — останній реліз і коміт 20.06.2022 → ⚠ (G13, як Owner).

**Крок 5–7**
- 🔵 Mobile: за замовчуванням **Appium 4 + java-client 11.x** (потрібен Selenium ≥ 4.50); попередня — Appium 3 + java-client 10.x (Selenium ≥ 4.35…4.42 залежно від мінорної версії). **Appium 2 — приховано** (G10).
- 🔵 REST Assured: **7.0.0 GA вийшла 27.11.2026** з несумісними змінами → за G11 за замовчуванням **6.3.0** (найпоширеніша), новіша — 7.0.0, попередня — 5.x.
- 🔵 Karate 2.x (`karate-junit6`) — Java 21+; Karate 1.5.2 — для Java 17; позначка 🆓💲.
- 🔵 Pact JVM: модулів для JUnit 6 і TestNG немає → disabled з ними (G8), доступний з JUnit 5.
- 🔵 JSONAssert — без розвитку з 2024 → приховано (G10); залишається JsonUnit.
- 🔵 Protobuf Maven-плагін: `xolstice` архівовано → **`io.github.ascopes:protobuf-maven-plugin`**.
- 🔵 WireMock gRPC extension — лише beta на WireMock 4 beta → не пропонується до стабільного релізу (G11).
- 🔵 Testcontainers 2.x: нові координати модулів (`testcontainers-kafka`, `testcontainers-toxiproxy` тощо).
- 🔵 Confluent `kafka-avro-serializer` — Apache 2.0 (окремий Maven-репозиторій Confluent).

**Крок 8–12**
- 🔵 Spring Framework 7 `SpringExtension` вимагає JUnit 6; Spring 6.2 — OSS-підтримка завершилась у червні 2026 → Spring + JUnit 5 — disabled (G8).
- 🔵 Instancio 6 — JUnit 6 (Java 17); для JUnit 5 — 5.6.0. EasyRandom 6.0.1 (Java 17), artifactId змінено на `easy-random`. Datafaker 3.0.0 — «новіша».
- 🔵 Hibernate: за замовчуванням 7.4, попередня 6.6; 8.0 (CR) — не пропонується.
- 🔵 Oracle — `ojdbc17`; MS SQL — варіант `jre11` (варіанту `jre17` немає).
- 🔵 Flyway Enterprise — 💲. Liquibase 5 — ліцензія **FSL** (source-available, не open source) — див. G14.
- 🔵 PicoContainer відновив розвиток (2.16) — позначку «перевірити» знято.
- ✅ Guice — релізів після 7.0.0 немає, але розробка в репозиторії триває → ⚠ замість приховування.
- 🔵 Log4j 2.26.x (попередня 2.25 LTS); Logback 1.6.x.

**Крок 13–14**
- 🔵 Allure Java 3.x (Java 17+) підтримує JUnit 6 через `allure-jupiter` (`allure-junit5` у 3.x немає). Allure Report 3 офіційно сумісний з allure-java, потрібен Node.js ≥ 22.18. Allure Report 2 лишається за замовчуванням (G11).
- 🔵 ClassGraph 6.x — лише JDK 25; для Java 17/21 — 5.0.2 (G8).
- 🔵 JUnit Pioneer: для JUnit 6 лише 3.0.0-RC1 → disabled з JUnit 6 до стабільного релізу; з JUnit 5 — 2.3.0.
- 🔵 ReportPortal, GreenMail, Qase: підтримку JUnit 6 не задокументовано → ⚠ з JUnit 6.
- 🔵 Zephyr: Java-інтеграція лише для JUnit 4 → передавання результатів через JUnit XML / REST API.
- 🔵 Azure DevOps Test Plans — 💲 (≈ $52 за користувача на місяць).
- 🔵 Apache POI 6.0.0 (Java 17+) — за замовчуванням; MapStruct 1.6.3; Angus Mail 2.0.5.
- 🔵 Tooltip Reflections: «останній реліз 0.10.2, понад 5 років тому».
- ✅ ChainTest — останній реліз і коміт 28.03.2025, JUnit 6 не підтримує → ⚠ (як ExtentReports).

**Крок 15, 17–19**
- ✅ **jPOS — ліцензія AGPL-3.0** (жорсткий copyleft); 3.x потребує Java 22/24, для Java 17/21 — 2.1.10 → див. G14.
- 🔵 Percy і Moon мають безкоштовні плани → 🆓💲 (не 💲).
- 🔵 Gatling: бандл звітів `gatling-charts-highcharts` — пропрієтарна безкоштовна ліцензія → примітка в tooltip.
- ✅ Apache JMeter — без релізів з 2024, `jmeter-maven-plugin` — з 2023 → ⚠ (JMeter досі масово використовується, на ньому працює JMeter DSL).
- 🔵 WireMock: за замовчуванням 3.13.2 (4.x — beta, не пропонується); JUnit 6 офіційно не заявлено → ⚠ з JUnit 6.
- 🔵 MockServer 9.x — Java 17+.
- 🔵 Vault: BetterCloud-драйвер мертвий з 2019 → **`io.github.jopenlibs:vault-java-driver`**.
- 🔵 dcm4che — не на Maven Central; генератор додасть репозиторій dcm4che у `pom.xml`.
- 🔵 Dependabot — повноцінно лише на GitHub; для GitLab / Bitbucket / Azure DevOps — Renovate (G8).
- 🔵 Azure Playwright Workspaces — Java не підтримує → **приховано** (як не-Java інструменти).

**Повторна перевірка (2026-12-04, план 3a: раннери й BDD)**
- 🔵 Serenity BDD 4.2.34 (лінія для JUnit 5) падає під час виконання з Selenium 4.54 → Serenity пропонується лише з JUnit 6 (5.4.2); з JUnit 5 — disabled.
- 🔵 Cucumber 8: html- і json-звіти потребують Jackson → у каталозі додано `jackson-bom`.
- 🔵 Maven Enforcer `dependencyConvergence` за замовчуванням пропускає scope `test` → вирівнювання Selenium і Groovy (REST Assured) забезпечують BOM (`selenium-bom`, `groovy-bom`).

**Повторна перевірка (2026-12-04, план 3b: Web UI)**
- 🔵 Selenide 7.19.3 залежить від Selenium 4.54.0 → у каталозі одна лінія Selenium: усі опції з `selenium-bom` імпортують 4.54.0 (дубль координат прибирається, розбіжність версій — помилка).
- 🔵 Selenium-Jupiter 6.x зібрано під JUnit 6 і він потребує Selenium → disabled з JUnit 5 і TestNG та без Selenium.
- 🔵 WebDriverManager 6.4.1: Selenium Manager уже визначає драйвери, тож це для команд, що фіксують версії драйверів або користуються його Docker/remote-можливостями; потребує Selenium або Selenide, із Serenity — ⚠.
- ⚠ stagehand 2.1.0: жодного релізу чи коміту з 2022-06-20 (G13); потребує Playwright (у його POM Playwright має scope `provided`).
- 🔵 Maven Enforcer `dependencyConvergence`: Selenide і WebDriverManager приносять різні версії транзитивних бібліотек (commons-lang3, error_prone_annotations, guava, commons-io, httpclient5, jackson-annotations, commons-codec) → у YAML закріплено найвищу версію, яку просить будь-яка опція каталогу; закріплення оголошені як артефакти (прапорець «лише dependencyManagement» відкладено — кандидат `managedOnly` на 3b2/3d).
- ✅ **Рішення:** кілька вебрушіїв → спільний шар (`ui.UiEngine`, `ui.BrowserSession`, `ui.LoginScreen`, `ui.Ui`), обраний ключем `ui.engine` (за замовчуванням — перший з обраних: playwright, selenium, selenide); класичні тести лишаються на кожному рушії окремо, **BDD-сценарії виконуються на `ui.engine`**. Serenity конфліктує з Playwright і Selenide.
- 🔵 Page object-и Playwright використовують role-first локатори (`getByLabel` / `getByRole`).
- 🔵 Дорожня карта: 3b поділено на 3b (веб, цей план) і 3b2 (крок 6: API-клієнти, JSON, JSON Schema, JsonUnit, Pact JVM).

**Повторна перевірка (2026-12-04, план 3b2: API + JSON)**

Джерела: Maven Central (`maven-metadata.xml` і POM кожного артефакту), README та changelog проєктів; повний перелік — у `docs/research/2026-12-04-plan-3b2-versions.md`.
- 🔵 Jackson: LTS-лінії — 2.21.9 (`jackson2`, без змін) і 3.1.9 (`jackson3`); 3.1.9 LTS — за замовчуванням, 3.3.0 (non-LTS) пропонується як новіша. У Jackson 3 `jackson-databind` має координати `tools.jackson.core`, а анотації лишаються `com.fasterxml.jackson.core` (2.21 для 3.1.9). Gson 2.15.0: README — «Gson is currently in maintenance mode» → `status: deprecated` із приміткою про режим підтримки.
- 🔵 REST Assured 6.x / 7.x підтримують Jackson 2, Jackson 3 і Gson; 5.5.7 — Jackson 3 не підтримує (`requiresAnyOf [jackson2, gson]`). Кожен варіант додає `rest-assured-bom`. 7.0.0 за наявності Jackson 3 віддає йому перевагу, а `json-schema-validator` 7.0.0 (networknt 3.0.9) сам приносить Jackson 3.
- 🔵 Retrofit 3.0.0 (попередня 2.12.0) залежить від OkHttp 4.12.0; конвертери — `converter-jackson` (Jackson 2) і `converter-gson`. Конвертера для Jackson 3 немає.
- 🔵 OkHttp 5.5.1: у Maven артефакт `okhttp` порожній, потрібен `okhttp-jvm`; разом із Retrofit 3.0.0 це дало б дублікати класів (`okhttp` 4.12.0 + `okhttp-jvm`).
- 🔵 Karate 2.1.4 (`io.karatelabs:karate-junit6`): Java 21+, JUnit у Karate має scope `provided` (потрібен власний `junit-jupiter`), ядро — MIT, платні IDE-плагіни й Enterprise → `freemium`. Karate 1.5.2 (`karate-junit5`) — для Java 17.
- 🔵 JsonUnit 6.4.1 — Java 17, потрібна одна JSON-бібліотека. Pact JVM 4.7.7 — лише `junit5` (модулів для JUnit 6 і TestNG немає); приносить Groovy 4.0.33, Kotlin 2.3.21, netty 4.2.19.Final; перевірено, що працює разом із Groovy 5 з BOM REST Assured. Приклад вимикає телеметрію Pact.
- 🔵 `java.net.http.HttpClient` — частина JDK 11+, артефакту немає. Playwright `APIRequestContext` — той самий артефакт `playwright`, версію дає опція `playwright`.
- 🔵 Закріплення версій (`kotlin-stdlib` 2.3.21 тощо) тепер оголошуються як `managedOnly` — лише в `dependencyManagement`, без прямої залежності (кандидат із плану 3b виконано).
- ✅ **Рішення R1:** одна JSON-бібліотека на проєкт (`jackson2`, `jackson3`, `gson` взаємно конфліктують, `fixStep: api`) — щоб не мати двох `ObjectMapper` з різною поведінкою. `jackson2` лишається в модулі `core`.
- ✅ **Рішення R2:** OkHttp — лише 4.12.0. Retrofit 3 побудовано на OkHttp 4; OkHttp 5 у Maven потребує `okhttp-jvm`.
- ✅ **Рішення R3:** Karate — лише 2.1.4: потребує JUnit 6 і Java 21+, конфліктує з Cucumber і Serenity. Karate 1.5.2 для Java 17 не пропонується.
- ✅ **Рішення R4:** Retrofit не пропонується з Jackson 3 (офіційного конвертера немає); альтернатива — Jackson 2 або Gson.
- ✅ **Рішення R5:** без JSON-бібліотеки `Json.java` не генерується, а `User` — простий `record`.
- ✅ **Рішення R6:** приклад Pact перевіряє тіло відповіді як рядок (без залежності від JSON-бібліотеки).
- 🔵 Нові комбо в harness: `api-*`, `karate-junit6-single`, `playwright-api-junit6-multi`, `bdd-cucumber-okhttp-junit6-single`, `bdd-cucumber-junit6-playwright-api-multi`, `api-extras-junit5-single`, `api-extras-selenium-junit5-multi` (мультимодульний проєкт із вебрушієм і додатками API), `api-clients-selenium-gson-junit6-single` (Selenium з OkHttp, Retrofit і Gson).

**Повторна перевірка (2026-12-05, план 3c: Database)**

Джерела: Maven Central (`maven-metadata.xml`, POM і байткод jar), GitHub (testcontainers-java, hibernate-orm, flyway, liquibase, mybatis-3), сторінка редакцій Flyway; повний перелік — у `docs/research/2026-12-05-plan-3c-db-versions.md`. Нумерація кроків майстра зсунулася: Database — крок 6 («База даних»), далі Assertions 7, Logging 8, Reports 9, CI 10.
- 🔵 Hibernate ORM: 7.4.17.Final (Apache-2.0) і 6.6.59.Final (LGPL-2.1-or-later; Java 11). **Змінилося порівняно з G9:** на Central з'явилися 8.0.0.CR1 і 8.0.0.CR2 (2026-11-24), тож «без 8.0 CR» більше не вірно; це не stable, у каталозі їх немає, вибір лише за суфіксом `.Final` (поле `<release>` метаданих вказує на CR). Hibernate 7.4 тестується з H2 2.4.240.
- 🔵 Spring JDBC 7.1.0 (Java 17, без Spring Boot); 6.2.x не пропонується — OSS-підтримка завершилася в червні 2026. Jdbi 3.55.0 (Java 17), MyBatis 3.6.0 (залежностей немає), HikariCP 7.1.0.
- 🔵 Драйвери: PostgreSQL 42.7.15; MySQL Connector/J **26.10.0** (нова нумерація, попередня 9.7.0); MariaDB 4.0.0 (Java 17; 3.5.11 — попередня, Java 8); Oracle `ojdbc17` 23.26.4.0.0; SQLite 3.54.1.0; H2 2.4.240 (новіша 2.5.252).
- ⚠ **Preview-релізи в метаданих:** у `mssql-jdbc` поле `<release>` вказує на `14.1.0.jre11-preview` (у каталозі — стабільна `13.6.3.jre11`), у Lettuce — на `8.0.0.BETA2` (у каталозі — 7.9.0.RELEASE). Версії для цих артефактів вибираються вручну, а не за `<release>`.
- 🔵 NoSQL: MongoDB sync 5.16.0, Jedis 8.1.0 (попередня 7.5.3), Lettuce 7.9.0.RELEASE (попередня 6.9.0.RELEASE). Jedis 8 використовує `RedisClient`, Jedis 7.5.3 — `JedisPooled`.
- 🔵 Testcontainers 2.0.5 (попередня 1.21.4): у 2.x модулі називаються `testcontainers-postgresql`, `-mysql`, `-mariadb`, `-oracle-free`, `-mssqlserver`, `-mongodb`; у 1.x префікс `testcontainers-` відсутній, а ядро 1.x приносить `junit:junit` 4.13.2. Redis стартує через `GenericContainer`. Артефакти — лише в модулі `db-tests` у мультимодульному проєкті.
- 🔵 Flyway 13.13.0 (попередня 12.11.0), community — Apache-2.0, Enterprise платна й не пропонується; модулі БД — приховані опції `flyway-postgresql`, `flyway-mysql`, `flyway-sqlserver`, `flyway-oracle`. Liquibase 5.0.4 — FSL-1.1-ALv2; 4.33.0 — Apache-2.0.
- 🔵 Maven Enforcer `dependencyConvergence`: закріплення `managedOnly` на найвищій версії, яку просить будь-яка опція — slf4j-api 2.0.20 (Hikari 2.0.17, Jedis і Testcontainers 1.7.36), jboss-logging 3.6.3 (Hibernate 7.4), jakarta.xml.bind-api 4.0.5 (7.4) і jakarta.activation-api 2.1.1 (6.6), commons-lang3 3.22.0, commons-collections4 4.6.0, commons-text 1.15.0 (Liquibase).
- 🔵 Ліцензії (G14): обмежувальними позначено `mysql` (`GPL-2.0-only WITH Universal-FOSS-exception-1.0`), `oracle` (`LicenseRef-Oracle-FUTC`) і `liquibase` (`FSL-1.1-ALv2`); у каталозі це `license.restrictive: true`. Hibernate 6.6 (LGPL) і MariaDB (LGPL-2.1-or-later) — лише в `details` / `license.note`, без прапорця.
- 🔵 Ключі конфігурації: `db.url`, `db.user`, `db.password`, `mongo.uri`, `redis.uri`. Демонстраційна in-memory H2 — у середовищі за замовчуванням; `stage` / `prod` беруть `DB_URL`, `DB_USER`, `DB_PASSWORD` зі змінних середовища, `.env.example` містить їх порожніми. Нові види модулів `db` і `tests-db`: у мультимодульному проєкті це модулі `framework-db` і `db-tests` (артефакти Testcontainers — лише в `db-tests`). `mongo.uri` і `redis.uri` порожні в усіх середовищах, значення задаються через `MONGO_URI` / `REDIS_URI`.
- 🔵 Профіль Maven `docker`: контейнерні тести мають тег `docker`, пропускаються без Docker і ніколи не запускаються в smoke та за замовчуванням. CI виконує їх лише на ubuntu через `HARNESS_DOCKER`. Для BDD кроків для БД не генерується.
- ✅ **Рішення R-P1:** `requiresAnyOf` драйверів (і Flyway/Liquibase) містить лише ті бібліотеки доступу, що існують на момент завдання; наступні завдання дописують свій id (фінальний стан той самий).
- ✅ **Рішення R-P2:** `testcontainers.requiresAnyOf` спершу — лише реляційні драйвери; MongoDB, Jedis і Lettuce та приховану `testcontainers-mongodb` додано пізніше.
- ✅ **Рішення R-P3:** жодна опція кроку Database не `default: true` — `default` попередньо вибирає опцію в майстрі й додавав би БД у кожен новий проєкт і в `defaults-multi`. Ціна помилки: пізніше поставити `default: true` на `jdbc`.
- ✅ **Рішення R-P4:** Spring JdbcTemplate лише 7.1.0 (6.2 без OSS-підтримки). Ціна помилки: додати варіант 6.2.19.
- ✅ **Рішення R-P5:** H2 — поточна 2.4.240 (з нею тестується Hibernate 7.4), новіша 2.5.252.
- ✅ **Рішення R-P6:** Hibernate + SQLite — попередження з назвою `hibernate-community-dialects`, а не автододана залежність (її версія має збігатися з варіантом Hibernate, чого правила варіантів не виражають). Ціна помилки: прихована опція на кожен варіант Hibernate.
- ✅ **Рішення R-P7:** контейнери Testcontainers стартують вручну (не через розширення junit-jupiter), щоб JUnit 5/6 і TestNG мали один шаблон; підтримку JUnit 6 розширенням не підтверджено. Ціна помилки: перейти на `@Testcontainers` / `@Container` для Jupiter.
- ✅ **Рішення R-P8:** план 3c охоплює лише крок Database; кроки 10–11 і правила тестових даних переходять у план 3c2 (≈ 25 опцій подвоїли б план).
- ✅ **Рішення:** демонстраційна H2 прописується в середовище за замовчуванням проєкту, а не в буквальне `dev` (імена середовищ довільні).
- ✅ **Рішення:** одна переносима демонстраційна DDL для всіх драйверів (`INTEGER` id, `VARCHAR`, `SMALLINT active = 1`) замість гілок на драйвер — проєкт може обрати кілька драйверів, а `BIT` різниться (PostgreSQL). Ціна помилки: міграції по вендорах (`{vendor}`).
- 🔵 Нові комбо в harness: `db-jdbc-junit6-single`, `db-jdbc-testng-multi`, `db-access-junit5-multi`, `db-hibernate-junit6-single`, `db-liquibase-jdbi-testng-single`, `db-testcontainers-junit6-single`, `db-api-testcontainers-junit5-multi`, `bdd-cucumber-db-junit6-single`.

**Повторна перевірка (2026-12-05, план 3c2: тестові дані, конфігурація, DI)**

Джерела: Maven Central (`maven-metadata.xml`, POM, байткод jar, дерева залежностей Maven 3.9.11 з `dependencyConvergence`), GitHub (EasyRandom, Owner, Guice, dotenv-java, PicoContainer), документація Spring і Serenity; повний перелік — у `docs/research/2026-12-05-plan-3c2-versions.md`. Нумерація кроків майстра зсунулася: «Тестові дані» — крок 8 (`data`), «Конфігурація та DI» — крок 9 (`config`), далі Logging 10, Reports 11, CI 12. `catalogVersion` — `2026.12.5`.
- 🔵 Datafaker: 2.7.0 (поточна) і 3.0.0 (новіша, 2026-11-28), Java 17, Apache-2.0. Шаблони використовують лише `name().fullName()`, `name().firstName()` і `internet().emailAddress()`, які є в обох лініях; у 3.0.0 зникли `date()`, `internet().username()/password()` і `name().username()`.
- 🔵 Instancio 6.2.2 (`instancio-core`, Java 17; `instancio-junit` лише для варіантів JUnit) і 5.6.0 (для JUnit 5). Модуля для TestNG немає, тож варіант TestNG використовує лише `instancio-core`. Варіант вибирається за раннером (`requiresAnyOf`).
- 🔵 EasyRandom 6.0.1 (`org.jeasy:easy-random`, Java 17, MIT); у README досі «maintenance mode» (зазначено в `details`). **Нове порівняно з G9:** приносить Datafaker 2.7.0 і slf4j-api 2.0.18.
- 🔵 Джерела даних: JSON (Jackson 2 або 3, Gson; за замовчуванням), YAML (приховані `jackson2-yaml` / `jackson3-yaml`; 2.x приносить snakeyaml 2.5, 3.x — snakeyaml-engine 3.0.1), CSV (Commons CSV 1.14.1; приносить commons-io 2.20.0 і commons-codec 1.19.0), Excel (POI 5.5.1 і 6.0.0; 6.0.0 потребує Java 17 і приносить log4j-api, xmlbeans, commons-compress 1.28.0, commons-collections4, commons-io і commons-codec 1.23.0). `data-json` та `data-yaml` власного артефакту не мають: вони автододають `jackson2` (або `jackson3`, якщо його вибрано).
- 🔵 Конфігурація: dotenv-java 3.2.0 (Java 11, без залежностей; за замовчуванням; пошук `.env` іде вгору від робочої теки й зупиняється після кореня проєкту, тож `.env` поза проєктом не читається), Typesafe Config 1.4.10, SmallRye Config 4.3.0 / 3.18.3 (Java 17), Owner 1.0.12 (BSD-3-Clause; **без релізу з 2020-06-06**, останні коміти лише `renovate[bot]`) → `status: deprecated` (G13 ⚠). Рівно один шар файлів конфігурації на проєкт: `typesafe-config`, `smallrye-config` і `owner` попарно конфліктують. Пріоритет не змінюється жодною з опцій: `-D` > змінна середовища > `.env` > файл (перевіряє згенерований `ConfigPrecedenceTest`).
- 🔵 DI: Spring 7.1.0 (`spring-context` + `spring-test`; `SpringExtension` 7.x потребує JUnit Jupiter 6, для TestNG — `AbstractTestNGSpringContextTests`; лише JUnit 6 і TestNG, не з Serenity), Guice 7.0.0 (**без релізу з 2023-05-12**, репозиторій активний) → `status: deprecated` (G13 ⚠), PicoContainer 2.16 (BSD-3-Clause; автододається з BDD). Один DI-контейнер на проєкт (`spring-di`, `guice`, `picocontainer` попарно конфліктують). Приховані `cucumber-picocontainer`, `cucumber-spring`, `cucumber-guice` — `bomManaged`, версію дає імпорт `cucumber-bom` (8.1.0 / 7.34.9, а з Serenity — 8.0.4); `cucumber-spring` і `cucumber-guice` самі Spring і Guice не приносять.
- 🔵 Закріплення збіжності (`managedOnly`, найвища версія, яку просить будь-яка опція): slf4j-api 2.0.20, snakeyaml 2.7, datafaker 2.7.0, jboss-logging 3.6.3.Final (SmallRye має внутрішній конфлікт 3.6.0 / 3.6.3; те саме закріплення, що й у Hibernate), `com.typesafe:config` 1.4.10 (Serenity 5.4.2 приносить 1.4.5), guava 33.8.0-jre (Guice 7.0.0 приносить 31.0.1-jre; те саме закріплення, що й у WebDriverManager), commons-logging 1.3.5 (Spring; Serenity має 1.2 і 1.3.5). **commons-codec піднято з 1.22.0 до 1.23.0** (POI 6.0.0 просить 1.23.0) у кожному файлі, що його оголошує; commons-io 2.22.0 без змін.
- 🔵 Правила тестових даних: `-Drun.id=<id>` задає префікс запуску; без нього це позначка часу плюс чотири випадкові символи. `TestDataFactory`, `RunId` і `TeardownRegistry` (`<package>.core.data`) генеруються для кожного проєкту разом зі smoke-тестами. Демонстрація очищення `UserLifecycleTest` генерується разом з HTTP API-опціями.
- 🔵 Serenity з PicoContainer іде через згенерований `SerenityPicoObjectFactory`; кроки з конструктором, що приймає Pages Serenity, не підтримуються. Guice з Cucumber підключається через `InjectorSource` у пакеті glue (`cucumber.properties` не потрібен).
- ✅ **Рішення R-P1:** файли конфігурації лишаються `.properties`; YAML-файлів конфігурації (рядок кроку 11) немає, Typesafe використовує `.conf`. Ціна помилки: ще один шар файлів пізніше.
- ✅ **Рішення R-P2:** Spring `@ConfigurationProperties` відкладено: анотація живе в `spring-boot` 4.2.0, не в артефактах Spring Framework, а прив'язка поза застосунком Boot не перевірена. Ціна помилки: ще одна опція пізніше.
- ✅ **Рішення R-P3:** `datafaker`, `data-json` і `dotenv` — `default: true`, бо `decisions.md` називає їх типовими. Ціна помилки: прибрати прапорець; змінюються комбо `defaults-*`.
- ✅ **Рішення R-P4:** Serenity зі `spring-di` або `guice` вимкнено (Serenity документує лише PicoContainer); альтернатива — `picocontainer`. Ціна помилки: увімкнути та додати комбо.
- ✅ **Рішення R-P5:** закріплення Datafaker — 2.7.0, найвищий *поточний* запит; закріплення не повинне нав'язувати всім `newer` 3.0.0. Datafaker 3.0.0 разом з EasyRandom — відоме обмеження, недосяжне, доки не передаються уподобання версій. Ціна помилки: обмеження або друге закріплення пізніше.
- ✅ **Рішення R-P6:** демонстрація очищення викликає API на WireMock через `HttpClient` JDK в одному спільному тесті, а не через кожну опцію API-клієнта. Ціна помилки: демонстрації на клієнт.
- ✅ **Рішення R-P7:** `TestDataFactory`, `RunId` і `TeardownRegistry` генеруються для кожного проєкту, з опцією даних чи без, бо правила стосуються всіх тестів. Ціна помилки: прив'язати до `has.testData`.
- ✅ **Рішення:** згенеровані тести рівня `core` (`TestDataFactoryTest`, `TeardownRegistryTest`, `ConfigPrecedenceTest`, приклади DI) розміщуються там само, де вже лежать шаблони тестів модуля `core`. Ціна помилки: перенести шаблони.
- ✅ **Рішення:** Karate з типовим `data-json` лишає автододавання `jackson2` (дані тестів у JSON потребують JSON-бібліотеки); перевірено комбо `api-karate-data-json-junit6-single`, `details` Karate виправлено. Ціна помилки: зробити `data-json` конфліктним із `karate`.
- ✅ **Рішення:** Serenity з PicoContainer — обгортка `SerenityPicoObjectFactory` (зберігає `@Steps`, `@Managed`, `@BeforeScenario` Serenity); запасний варіант — задокументоване застереження. Ціна помилки: користувачі Serenity втрачають ін'єкцію `@Steps` з PicoContainer.
- ✅ **Рішення (побічне виправлення плану 3c):** закріплення commons-logging 1.3.5 додано й на `spring-jdbc` разом із комбо `db-spring-jdbc-rest-assured-junit6-single`: без нього Spring JDBC і REST Assured давали розбіжність версій.
- ✅ **Виправлено:** `docsUrl` Serenity (404) тепер веде на `https://serenity-bdd.github.io/docs/guide/cucumber` (HTTP 200).
- 🔵 Нові комбо в harness: `data-generators-junit6-single`, `data-instancio-junit5-single`, `data-instancio-testng-multi`, `data-sources-junit6-multi`, `data-jackson3-httpclient-junit6-multi`, `data-yaml-jackson3-testng-single`, `api-karate-data-json-junit6-single`, `config-typesafe-junit6-single`, `config-typesafe-serenity-junit6-single`, `config-smallrye-testng-multi`, `config-owner-junit5-single`, `di-spring-junit6-multi`, `di-spring-testng-single`, `di-guice-junit5-single`, `di-guice-selenium-junit6-multi`, `bdd-cucumber-spring-junit6-single`, `bdd-cucumber-guice-testng-multi`, `db-spring-jdbc-rest-assured-junit6-single`; комбо `defaults-*` тепер містять `datafaker`, `data-json` і `dotenv`.
- ✅ Старі збережені вибори без ключів `data` і `config` завантажуються й генерують ті самі файли, що й раніше, окрім класів даних у `core` (R-P7), розділу правил у README і позначки версії каталогу. Для старих виборів Cucumber і Serenity додатково автододається PicoContainer, тож змінюються також `ScenarioContext`, конструктори класів кроків, залежність `cucumber-picocontainer` і (для Serenity) `SerenityPicoObjectFactory` разом із рядком `cucumber.object-factory`.

**Повторна перевірка (2026-12-05, план 3d: assertions, логування, звіти, повтори)**

Джерела: Maven Central (`maven-metadata.xml`, POM, байткод jar, дерева залежностей Maven 3.9.11 з `dependencyConvergence`, `javap` для Playwright і TestNG), реєстр npm (`allure`), GitHub (allure-maven, truth, chaintest, extentreports, junit-pioneer, client-java), документація Log4j, Surefire і Allure; повний перелік — у `docs/research/2026-12-05-plan-3d-versions.md`. Нумерація кроків майстра: Assertions — крок 7, Logging — 10 (single), Reports — 11 (multi), **Utilities — 12 (новий, multi, необов'язковий), CI — 13**. `catalogVersion` — `2026.12.6`.
- 🔵 Google Truth 1.4.5 (Java 8, Apache-2.0; новішої немає, репозиторій активний). Приносить guava 33.4.3-android, error_prone_annotations 2.41.0 і **`junit:junit` 4.13.2**; опція оголошена зі scope `test` (збіжність Enforcer пропускає scope `test`), закріплення guava 33.8.0-jre і error_prone_annotations 2.53.0 скопійовано з наявних. Клас `Expect` у Truth — правило JUnit 4, тож для Truth без AssertJ м'які перевірки йдуть через `assertAll` (JUnit) і `SoftAssert` (TestNG).
- 🔵 Log4j 2: 2.26.1 (поточна) і 2.25.6 (попередня, лінія LTS; дата на Central пізніша, бо це реліз старішої лінії); обидві значно вище порога 2.17.1. `log4j-bom` (імпорт), `log4j-slf4j2-impl`, `log4j-core` (`bomManaged`) і `slf4j-api` 2.0.20 (як в `slf4j-logback`). Log4j 3 (alpha/beta) і Log4j 1.x не пропонуються. `org.slf4j.MDC` працює через `ThreadContext`, тож ключ `testName` лишається незмінним.
- 🔵 Allure Java лишається на 3.1.1 (JUnit 6, TestNG) і 2.35.6 (JUnit 5); 3.2.0 з'явилася на Central 2026-12-04, за день до перевірки (G11, див. R-P1).
- ⚠ **Знахідка:** `allure-maven` 3.x без `reportVersion` будує **Allure 3** (3.33.0, з приватним Node.js у `.allure/`), а не Allure 2, як вимагає 13.1. Тобто до плану 3d згенеровані проєкти будували Allure 3. План 3d закріплює Allure 2 (`reportVersion` 2.46.2, лише JRE) для опції `allure` («Allure Report 2»); опція `allure3` ставить `reportVersion` 3.33.0 (npm `allure` 3.33.0, Node.js ≥ 22.18, Apache-2.0). Allure 3 читає ті самі `allure-results` (посібник міграції: ті самі файли результатів).
- 🔵 ReportPortal: `agent-java-junit5` 5.5.8 (JUnit 5, JUnit 6 під ⚠), `agent-java-testng` 5.6.8 (Java 11, Apache-2.0); `agent-java-junit6` і `agent-java-cucumber8` не існують. Приховані `reportportal-logback` / `reportportal-log4j` (`logger-java-logback` / `logger-java-log4j` 5.4.0, scope `test`). Конфігурація — `reportportal.properties`: `rp.enable=false`, без ключа й адреси; `RP_ENABLE=true` та `RP_*` вмикають. Сервер — крок 18. Вимкнення телеметрії (Google Analytics після успішного старту запуску) не підтверджено; з `rp.enable=false` запуск не стартує.
- 🔵 ExtentReports 5.1.2 (Java 11, Apache-2.0): `status: deprecated` (G13 ⚠; проєкт «sunset», останній коміт 2025-01-07). Приносить Lombok 1.18.26 зі scope compile, який javac може знайти як процесор анотацій, а Lombok підтримує Java 21 з 1.18.30 і Java 25 з 1.18.40 → закріплення (`managedOnly`) lombok 1.18.48 і gson 2.15.0 (= опція `gson`).
- 🔵 ChainTest 1.0.12 (Java 11, Apache-2.0): `status: deprecated` (G13 ⚠), без релізу й коміту з 2025-03-28, модуля для JUnit 6 немає. Адаптери `chaintest-junit5` (JUnit 5) і `chaintest-testng` (TestNG). Ядро приносить SDK Azure Storage й AWS S3 (≈ 100 артефактів, лише scope `test`); `chaintest.properties` вмикає тільки простий локальний генератор. **`logback-classic` оголошує лише `chaintest-junit5`**; `chaintest-testng` і `chaintest-core` (там лише `slf4j-api`) його не приносять.
- 🔵 JUnit Pioneer 2.3.0 (Java 11, EPL-2.0; лише JUnit 5): 3.0.0-RC1 (JUnit 6) — пре-реліз, не пропонується. `testng-retry` — згенерований `RetryAnalyzer extends RetryAnalyzerCount` (версія TestNG 7.12.0, артефактів немає). `surefire-rerun` — `rerunFailingTestsCount` 2 у кореневому `pluginManagement` (Surefire 3.6.1; документація: JUnit 4, JUnit 5, TestNG).
- 🔵 Збіжність: `dependencyConvergence` пропускає scope `test`; перевірено з Enforcer 3.7.0: Truth, агенти ReportPortal і ChainTest дають 0 помилок у scope `test` і 1, 2, 22 у scope compile. Тому всі адаптери звітів і бібліотеки assertions оголошено зі scope `test`, а закріплень для них не додано (крім Lombok і gson для ExtentReports).
- 🔵 Playwright Java 1.65.2 (перевірено `javap`): `tracing().start(...)`, `tracing().stop(new StopOptions().setPath(p))` зберігає трасу, `stop()` без шляху відкидає; `setRecordVideoDir`; `page.video().saveAs/delete` діють після `context.close()`. «Trace on first retry» — налаштування Playwright Test (Node); у Java трасу вмикають для кожного тесту й зберігають лише для невдалих спроб (R-P9).
- ✅ **Рішення R-P1:** Allure Java лишається на 3.1.1 / 2.35.6; 3.2.0 вийшла за день до плану, тож це не найуживаніша версія (G11), а перехід змінив би кожне комбо. Ціна помилки: одне підвищення каталогу через перевірку G9.
- ✅ **Рішення R-P2:** 13.3 (інтеграції TMS) переходить у план 3d2: специфікація (§7) відносить TMS до Release 2, більшість інтеграцій — CLI чи REST-імпорт, а не артефакти Java, а в 3d уже одинадцять завдань. Ціна помилки: 3d2 зросте приблизно на два завдання.
- ✅ **Рішення R-P3:** `allure3` — перемикач середовища виконання звіту, що вимагає `allure`; адаптери лишаються в `allure`, бо обидва генератори читають однакові `allure-results`. Ціна помилки: винести адаптери в приховану опцію, яку додають обидві.
- ✅ **Рішення R-P4:** версії середовищ виконання 2.46.2 і 3.33.0 живуть у `PLUGIN_VERSIONS` поруч із `allureMaven` (це налаштування плагіна, а не залежність); версія варіанта `allure3` дзеркалить 3.33.0, а тест перевіряє рівність. Ціна помилки: два місця для підвищення.
- ✅ **Рішення R-P5:** Hamcrest без опції; лишається транзитивним із REST Assured (2.2 з 6.3.0, 3.0 з 7.0.0), README це зазначає. Ціна помилки: прихована опція пізніше.
- ✅ **Рішення R-P6:** `BaseTest.softly(...)` використовує `SoftAssertions` AssertJ, якщо AssertJ вибрано; інакше — групування раннера: `assertAll` у JUnit, `SoftAssert` у TestNG (`Expect` у Truth — правило JUnit 4). Ціна помилки: зміниться сигнатура помічника.
- ✅ **Рішення R-P7:** рівні логування по середовищах задає ключ конфігурації `log.level`, який `LogLevels` застосовує під час виконання (типове середовище — `DEBUG`, решта — `INFO`), а не XML, щоб діяв порядок `-D` > env > `.env` > файл. Ціна помилки: підхід через властивості XML пізніше.
- ✅ **Рішення R-P8:** один файл логу на спробу тесту, `target/logs/tests/<name>[-n].log`; кожен прикріплюється до Allure для всіх тестів, пройдених і невдалих; `run.log` лишається. Ціна помилки: прикріплювати лише для невдалих.
- ✅ **Рішення R-P9:** трасу й відео за замовчуванням зберігають `retain-on-failure` через ключі `playwright.trace` і `playwright.video` (`off` | `on` | `retain-on-failure`); «on-first-retry» немає. Ціна помилки: відео за замовчуванням `off`, якщо страждатиме час CI.
- ✅ **Рішення R-P10:** повтори живуть у новому кроці `utilities` (крок 14 специфікації), який розширить 3d2. Ціна помилки: перенести три опції.
- ✅ **Рішення R-P11:** один механізм повторів на проєкт. JUnit Pioneer лише з JUnit 5 (вимкнено з JUnit 6, де є тільки RC, і з TestNG); Pioneer і аналізатор TestNG вмикаються для окремого тесту, повторний запуск Surefire глобальний, кількість 2. Ціна помилки: глобальний трансформер TestNG пізніше.
- ✅ **Рішення R-P12:** згенерований `RetryExampleTest` (лише smoke, лише з прикладами) першу спробу свідомо провалює в межах JVM, а на повторі проходить; з Playwright повтор перевіряє, що трасу, скриншот і код сторінки першої спроби збережено. Ціна помилки: прибрати навмисний перший збій.
- ✅ **Рішення R-P13:** `surefire-rerun` з Cucumber чи Serenity дозволено з попередженням (`warnWith`), бо повторний запуск сценаріїв не перевірено; прикладу повтору для BDD немає. Ціна помилки: вимкнути опцію або перевірити пізніше.
- ✅ **Рішення R-P14:** ReportPortal працює з JUnit 5 і TestNG, а з JUnit 6 — під ⚠; з Cucumber і Serenity вимкнено: агента для Cucumber 8 немає, а агент Cucumber 7 не пропонується. Ціна помилки: прихований варіант `agent-java-cucumber7` для JUnit 5.
- ✅ **Рішення R-P15:** ExtentReports і ChainTest вимкнено з BDD; ChainTest ще й з JUnit 6 (немає модуля) та з Log4j 2. Підтримки Maven `exclusions` не додано. Ціна помилки: загальні `exclusions` у `MavenArtifact`.
- ✅ **Рішення R-P16:** адаптери звітів лишаються зі scope `test`, закріплень збіжності для них немає, доки не впаде harness; додані закріплення копіюють наявні значення (guava 33.8.0-jre, error_prone 2.53.0, gson 2.15.0). Ціна помилки: по одному закріпленню на кожну колізію під час виконання.
- ✅ **Рішення R-P17:** код сторінки, лог тесту й трасу/відео пишуть у файли під `target/` і в Allure, якщо вибрано; хуки BDD також прикріплюють код сторінки до сценарію; ReportPortal отримує логи через свій appender; Extent і ChainTest отримують лише результати. Ціна помилки: більше мостів вкладень.
- ✅ **Рішення R-P18:** вкладення HTTP-запитів і відповідей лишаються лише для REST Assured (наявне); модулі Allure для OkHttp, Java HttpClient та інших у 3d не додаються. Ціна помилки: прихована опція на клієнт.
- ✅ **Рішення R-P19:** `TestLog` спільний через теку шаблонів `logging-common`, яку перелічують обидві опції логування (генератор уже видає кожну теку один раз). Ціна помилки: дубльовані шаблони.
- ✅ **Рішення (під час виконання, завдання 3):** `LoggingSmokeTest`, що задає `-Dlog.level`, відновлює значення у `finally` і не повинен виконуватися паралельно з іншими перевірками логу; позначається ізольованим (`@Isolated` у JUnit, однопотоковий клас у TestNG), якщо проєкт запускає тести паралельно. Ціна помилки: нестабільний smoke рівня логу за паралельного запуску.
- ✅ **Рішення (під час виконання):** повні запуски harness у завданнях 1–3 лишено, як у плані (лічильники `expect` треба вимірювати). Ціна помилки: зайвий час CI.
- ✅ **Рішення (під час виконання):** лічильники `expect` для комбо Java 25 виведено (+N за кожен доданий smoke-тест), а не виміряно; перевіряє CI на PR. Ціна помилки: один збій CI й виправлення `expect`.
- ✅ **Рішення (під час виконання, завдання 6–7):** `attachRecordings` більше не кидає `UncheckedIOException` з хука після тесту (TestNG пропустив би решту класу); він пише попередження, як у Cucumber. Ціна помилки: один зайвий рядок у diff завдання 7.
- ✅ **Рішення (під час виконання, завдання 8):** `allure:report` для Allure 3 локально не запускали — він завантажує й виконує Node.js без згоди користувача; у CI його теж не запускали, потрібен ручний запуск користувачем (див. обмеження). Ціна помилки: регрес генерації Allure 3 знайдуть пізніше.
- ✅ **Рішення (під час виконання, завдання 12):** `chaintest` лишає `conflictsWith log4j2` для обох раннерів (одне правило на опцію), але причину виправлено: `logback-classic` приносить лише `chaintest-junit5`, `chaintest-testng` і `chaintest-core` — ні; з TestNG правило суворіше, ніж потрібно. Ціна помилки: користувачі TestNG + Log4j 2 не можуть обрати ChainTest (опція й так deprecated).
- ✅ **Рішення (під час виконання, завдання 12):** виправлення типізації `generate-logging.test.ts` (один рядок, лише тест) лишено в docs-коміті 8e3bbda; squash-merge усе одно сплющує історію. Ціна помилки: трохи змішаний коміт.
- ✅ **Відхилення від плану (завдання 3):** замість `MDCBasedDiscriminator` Logback використано власний `TestLogFileDiscriminator`, бо `MDCBasedDiscriminator` відхиляє значення зі шляхом. Ціна помилки: власний клас для підтримки.
- 🔵 Нові комбо в harness: `assertions-truth-junit6-single`, `assertions-truth-assertj-testng-multi`, `logging-log4j2-junit6-single`, `logging-log4j2-testng-multi`, `logging-log4j2-cucumber-junit5-single`, `logging-log4j2-excel-junit6-single`, `playwright-testng-single`, `retry-pioneer-playwright-junit5-single`, `retry-testng-playwright-single`, `retry-surefire-playwright-junit6-multi`, `retry-surefire-testng-single`, `retry-surefire-cucumber-junit6-single`, `allure3-junit6-single`, `reportportal-junit6-single`, `reportportal-testng-single`, `reportportal-log4j2-junit5-multi`, `extent-junit5-java17-single`, `extent-junit6-single`, `extent-testng-multi`, `chaintest-junit5-single`, `chaintest-testng-multi`; у всіх комбо оновлено блок `expect` (нові згенеровані smoke-тести).
- ✅ Старі збережені вибори без ключа `utilities` і зі `reports: [allure]` завантажуються й генерують ті самі файли, що й раніше, окрім нових допоміжних класів і smoke-тестів, `log.level` у файлах конфігурації, закріпленого середовища Allure 2 (`reportVersion`) і позначки версії каталогу.

**Повторна перевірка (2026-12-06, план 3d2: утиліти)**

Джерела: Maven Central (`maven-metadata.xml`, POM, байткод jar, дерева залежностей Maven 3.9.11 з `dependencyConvergence`), GitHub (стан репозиторіїв, README, журнали змін) і документація проєктів; повний перелік — у `docs/research/2026-12-06-plan-3d2-utilities-versions.md`. Крок «Утиліти» (12) отримав нові опції у групах A–H (одна з них прихована, `mockito-junit`). `catalogVersion` — `2026.12.7`.
- 🔵 Версії: Lombok 1.18.48 (JDK 21 — від 1.18.30, JDK 25 — від 1.18.40), MapStruct 1.6.3, Manifold 2026.1.16, Commons Lang3 3.22.0, Commons IO 2.22.0, Commons Text 1.15.0, Guava 33.8.0-jre, Awaitility 4.4.0, Reflections 0.10.2, ClassGraph 5.0.2 / 6.0.2, PDFBox 3.0.8, jsoup 1.24.1, AWS SDK BOM 2.59.16, Azure SDK BOM 1.3.10, Google Cloud libraries-bom 26.94.0, MinIO 9.0.4, Bouncy Castle 1.87, Nimbus JOSE + JWT 10.11, Angus Mail 2.0.5 (+ jakarta.mail-api 2.1.5), GreenMail 2.1.16, Hibernate Validator 9.2.0.Final (+ Expressly 6.0.0), Mockito 5.25.0, JSch (mwiede) 2.28.9. Значення `<latest>` / `<release>` з метаданих не беруться наосліп: MapStruct 1.7.0.Beta2, Angus Mail 2.1.0-M1, Jakarta Mail API 2.2.0-M1 і Azure Storage Blob 12.38.0-beta.1 — пре-релізи й не пропонуються.
- ⚠ **Java 25 і анотаційні процесори.** З JDK 23 javac більше не запускає процесори анотацій із classpath (JDK-8321314), тож Lombok, MapStruct і Manifold потрапляють у `maven-compiler-plugin` `annotationProcessorPaths` (прапорець артефакту `annotationProcessor: true`). Порядок: Lombok, `lombok-mapstruct-binding` 0.2.0 (лише разом із MapStruct), процесор MapStruct, Manifold. Lombok додається ще й як compile-залежність (його анотації використовуються в коді).
- ⚠ **MapStruct 1.6.3 і Java 25** у документації проєкту не згадано → `warnWith [java-25]`; 1.7.0 лише в бета-версіях, не пропонується.
- ⚠ **Mockito і GreenMail з JUnit 6** проєктами не задокументовано (GreenMail: issue #934; модуля `greenmail-junit6` немає); обидві опції показуються з ⚠ (`warnWith [junit6]`). Запуск Mockito 5.25.0 із JUnit 6.1.3 пройшов, harness-комбо з JUnit 6 теж.
- 🔵 Mockito 5.25.0 потребує Java 11; на Java 21+ потрібен `-javaagent` (інакше попередження про динамічне підключення). Прихована опція `mockito-junit` (`mockito-junit-jupiter`, лише JUnit 5 і JUnit 6) додається автоматично.
- 🔵 ClassGraph: 6.x зібрано під байткод 25, 5.x — під 17, тому одна опція має два варіанти, що вибираються за Java (як розподіл JUnit 5 / 6 в `allure`). 6.0.3 і 5.0.3 (2026-12-04) не взято.
- 🔵 Reflections 0.10.2: останній реліз 2021-10-25 (понад 5 років тому), останній коміт 2023-06-15; `status: deprecated` (G13), ліцензія WTFPL і Apache-2.0. Tooltip у кроці 14 виправлено з «> 4 роки» на «понад 5 років».
- 🔵 Хмарні SDK: AWS (`bom` + `s3`), Azure (`azure-sdk-bom` + `azure-storage-blob`, розв'язується в 12.37.2), Google Cloud (`libraries-bom` + `google-cloud-storage`), MinIO 9.0.4. Разом три SDK дають 181 артефакт і 21 помилку збіжності, плюс netty 4.1 і 4.2 одночасно.
- 🔵 Закріплення збіжності (`managedOnly`) у плані 3d2 копіюють наявні значення: guava 33.8.0-jre, error_prone_annotations 2.53.0, commons-lang3 3.22.0, commons-io 2.22.0, commons-codec 1.23.0, slf4j-api 2.0.20, lombok 1.18.48. Нові: Bouncy Castle 1.87 (`bcprov`, `bcpkix`, `bcutil`) у `minio`; `jackson-bom` 2.21.9 в Azure, Google Cloud і MinIO; `netty-bom` 4.2.19.Final в Azure; `opentelemetry-bom` 1.68.0 у Google Cloud; httpclient5 / httpcore5 / httpcore5-h2 в AWS; `jspecify` 1.0.1 в Azure; kotlin-stdlib 2.3.21 і annotations 26.1.0 у MinIO; Commons Logging 1.4.0 у `pdfbox`.
- ✅ **Рішення R-P1:** запис 3d2 у дорожній карті розділено: 3d2 — лише утиліти кроку 14; 13.3 TMS, крок 16 (патерни) і опція `AGENTS.md` переходять у план **3d3** (замінює R-P2 плану 3d). Ціна помилки: третій план замість більшого.
- ✅ **Рішення R-P2:** релізи віком один-два дні не беруться (як R-P1 плану 3d, G11): AWS BOM 2.59.16 (не 2.60.0), libraries-bom 26.94.0 (не 26.95.0), ClassGraph 6.0.2 / 5.0.2 (не .3). Ціна помилки: підвищення каталогу при наступній перевірці G9.
- ✅ **Рішення R-P3:** один хмарний SDK на проєкт: `aws-sdk`, `azure-sdk`, `google-cloud` попарно `conflictsWith`. `minio` поєднується з будь-яким. Ціна помилки: пізніше — завдання «мультихмара» із закріпленнями netty й jackson.
- ✅ **Рішення R-P4:** майстер отримав заголовки груп (`groups` кроку, `group` опції) замість 25 пласких карток. Ціна помилки: одне необов'язкове поле схеми, яким ніхто не користується.
- ✅ **Рішення R-P5:** Lombok — compile-залежність (закріплення `extentreports` має scope compile, scope мають збігатися) плюс шлях процесора. Ціна помилки: jar Lombok у runtime classpath (нешкідливо).
- ✅ **Рішення R-P6:** три зниження закріплень вирішуються підвищенням наявного закріплення до найвищого запитаного значення, якщо комбо лишаються зеленими: `commons-logging` 1.3.5 → 1.4.0 (`spring-di`, `spring-jdbc`); `jakarta.activation-api` 2.1.1 → 2.1.4 (`hibernate`, лише варіант `previous`); пара `google-cloud` + `webdrivermanager` спершу планувалась як `conflictsWith` (скасовано — див. рішення під час виконання, завдання 6). Ціна помилки: ще одна вимкнена пара.
- ✅ **Рішення R-P7:** агент Mockito — `-javaagent` у Surefire `argLine` поруч з агентом AspectJ, на кожній Java (до 21 нешкідливо). Механізм змінено — див. рішення під час виконання, завдання 4. Ціна помилки: попередження про динамічне підключення на JDK 21+.
- ✅ **Рішення R-P8:** GreenMail лише з основним артефактом; приклад запускає й зупиняє `GreenMail` у setup і teardown (працює з будь-яким раннером). `angus-mail` і `greenmail` — `conflictsWith` (GreenMail уже приносить `org.eclipse.angus:jakarta.mail`, дублі класів). Ціна помилки: пізніше — опція розширення лише для JUnit 5.
- ✅ **Рішення R-P9:** ClassGraph — одна опція з двома варіантами за Java (5.0.2 для Java 17/21, 6.0.2 для Java 25). Ціна помилки: 5.x на Java 25 теж міг би працювати, але не задокументовано.
- ✅ **Рішення R-P10:** Reflections пропонується як deprecated (⚠, G13): без підтримки, але вживана. Tooltip виправлено на «понад 5 років». Ціна помилки: приховати опцію.
- ✅ **Рішення R-P11:** фрагменти README не компілюються harness, крім опцій із прикладом-тестом (Lombok, MapStruct, Manifold, Mockito); рецензент звіряє кожен фрагмент з офіційною документацією. Ціна помилки: помилка у фрагменті (на рівні документації).
- ✅ **Рішення (під час виконання, перевірка завдань):** `real-catalog.test.ts` (`SLICE_IDS` і кількість опцій) оновлює кожне завдання, що додає опції, а не лише завдання 8, інакше `npm test` червоний із завдання 2. Ціна помилки: немає (завдання 8 лише перевіряє).
- ✅ **Рішення (під час виконання, перевірка завдань):** Bouncy Castle-закріплення MinIO (`bcprov`, `bcpkix`, `bcutil` 1.87) додано в завданні 6 разом з `minio`; завдання 7 лише перевіряє їх з реальною опцією `bouncy-castle`. Ціна помилки: одне закріплення в іншому завданні.
- ✅ **Рішення (під час виконання, завдання 4):** агент Mockito дотримується наявного патерну AspectJ у `pom.ts` (`-javaagent:"${settings.localRepository}/org/mockito/mockito-core/<v>/mockito-core-<v>.jar"`) замість цілі `properties` плагіна `maven-dependency-plugin` з R-P7: один механізм, без нової версії плагіна. Ціна помилки: шлях ламається з нестандартною структурою репозиторію (те саме обмеження вже має AspectJ).
- ✅ **Рішення (під час виконання, завдання 4):** harness-комбо для варіанта `previous` Hibernate 6.6 неможливе: CLI і harness ніколи не вибирають `previous` (бажана версія не передається в resolve — відомий відкритий пункт); закріплення активації перевіряє модульний тест генератора, що обирає цей варіант напряму. Ціна помилки: пара activation 2.1.4 + Hibernate 6.6 не перевірена під час виконання, доки не з'являться бажані версії.
- ✅ **Рішення (під час виконання, завдання 6):** перевизначає частину R-P6 про `google-cloud` ↔ `webdrivermanager`: конфлікт скасовано, бо комбо `google-cloud` + Selenium + `webdrivermanager` пройшло harness (імпорт `jackson-bom` 2.21.9 вирівнює annotations на 2.21). Конфлікт лишився б лише з виміряною помилкою Enforcer як причиною. Ціна помилки: ще одна дозволена пара, що не збереться.
- ✅ **Рішення (під час виконання, завдання 9):** `StrictHostKeyChecking` у JSch за замовчуванням — `ask` (перевірено за вихідним кодом mwiede/jsch: `config.put("StrictHostKeyChecking", "ask")` у `JSch.java`); без `UserInfo` невідомий хост відхиляється. Текст README виправлено з «`yes` за замовчуванням». Ціна помилки: застаріле формулювання в README.
- ✅ **Рішення (під час виконання, завдання 9):** у `jsch.yaml` замінено «грудень 2026» на нейтральне «на момент перевірки, див. verifiedAt» (не застаріває). Ціна помилки: немає.
- ✅ **Рішення (під час виконання, завдання 9):** завдання 9 — лише документація (README, `docs/*.md`, дорожня карта; плюс виправлення тексту JSch); повний harness і e2e не перезапускали: повний harness пройшов на 5f98c91 (90 PASS, 4 SKIP Java 25), e2e — 33/33. Ціна помилки: немає, доки тест не читає файл документації (`npm test` усе одно виконується).
- 🔵 Нові комбо в harness: `utilities-processors-junit6-single`, `utilities-processors-extent-junit6-single`, `utilities-lombok-testng-java17-multi`, `java25-utilities-processors-single`, `utilities-helpers-junit5-single`, `utilities-helpers-spring-testng-multi`, `utilities-test-tools-junit6-single`, `utilities-mockito-allure-testng-multi`, `utilities-mail-junit5-single`, `utilities-scanning-junit6-single`, `java25-utilities-scanning-single`, `utilities-aws-minio-junit6-single`, `utilities-azure-testng-multi`, `utilities-gcp-junit5-single`, `utilities-gcp-selenium-wdm-junit5-single`, `utilities-security-junit6-multi`, `utilities-all-junit6-single`, `utilities-all-testng-multi`; `defaults-multi` доповнено трьома новими опціями за замовчуванням. Повний harness на 5f98c91: 90 PASS, 4 SKIP (Java 25 локально немає; перевіряє CI).
- ✅ Старі збережені вибори без нових опцій генерують те саме, що й раніше (нові опції за замовчуванням — лише для нових виборів), окрім позначки версії каталогу; це закріплює тест генератора на виборі епохи 3d.

**Повторна перевірка (2026-12-06, план 3d3: TMS, патерни, AGENTS.md)**

Джерела: Maven Central (`maven-metadata.xml`, POM, jar), PyPI, GitHub (релізи й README) і документація сервісів; дослідження — `docs/research/2026-12-06-plan-3d3-tms.md` (з доповненням щодо каталогу 2026.12.7) і `docs/research/2026-12-06-plan-3d3-patterns-agents-md.md`. Нові кроки: «Управління тестами» (`tms`, 13, один вибір, без значення за замовчуванням) і «Патерни та архітектура» (`patterns`, 14, кілька виборів); `ci` — тепер 15. `catalogVersion` — `2026.12.8`.
- 🔵 Версії: Qase `qase-junit5-reporter` / `qase-testng-reporter` 4.1.67 (scope `test`; Apache-2.0); Xray `xray-junit-extensions` 1.1.0 (JUnit 6) і 0.12.0 (JUnit 5) (EPL-2.0); `xray-maven-plugin` 0.11.3 (лише в CI, за координатами); `trcli` 1.16.0 (PyPI, MPL-2.0); `allurectl` 2.24.3 (реліз GitHub); `actions/setup-python@v7`. Page Factory входить до `selenium-support`, що приходить із `selenium-java`.
- 🔵 Закріплення (`managedOnly`) у `qase`: lombok 1.18.48 compile (Qase приносить 1.18.34; значення скопійовано з наявного закріплення) і `org.json:json` 20260814 (Qase приносить 20231013 з CVE-2023-5072).
- ⚠ Qase Cucumber-репортер (лише Cucumber 7) ламає запуски Cucumber 8.1.0 навіть із вимкненим Qase, а для Serenity репортера немає → `qase` `conflictsWith [cucumber, serenity]`. Qase читає налаштування лише зі змінних `QASE_*` (або `-DQASE_*`); вбудований режим `off`, тож `qase.config.json` не генерується.
- ⚠ Слухач Zephyr Scale для Java підтримує лише JUnit 4 → Zephyr Scale отримує XML Surefire через REST API (`/v2/automations/executions/junit`). `xray-testng-extensions` 0.5.0 приносить JUnit 4.10 → Xray лише з JUnit 5/6.
- 🔵 Документація Selenium відносить Page Factory до застарілих сторінок (Selenium 2/3) → опція без значення за замовчуванням, з поясненням у `details`.
- 🔵 Claude Code (code.claude.com/docs/en/memory): новіші версії читають `AGENTS.md` самі, старіші — лише `CLAUDE.md`; імпорт `@AGENTS.md` у `CLAUDE.md` підтримується й не читає файл двічі.
- ✅ **Рішення R-P1:** обсяг 3d3 — крок TMS (п'ять опцій), Page Factory, Object Mother, `AGENTS.md` і розділ README «Architecture and patterns». Screenplay (лише Serenity), Page Component, Builder тестових даних, шар steps для classic, Decorator і перелік патернів за замовчуванням у майстрі — план **3d4**. Ціна помилки: ще один план.
- ✅ **Рішення R-P2:** TMS — окремий крок майстра (`tms`, 13, перед CI), один вибір, без значення за замовчуванням (команди користуються однією TMS; два репортери — два потоки результатів). Ціна помилки: `select: multi` пізніше — одне поле YAML плюс комбо.
- ✅ **Рішення R-P3:** Qase для JUnit 5/6 і TestNG; `conflictsWith [cucumber, serenity]`, альтернатива — Allure TestOps. З JUnit розширення реєструється через `junit.jupiter.extensions.autodetection.enabled=true` (лише з Qase). Ціна помилки: вимкнена картка для користувачів Cucumber.
- ✅ **Рішення R-P4:** Xray лише з JUnit 5/6 (TestNG вимкнено, G8; альтернативи — Zephyr Scale і TestRail); слухач реєструється через `META-INF/services`, звіт — `target/xray-reports/TEST-xray.xml`; імпорт плагіном `xray-maven-plugin` 0.11.3 лише в CI, не в POM. Ціна помилки: користувачі TestNG беруть Zephyr Scale або TestRail.
- ✅ **Рішення R-P5:** Zephyr Scale, TestRail і Allure TestOps не додають залежностей; крок CI виконується після тестів лише з секретом (`if: always() && env.<TOKEN> != ''`), Allure TestOps обгортає команду тестів у `allurectl watch`; без GitHub Actions команди є в README. Ціна помилки: копіювання команди вручну.
- ✅ **Рішення R-P6:** Azure Test Plans (потребує `PublishTestResults@2` в Azure Pipelines, якого ще немає) і Zephyr Essential (інший API) не пропонуються. Ціна помилки: дві опції пізніше.
- ✅ **Рішення R-P7:** Page Factory лише із Selenium (`fixStep: web`) і не із Serenity (`fixStep: approach`); `LoginPage` Selenium переходить на поля `@FindBy` і `PageFactory.initElements`, `BasePage` отримує `visible(WebElement)`. Ціна помилки: одна гілка шаблону.
- ✅ **Рішення R-P8:** `UserMother` (`core.data`) з персонами `standard()`, `admin()`, `withEmail(...)` на основі `TestDataFactory.user()`; smoke-тест `UserMotherTest` — у шаблонах раннерів JUnit і TestNG, тож у BDD-проєктах клас без тесту. Ціна помилки: допоміжний клас без тесту в BDD.
- ✅ **Рішення R-P9:** `agents-md` — за замовчуванням, у кроці патернів, модуль root; `AGENTS.md` (команди, розкладка, пакети, конвенції, заборони; без версій бібліотек, ≤ 8 KiB — закріплено тестом) і `CLAUDE.md` з рядком `@AGENTS.md`. Ціна помилки: перенесення опції в інший крок ламає старі посилання з `patterns=agents-md`.
- ✅ **Рішення R-P10:** релізів віком один-два дні немає; Qase 4.1.67 (6 днів) не утримано. Ціна помилки: підвищення каталогу при наступній перевірці G9.
- ✅ **Рішення R-P11:** harness не запускає згенерований workflow; кроки вивантаження закріплено тестами генератора (кроки й умови є), команди взято з офіційних README; реальне вивантаження НЕ ПЕРЕВІРЕНО (потрібні облікові записи SaaS). Ціна помилки: зламаний крок лише в команди, що додала секрет.
- ✅ **Рішення (під час виконання):** завдання 1–4 об'єднано в один коміт (файл кроку `tms` потребує опцій, а розділи CI й README спільні для п'яти опцій); завдання 5–6 — так само. Ціна помилки: більші коміти.
- 🔵 Нові комбо в harness: `tms-qase-junit6-single`, `tms-qase-testng-multi`, `tms-xray-junit6-single`, `tms-xray-junit5-multi`, `tms-allure-testops-junit5-single`, `patterns-page-factory-junit6-single`, `patterns-object-mother-testng-multi`; `defaults-multi` доповнено `patterns: [agents-md]` (опція за замовчуванням). Повний harness на 6a95d66: 97 PASS, 4 SKIP (Java 25 локально немає; перевіряє CI), 0 FAIL; `npm test` — 1342 тести, e2e — 36/36.
- ✅ Старі збережені вибори без ключів `tms` і `patterns` генерують ті самі файли, що й раніше (`AGENTS.md` — лише для нових виборів), окрім позначки версії каталогу.

**Повторна перевірка (2026-12-06, план 3e: VCS, Jenkins, якість коду)**

Джерела: Maven Central (`maven-metadata.xml`), центр оновлень Jenkins (`stable/latestCore.txt`), документація GitHub, GitLab, Bitbucket, Azure DevOps, Dependabot і Renovate; дослідження — `docs/research/2026-12-06-plan-3e-vcs-ci-quality.md`. Нові кроки: «Система контролю версій» (`vcs`, 15, один вибір, обов'язковий, GitHub за замовчуванням) і «Якість коду» (`quality`, 17, кілька виборів, Spotless за замовчуванням); `ci` — тепер 16 і множинний вибір. `catalogVersion` — `2026.12.9`.
- 🔵 Версії: Spotless `spotless-maven-plugin` 3.12.0 (Apache-2.0); Checkstyle 14.5.0 (Java 21/25) і 12.3.1 (Java 17; 13.0.0 і новіші потребують Java 21), `maven-checkstyle-plugin` 3.6.0 (LGPL-2.1-or-later); PMD 7.30.0 (`pmd-core`, `pmd-java`, `pmd-javascript`, `pmd-jsp` замість вбудованого 7.17.0), `maven-pmd-plugin` 3.28.0 (BSD-style); `spotbugs-maven-plugin` 4.10.5.0 (LGPL-2.1); Jenkins LTS 2.580.3 (MIT) — лише лінія, з якою звірено `Jenkinsfile`. Renovate (AGPL-3.0) — генерується лише файл налаштувань.
- 🔵 Нова позначка артефакту `plugin: true`: плагін збірки або рушій, який він запускає, дає лише властивість версії в кореневому POM; ніколи не `<dependency>` і не `dependencyManagement`. Підсумок майстра позначає такі координати «плагін збірки».
- ✅ **Рішення R-P1:** обсяг 3e — крок `vcs` (чотири хостинги), Jenkins у кроці `ci` з множинним вибором і крок `quality`. Решта CI з 17.2 (GitLab CI, Azure Pipelines, Bitbucket Pipelines, TeamCity, CircleCI), «паралель і матриця» та SonarQube/SonarCloud — план **3e2**. Error Prone і JaCoCo не пропонуються. Ціна помилки: ще один план.
- ✅ **Рішення R-P2:** `vcs` обов'язковий, бо `github-actions` тепер потребує `github`: `applyRequiredDefaults` додає `github` у старі вибори, посилання й комбо, тож GitHub Actions лишається ввімкненим. Ціна помилки: опція «без хостингу» пізніше — один YAML.
- ✅ **Рішення R-P3:** `github-actions` і `dependabot` `requiresAnyOf [github]` (fixStep `vcs`; альтернативи — `jenkins` і `renovate`); `renovate` `conflictsWith [dependabot]`. Ціна помилки: вимкнена картка для дзеркала репозиторію поза GitHub.
- ✅ **Рішення R-P4:** позначка `plugin: true` замість окремої мапи версій плагінів; властивість — `<artifactId>.version` або `<id опції>.version`. Ціна помилки: ще одне булеве поле моделі артефакту.
- ✅ **Рішення R-P5:** Spotless лише з кроками, які не змінюють згенерований код (`removeUnusedImports`, `trimTrailingWhitespace`, `endWithNewline`, `lineEndings UNIX`), без форматера (palantir-java-format переписав би 86 файлів). Ціна помилки: команда додає форматер одним рядком.
- ✅ **Рішення R-P6:** власний набір правил Checkstyle проєкту (імпорти, іменування, дужки, типові помилки, модифікатори, пробіли, рядок до 140; рядки коментарів і URL не обмежуються), `severity error`, з тестовими джерелами; не `sun_checks.xml` (1788 помилок) і не `google_checks.xml` (3913 попереджень без перевірки). Ціна помилки: команда замінює одну назву файлу.
- ✅ **Рішення R-P7:** PMD — категорії `bestpractices`, `errorprone`, `multithreading`, `performance` без 35 правил, кожне з причиною в `config/pmd/ruleset.xml` (виміряно прогоном по всіх комбо). Ціна помилки: один файл правил.
- ✅ **Рішення R-P8:** SpotBugs `threshold Medium`, `effort Default`, з тестами; `config/spotbugs/exclude.xml` виключає 13 шаблонів (9 записів `Match`, кожен із причиною). Find Security Bugs не додано. Ціна помилки: залежність плагіна в одному фрагменті.
- ✅ **Рішення R-P9:** ключ `expect.verify` у harness (`verify -DskipTests -Denv=dev`) і разовий прогін: усі чотири інструменти Maven додано до **кожного** комбо harness (Java 17, 21, 25), `mvnw verify -DskipTests`. Виправлення — у шаблонах або наборах правил, ніколи в одному комбо. Результат — у [catalog-verification.md](catalog-verification.md). Ціна помилки: вибір поза прогоном може не пройти перевірку — команда править власний набір правил.
- ✅ **Рішення R-P10:** окрема задача `quality` у GitHub Actions (PR і ручний запуск, не нічний); `Jenkinsfile` для Linux-агента з параметрами `SUITE`/`ENV`, нічним `cron('H 2 * * *')` із перемиканням на `regression`, етапами Tests і Quality та `post { always { junit, archiveArtifacts, allure, cleanWs() } }`. Вивантаження в TMS — лише в GitHub Actions, для Jenkins команди є в README. `Jenkinsfile` НЕ ПЕРЕВІРЕНО запуском. Ціна помилки: користувач Jenkins править один файл Groovy.
- ✅ **Рішення R-P11:** файли хостингу — GitHub `.github/pull_request_template.md` і `.github/CODEOWNERS`; GitLab `.gitlab/merge_request_templates/Default.md` і `.gitlab/CODEOWNERS` (затвердження власниками коду — Premium); Bitbucket Cloud — лише `.bitbucket/CODEOWNERS`; Azure Repos — лише `.azuredevops/pull_request_template.md`. `CODEOWNERS` — закоментований шаблон. Ціна помилки: один шаблон на хостинг.
- ✅ **Рішення R-P12:** з інструментом якості Maven `AGENTS.md` вимагає `./mvnw verify -DskipTests` перед передачею роботи. Ціна помилки: один рядок.
- ✅ **Рішення (під час виконання):** завдання 1–4 об'єднано в один коміт (файли кроків потребують опцій, розділи README спільні). Прогін R-P9 знайшов у шаблонах невикористаний імпорт (`CommonSteps`), задовгі рядки (`ConfigLoader`, `MssqlContainerTest`, `ChainTestConfigTest`), зайвий порожній рядок у кінці (`ContainerSchema`), файли без кінцевого переведення рядка (`UserMother`, `UserMotherTest`, `QaseLinkedTest`, `XrayLinkedTest`) і константу в нижньому регістрі (`users` → `USERS` у `PlaywrightUserSmokeTest`) — виправлено в шаблонах. Комбо «TestNG/Serenity» розділено на два (Serenity потребує JUnit 6): `quality-java25-testng-multi` і `quality-serenity-azure-java25-single`. Ціна помилки: немає.
- 🔵 Нові комбо в harness (усі з `verify: true`): `quality-all-java17-single` (25), `quality-cucumber-jenkins-gitlab-multi` (65), `quality-java25-testng-multi` (67), `quality-serenity-azure-java25-single` (23); `defaults-multi` доповнено `vcs: [github]`, `quality: [spotless]` і `verify: true`; решта комбо — `vcs: [github]`. Повний harness на 7e934d5 з реальними JDK (17.0.21.1, 21.0.12, 25.0.5.1) і `HARNESS_REQUIRE_ALL=1`: 105 PASS (9 на Java 17, 6 на Java 25), 0 SKIP, 0 FAIL; `npm test` — 1368 тестів, e2e — 39/39. GitHub Actions заблоковано (оплата) — локальний прогін замінює CI.
- ✅ Старі збережені вибори без ключа `vcs` відкриваються з GitHub і зберігають GitHub Actions; тому вони отримують два нові файли — `.github/pull_request_template.md` і `.github/CODEOWNERS` (оновлено знімки тестів генератора). Без ключа `quality` перевірок якості не додається (Spotless за замовчуванням — лише для нових виборів).

**Повторна перевірка (2026-12-06, план 3f: функції майстра)**

Дослідження — `docs/research/2026-12-06-plan-3f-wizard-features.md` (з доповненням щодо каталогу 2026.12.7). Нові дані каталогу: опція `adr` у кроці «Патерни та архітектура» (за замовчуванням), поле кроку `overloadAt` (web 3, api 3, assertions 2, reports 3) і шість стартових наборів у `catalog/java/starters/*.json` (схема `starter.schema.json`). Нових бібліотек і версій немає. `catalogVersion` — `2026.12.10`.
- ✅ **Рішення R-P1:** обсяг 3f — A1 (ADR у згенерованому проєкті), A2 (стартові набори), A3 рівень 1 (порівняння лише за фактами каталогу), A5 (індикатор складності) і C1 (дата перевірки та позначка свіжості). План **3f2**: A3 рівні 2 і 3 (метрики GitHub; джерельні критерії на кожному кроці), C2 (щотижневий бот G9), набір «Mobile + API» (потрібен крок Mobile, план 4+), «приблизний час збирання» (у браузері не виміряти; число без джерела порушило б G11). Ціна помилки: ще один план.
- ✅ **Рішення R-P2:** ADR вмикає опція `adr` у кроці `patterns` (`default: true`), як `agents-md`: користувач може її вимкнути, а вибір, збережений до 3f без ключа `patterns`, ADR не отримує. Ціна помилки: обов'язковий крок пізніше — один рядок і одне комбо.
- ✅ **Рішення R-P3:** один запис MADR 4.0.0 на кожен крок із явним вибором, `docs/adr/NNNN-<id кроку>.md`, номери за порядком кроків, лише англійською. `status: accepted`; `date` — найпізніший `verifiedAt` обраних опцій (детерміновано, ніколи не годинник); `decision-makers` — «AQA Framework Builder <версія генератора>, catalog <версія каталогу>». Розглянуті варіанти — усі видимі опції кроку (у кроці з групами — з груп обраних опцій); частина «Why chosen» з `details` — пункт «Good:», «When not» — пункт «Bad:». Автоматично додані опції перелічено в записі опції, що їх додала. Ціна помилки: записи — звичайний Markdown у репозиторії користувача; кращий текст — зміна шаблону.
- ✅ **Рішення R-P4:** токен шляху `{{adr}}` — генератор рендерить файл один раз на запис (як `{{env}}`), індекс `docs/adr/README.md` — з `adrs`. Ціна помилки: внутрішній механізм генератора.
- ✅ **Рішення R-P5:** `ResolvedProject.catalog` — розв'язаний проєкт несе каталог (генератору потрібні назви кроків і альтернативи). Штамп `framework-builder.json` не змінено. Ціна помилки: поле, яке можна прибрати.
- ✅ **Рішення R-P6:** стартовий набір — `{ id, order, title, summary, harnessCombo, structure, choices }` без `project`; тест вимагає, щоб `structure` і `choices` точно збігалися з названим комбо harness, а набір проходив перевірку без жодної проблеми. Шість наборів: `web-api` (`defaults-multi`), `api-only`, `bdd-cucumber`, `minimal`, `legacy-testng`, `api-db`. Застосування замінює структуру й вибори, скидає перейменування модулів і зберігає дані проєкту; повідомлення пропонує повернути попередній стан. Ціна помилки: набір — один файл JSON.
- ✅ **Рішення R-P7:** порівняння — вбудоване розкриття «Compare options» (`aria-expanded`) на кожному кроці, не модальний `<dialog>`; одна таблиця з рядком на кожну видиму опцію: опис, ліцензія, вартість, статус, версія (умовні варіанти — «з …»), прямі артефакти, сумісність (потребує / несумісний / застереження), дата перевірки, документація. Ціна помилки: переписати компонент; дані не змінюються.
- ✅ **Рішення R-P8:** `complexity(resolved)` рахує обрані й автоматично додані опції, окремі прямі залежності (без `managedOnly` і `plugin`; `bomManaged` рахується — це справжня залежність), плагіни, модулі, застарілі, з обмежувальною ліцензією і платні або freemium опції. Оцінка = опції + залежності; Lean ≤ 20 < Moderate ≤ 45 < Heavy (калібровано на комбо harness: `minimal-junit6-single` — 7, решта — 13–47, `defaults-multi` — 40, `utilities-all-*` — 76–79). Перевантаження — з `Step.overloadAt`; доповнення (опція, що потребує іншої опції того самого кроку, як WebDriverManager) не рахується. Ціна помилки: дві константи й чотири поля кроків.
- ✅ **Рішення R-P9:** `staleness(verifiedAt, today)` — застаріло після **90 днів** (квартал, ритм перевірки G11). Майстер порівнює з датою браузера (`today` — проп `App` для тестів), позначка «Check freshness» лише інформує й ніколи не блокує Build. Згенеровані файли годинника не читають. Ціна помилки: одна константа.
- ✅ **Рішення R-P10:** одне підвищення каталогу до `2026.12.10`.
- ✅ **Рішення (під час виконання):** завдання 1–2 об'єднано в один коміт (без шаблонів ADR тести генератора з опцією `adr` за замовчуванням падали б). Додаткові рендери ADR сповільнили генерацію — додано кеш скомпільованих шаблонів у `render.ts`. Ціна помилки: немає.
- ✅ **Рішення (під час виконання):** необов'язковий крок, якого набір не називає, лишається порожнім (значення за замовчуванням отримують лише обов'язкові кроки з одним вибором), тож п'ять наборів без `patterns` втратили б ADR. Ці набори та їхні комбо отримали `patterns: [adr]` (без `agents-md`, щоб набори лишалися вузькими). Ціна помилки: один рядок у наборі та комбо.
- 🔵 Комбо harness: нових немає; `defaults-multi` має `patterns: [adr, agents-md]`, `api-only-multi`, `bdd-cucumber-junit6-playwright-api-multi`, `db-api-testcontainers-junit5-multi`, `minimal-junit6-single`, `testng-selenium-java17-single` — `patterns: [adr]`. Повний harness на 1bcfb16 (генератор, шаблони й каталог не змінювалися пізніше; `api-only-multi` повторено після fc045b7) з реальними JDK (17.0.21.1, 21.0.12, 25.0.5.1) і `HARNESS_REQUIRE_ALL=1`: 105 PASS (9 на Java 17, 6 на Java 25), 0 SKIP, 0 FAIL; `npm test` — 1397 тестів, e2e — 44/44. GitHub Actions заблоковано (оплата) — локальний прогін замінює CI.
- ✅ Старі збережені вибори без ключа `patterns` генерують ті самі файли, що й раніше (ADR — лише для нових виборів), окрім позначки версії каталогу.

**✅ Нове правило G14 (затверджено):** обмежувальні ліцензії позначаються одразу біля назви — **⚖ AGPL / FSL / пропрієтарна безкоштовна** — з tooltip, що це означає для комерційного продукту. Стосується jPOS (AGPL), Liquibase 5 (FSL), Gatling charts.

**План 4 (2026-12-06): бот свіжості каталогу (C2)**

План — `docs/superpowers/plans/2026-12-06-plan-4-freshness-bot.md`. Бот — це автоматизована частина G9 «поточні версії»: він знаходить новіші релізи на Maven Central і готує PR, а сумісність і «найпоширеніше сьогодні» (G9/G11) й далі перевіряє людина разом із harness. План 3f (R-P1) відносив C2 до 3f2 — тепер C2 належить плану 4.
- ✅ **Рішення R-P1:** обсяг — версії на Maven Central. Стан репозиторіїв (archived/deprecated, друга половина C2) і метрики GitHub (A3 рівень 2) потребують бюджету токена GitHub API та історії — план **4b**. Версії поза Maven Central (Allure 3 на npm, Jenkins LTS, Maven Wrapper, JDK) звіт показує як «Not checked». Ціна помилки: ще один план.
- ✅ **Рішення R-P2:** команда CLI `fb freshness [--apply] [--catalog] [--today] [--min-age-days 3] [--json] [--markdown]` у `packages/cli` (engine і generator лишаються чистими, мережі в юніт-тестах немає — клієнт Maven підставляється). Ціна помилки: перенесення однієї теки.
- ✅ **Рішення R-P3:** версії — з `maven-metadata.xml` на `repo1.maven.org`; дата релізу — заголовок `Last-Modified` POM (`HEAD`, дата UTC). `search.maven.org` не використовується (індекс відстає). Паралельність 8, два повтори на мережеві помилки та 5xx; помилка координати — рядок `error` у звіті, а не збій. Ціна помилки: один файл клієнта.
- ✅ **Рішення R-P4:** одиниця оновлення — група: одна координата в одній версії будь-де в каталозі, разом із відображуваною версією варіанта, яка її дзеркалить. Кандидат має існувати для **кожної** координати групи (`pom.ts` не допускає двох версій одного артефакту). Ціна помилки: зашироку групу бот лише притримає (у звіті); завузьку зупинить `validateCatalog` перед записом.
- ✅ **Рішення R-P5:** кандидат — найвища версія, що (а) вища за поточну; (б) має той самий кваліфікатор (`-jre`, `.Final` …) і не є попереднім релізом (alpha, beta, RC, CR, M, SNAPSHOT, preview, EA …); (в) лишається на лінії групи: той самий major; major.minor для 0.x або коли в координати є ще одна версія каталогу з тим самим major (Log4j 2.25 і 2.26); (г) не обганяє вищу версію каталогу тієї самої координати; (ґ) має щонайменше **3 дні** (G11: релізи віком 0–2 дні притримуються, тоді пробується нижчий кандидат). Ціна помилки: одна функція та її тести.
- ✅ **Рішення R-P6:** реліз на новішій лінії звіт показує як «New version lines» і ніколи не застосовує: новий варіант `newer` чи зміна `current` — рішення G9/G11 із шаблонами, обмеженнями та комбо harness. Ціна помилки: зайвий розділ у звіті.
- ✅ **Рішення R-P7:** група, де всі цілі — закріплення `managedOnly`, лише звітується («Pins to re-check by hand»): значення закріплення береться з дерева залежностей, а не з «найновішого». Закріплення в групі з прямим використанням (Guava, Lombok) рухається разом із бібліотекою. Ціна помилки: закріплення лишаються ручним пунктом G9.
- ✅ **Рішення R-P8:** нове необов'язкове поле каталогу `versionHold` (причина) на артефакті чи варіанті виводить групу з `--apply` і пише причину у звіт. Serenity `cucumber-bom` 8.0.4 його має (лінія Cucumber, на якій зібрано Serenity 5.4.2). Генератор поле ігнорує. Ціна помилки: одна властивість схеми.
- ✅ **Рішення R-P9:** `--apply` міняє лише скаляри версій за діапазонами в джерелі YAML (лапки зберігаються; коментарі, згорнутий текст і порядок ключів — байт у байт), `verifiedAt` змінених опцій стає датою прогону, останнє число `catalogVersion` зростає на 1; змінений каталог проходить `validateCatalog` до запису. Згадки старої версії в `summary`, `details`, коментарях і `sourceUrls` не переписуються, а йдуть у «Review notes». Ціна помилки: рецензент править текст у PR бота.
- ✅ **Рішення R-P10:** нову `verifiedAt` отримують лише опції зі зміненою версією; прогін без оновлень дат не оновлює, бо бот перевіряє релізи, а не сумісність і популярність — позначка C1 і далі означає «людина не дивилася 90 днів». Звіт перелічує опції, які позначає C1. Ціна помилки: один рядок.
- ✅ **Рішення R-P11:** `.github/workflows/catalog-freshness.yml` — щопонеділка 04:00 UTC і вручну; `permissions: {}` згори, задача — `contents: write`, `pull-requests: write`, лише `GITHUB_TOKEN`. Якщо `--apply` щось змінив, запускаються ворота `typecheck`, `npm test` і повний harness (`HARNESS_REQUIRE_ALL=1`, `HARNESS_DOCKER=1`, Linux, JDK 17/21/25), після чого `peter-evans/create-pull-request` (закріплений на коміті v8.1.3) відкриває або оновлює один PR з гілки `bot/catalog-freshness` зі звітом і результатами воріт. Невдалі ворота роблять PR **чернеткою**; нічого не зливається автоматично. Ворота працюють усередині цього workflow, бо PR від `GITHUB_TOKEN` не запускає `ci.yml`. Звіт — артефакт і job summary кожного прогону. Ціна помилки: один файл workflow.
- ✅ **Рішення R-P12:** константи генератора `PLUGIN_VERSIONS` (`pom.ts`) перевіряються й звітуються, але не редагуються (це код). Новий ключ без координати Maven чи пояснення «не на Maven Central» — помилка компіляції. Ціна помилки: одна мапа в боті.
- ✅ **Рішення R-P13:** справжній прогін у цьому плані — лише звіт (dry run); жодне оновлення не застосовано (оновлення потребує повного harness і рецензії G9). Ціна помилки: перший щотижневий прогін застосує ті самі оновлення.
- ✅ **Рішення R-P14 (під час виконання):** перший прогін запропонував Jackson 2.21.9 → 2.23.0, хоча каталог свідомо тримає Jackson 2 на **LTS-лінії 2.21**. Нове необов'язкове поле `versionLine` (числовий префікс, напр. `"2.21"`) на артефакті чи варіанті звужує лінію R-P5 (в); новіші лінії звітуються (R-P6); версія поза власною `versionLine` — рядок `error`. `versionLine: "2.21"` мають `jackson2`, `jackson2-yaml`, усі імпорти `jackson-bom` і закріплення `jackson-annotations`. Генератор поле ігнорує. Ціна помилки: одна властивість схеми; без неї кожен PR бота пропонував би залишити LTS-лінію.
- 🔵 Прогін 2026-12-06 (Maven Central, лише звіт): 156 груп; **3 оновлення** — OkHttp 4.12.0 → 4.12.1, `netty-bom` 4.2.19.Final → 4.2.21.Final (`azure-sdk`), `groovy-bom` 5.1.3 → 5.1.4 (REST Assured `newer`); 4 закріплення до ручної перевірки (`httpcore5`/`httpcore5-h2` 5.4.4 → 5.5, `kotlin-stdlib`/`-jdk8` 2.3.21 → 2.5.0); 6 притримано G11 (`libraries-bom` 26.95.0, GreenMail 2.1.17, ClassGraph 5.0.3 і 6.0.3, Allure 3.2.0, AWS SDK 2.60.0); нові лінії — Jackson 2.23, OkHttp 5.5.1, Groovy 6.0.1; помилок 0; константи генератора актуальні. Згенеровані файли всіх 105 комбо harness байт у байт однакові з каталогом `plan/3f-wizard-features` і цієї гілки, тож harness не запускався; `npm test` — 1446 тестів, e2e — 44/44. `catalogVersion` лишається `2026.12.10`.

**Повторна перевірка (2026-12-07, план 3d4: патерни за замовчуванням, Screenplay, Azure Test Plans)**

План — `docs/superpowers/plans/2026-12-07-plan-3d4-patterns-azure-test-plans.md`. Джерела: Maven Central (`maven-metadata.xml` і POM `serenity-screenplay`, `serenity-screenplay-webdriver`), документація Serenity BDD (Screenplay fundamentals), класи перевірено `javap` у JAR 5.4.2; дослідження TMS — `docs/research/2026-12-06-plan-3d3-tms.md` (розділ Azure DevOps Test Plans). `catalogVersion` — `2026.12.11`.
- 🔵 `serenity-screenplay` і `serenity-screenplay-webdriver` 5.4.2 — той самий реліз, що й `serenity-core` у каталозі (2026-11-02); обидва POM залежать лише від `serenity-core` тієї ж версії. G11: нічого не притримано.
- ✅ **Рішення R-P1:** обсяг 3d4 — патерни за замовчуванням (README, перелік у майстрі, три відсутні як код), Screenplay і рішення щодо Azure Test Plans. Ціна помилки: невелика, бракує лише шаблону.
- ✅ **Рішення R-P2:** Azure Test Plans перенесено в план **3e2** з `requiresAnyOf [azure-pipelines]`: задокументований шлях без скриптів — задача `PublishTestResults@2` в Azure Pipelines; вивантаження з GitHub Actions потребує власного клієнта REST (run → results → complete), поведінку якого без організації Azure DevOps перевірити не можна (НЕ ПЕРЕВІРЕНО), а зв'язок тестів Java з тест-кейсами — ручний крок у порталі. Ціна помилки: користувачі GitHub Actions чекають 3e2.
- ✅ **Рішення R-P3:** патерни за замовчуванням — поведінка генератора, а не опції (без id, збережені вибори й посилання не змінюються); файли кожного проєкту з прикладами змінюються (нові класи, `LoginPage` делегує компоненту). Ціна помилки: опція на патерн пізніше.
- ✅ **Рішення R-P4:** перелік лише для читання: нове необов'язкове поле кроку `defaults` (`id`, `title`, `summary` en/uk) у `patterns.yaml`; `StepView` показує «Завжди включено» (12 пунктів) під картками, без полів вводу й параметрів URL. Рушій поле лише переносить. Ціна помилки: зміна UI.
- ✅ **Рішення R-P5:** Page Component — `pages.components.LoginForm` для кожного web-рушія з коренем `#login-form` (Playwright — `getByRole(FORM, "Login form")`, для цього форма демо-SUT отримала `aria-label`; Selenium — `WebElement`, з Page Factory — `@FindBy` через `DefaultElementLocatorFactory(root)`; Selenide — `SelenideElement`). Публічний API `LoginPage` не змінився. Ціна помилки: клас на рушій.
- ✅ **Рішення R-P6:** Builder — `core.data.UserBuilder` (`aUser().withName(..).withEmail(..).build()`) на основі `TestDataFactory.user()`, генерується завжди; `UserMother` будує персони через нього. Ціна помилки: один клас.
- ✅ **Рішення R-P7:** шар steps (Facade) — `ui.<рушій>.steps.LoginSteps` лише для classic (у BDD цей шар — визначення кроків); classic `LoginSmokeTest` користується ним і `UserBuilder`. Ціна помилки: клас на рушій.
- ✅ **Рішення R-P8:** Decorator/Listener — без нового класу: наявні `ScreenshotOnFailure`, `TestNameMdcExtension` і слухачі TestNG уже обгортають кожен тест; README і перелік у майстрі називають їх. Ціна помилки: клас пізніше.
- ✅ **Рішення R-P9:** Screenplay (`screenplay`, крок патернів, модуль root) — лише із Serenity BDD (`fixStep: approach`) і Selenium (`fixStep: web`); замінює лише кроки `login.feature` (актор, задача `LogIn`, питання `TheStatusMessage`, цілі `LoginTargets`, хук `ScreenplayStage` з `OnlineCast`); page objects лишаються. Ціна помилки: вимкнена картка для решти.
- ✅ **Рішення R-P10:** без притримки; версія без `versionHold` (на відміну від плану) — артефакти без власної версії успадковують версію варіанта, і бот свіжості рухає їх разом із Serenity. Ціна помилки: немає.
- 🔵 Нові комбо: `patterns-screenplay-serenity-junit6-single` (23 smoke) і `patterns-screenplay-serenity-quality-java17-single` (Screenplay + Object Mother + `AGENTS.md` + Spotless/Checkstyle/PMD/SpotBugs, `verify`, 25 smoke). Мультимодульного комбо Serenity немає, тож Screenplay перевірено лише в одномодульних проєктах. Під час прогону Checkstyle знайшов файл `UserMother` без кінцевого рядка — шаблони гілки виправлено. Smoke-лічильники наявних комбо не змінилися. Повний harness на 3dee708 (пізніші коміти — лише документація) з реальними JDK 17, 21, 25 і `HARNESS_REQUIRE_ALL=1`: 107 PASS, 0 SKIP, 0 FAIL; `npm test` — 1463 тести, e2e — 44/44; GitHub Actions (unit, app, harness на Ubuntu і Windows) — зелені.
- ✅ Старі збережені вибори генерують нові класи патернів за замовчуванням (R-P3) і розділ README; id опцій не змінилися.

**Повторна перевірка (2026-12-07, план 3e2: інші CI, Sonar, Azure Test Plans)**

План — `docs/superpowers/plans/2026-12-07-plan-3e2-ci-systems-sonar.md`, дослідження з усіма джерелами — `docs/research/2026-12-07-plan-3e2-ci-systems-sonar.md`. Джерела: Maven Central (`maven-metadata.xml` `sonar-maven-plugin`), документація SonarScanner for Maven, GitLab CI/CD, Azure Pipelines (задачі `PublishTestResults@2`, `AzureTestPlan@0`, `JavaToolInstaller@0`, `Cache@2`), Bitbucket Pipelines, TeamCity Kotlin DSL, CircleCI; образи `cimg/openjdk`. `catalogVersion` — `2026.12.12`.
- 🔵 `sonar-maven-plugin` **5.9.0.7382** (`latest` = `release`, 2026-11-16, 21 день). G11: нічого не притримано. Сканер працює на Java 21+; на Java 17 завантажує JRE із сервера.
- ✅ **Рішення R-P1:** обсяг 3e2 — п'ять CI, Sonar, паралельні задачі, Azure Test Plans. Вивантаження в TestRail, Qase, Xray, Zephyr Scale, Allure TestOps лишаються в GitHub Actions (план 3d3); для інших CI README радить ту саму команду Maven і крок вивантаження. Ціна помилки: крок вивантаження на кожен CI пізніше.
- ✅ **Рішення R-P2:** обмеження за VCS (дані каталогу, `fixStep: vcs`): `gitlab-ci` — `requiresAnyOf [gitlab]`; `azure-pipelines` — `[azure-repos, github, bitbucket]`; `bitbucket-pipelines` — `[bitbucket]`; `circleci` — `[github, bitbucket, gitlab]`; `teamcity` — без обмежень. `azure-test-plans` — `requiresAnyOf [azure-pipelines]` (`fixStep: ci`). Ціна помилки: вимкнена картка для незвичного налаштування.
- ✅ **Рішення R-P3:** паралель — так, матриця — ні. Тести, перевірки коду й Sonar — окремі паралельні задачі в кожному CI. Матрицю браузерів перенесено в новий пункт **3e3** (вибір браузера й матриця): згенерований код лише для Chrome, тож матриця N разів запускала б той самий браузер. Матрицю JDK відхилено: проєкт має одну версію Java. Ціна помилки: матриця після 3e3.
- ✅ **Рішення R-P4:** Sonar — `sonar-maven-plugin` у кореневому POM без executions (звичайна збірка сервер не викликає). Задача CI запускає `./mvnw -B verify sonar:sonar -DskipTests -Denv=<середовище>` лише за наявності токена, ніколи в нічному прогоні, з повним клоном. Без `SONAR_HOST_URL` — SonarQube Cloud (тоді потрібен `SONAR_ORGANIZATION`); `SONAR_PROJECT_KEY` необов'язковий. Jenkins бере токен з облікових даних, названих у `SONAR_CREDENTIALS_ID` (Credentials Binding). Ціна помилки: одна задача на CI.
- ✅ **Рішення R-P5:** Azure Test Plans — `PublishTestResults@2` (JUnit, `**/TEST-*.xml`) завжди, щоб тести можна було пов'язати з тест-кейсами в порталі (задокументований шлях для Java); параметр запуску `testPlan` (`none` за замовчуванням) замінює задачу `tests` задачею `testPlan` з `AzureTestPlan@0` (`JavaMaven`, id плану, набору й конфігурації — параметри). Як `AzureTestPlan@0` викликає Maven — НЕ ПЕРЕВІРЕНО. Ціна помилки: правка необов'язкової задачі; публікація результатів працює.
- ✅ **Рішення R-P6:** перевірка — тести генератора розбирають кожен файл CI (YAML з merge-ключами) і перевіряють тригери, задачі, параметри. Локально (не в CI, без нових залежностей): `ajv` 8 проти офіційних схем GitLab CI, Azure Pipelines (входи задач — окремо, шаблонні вирази сплющено), Bitbucket Pipelines, CircleCI і GitHub Actions — усі VALID; TeamCity `settings.kts` скомпільовано `teamcity-configs-maven-plugin:2026.3-dsl15:generate` проти публічного core DSL і заглушок DSL вбудованих плагінів (`script`, `xmlReport`, `schedule`, `vcs`), які віддає лише сервер TeamCity — 4 типи збірок згенеровано. Жоден конвеєр не запускався на своєму сервісі. Ціна помилки: помилка конвеєра при першому запуску, виправлення в шаблоні.
- ✅ **Рішення R-P7 (під час виконання):** нічний прогін CircleCI — за булевим параметром конвеєра `nightly` (за замовчуванням `false`), який задає тригер розкладу: `pipeline.trigger_source` застарів (підтримку завершено 2026-08-01), а `pipeline.trigger.type` недоступний для GitLab. Ціна помилки: одна умова `when`.
- 🔵 Нові комбо: `ci-gitlab-sonar-cucumber-multi`, `ci-azure-test-plans-serenity-java25-single`, `ci-bitbucket-pipelines-java17-single`, `ci-teamcity-circleci-playwright-multi`. Smoke-тестів: `ci-gitlab-sonar-cucumber-multi` — 65 (без профілю 72, verify), `ci-azure-test-plans-serenity-java25-single` — 23 (26, verify), `ci-bitbucket-pipelines-java17-single` — 24, `ci-teamcity-circleci-playwright-multi` — 67 (70, verify). Повний harness на `c28e9a7` (шаблони після нього не змінювалися) — 111 PASS, 0 SKIP, 0 FAIL (JDK 17/21/25, `HARNESS_REQUIRE_ALL=1`); `npm test` — 1488 тестів; `npm run typecheck` — без помилок; e2e — 44/44.
- ✅ Старі збережені вибори: id опцій не змінилися; файли GitHub Actions і Jenkins змінюються лише з `sonar`.

**Повторна перевірка (2026-12-07, план 3f2: порівняння рівнів 2 і 3, час збирання)**

План — `docs/superpowers/plans/2026-12-07-plan-3f2-comparison-starters-buildtime.md` (таблиця фактів із джерелами). Джерела критеріїв: документація JUnit 6.1.3 і 5.14.5 (огляд, паралельне виконання), README і сайт TestNG, Playwright (actionability, browsers), Selenide (selenide-vs-selenium, javadoc `Configuration`), Selenium (waits, browsers), Allure Report (how it works), README ReportPortal (сайт документації відповів 403), Readme ExtentReports (extentreports.com недоступний), репозиторій ChainTest. Метрики — GitHub REST API (`GET /repos/{owner}/{repo}`, `.../releases/latest`). `catalogVersion` — `2026.12.13`.
- ✅ **Рішення R-P1:** набір «Mobile + API» відкладено: набір — це комбо harness з наявних опцій, а кроку Mobile (крок 5 специфікації: Appium 3 + java-client 10) у каталозі немає. Новий пункт дорожньої карти **3g** — крок Mobile і набір «Mobile + API». Ціна помилки: зараз жодної; 3g додасть один файл набору.
- ✅ **Рішення R-P2:** метрики GitHub (A3 рівень 2) — дані, зібрані під час підготовки каталогу, а не запити з браузера (статичний сайт, без токенів). Поле опції `githubRepo` (`owner/name`); файл `catalog/java/metrics.json` = `{ collectedAt, source, repositories: { <owner/name>: { url, stars, archived, pushedAt, latestRelease: { tag, publishedAt } | null } } }`, ключі відсортовано. Пише лише `fb metrics [--write] [--catalog] [--today]` з `GITHUB_TOKEN`/`GH_TOKEN`: звітує перейменовані й архівовані репозиторії; якщо хоч один запит не вдався або каталог із новими метриками не проходить `validateCatalog`, нічого не пише. Перевірка каталогу вимагає запису для кожного `githubRepo` і не допускає зайвих. Таблиця показує «GitHub (станом на <collectedAt>)». Розклад запуску й перетворення архівованих репозиторіїв на пункти перевірки — план **4b**. Ціна помилки: один файл JSON і одна команда.
- ✅ **Рішення R-P3:** джерельні критерії (A3 рівень 3) — дані кроку (`criteria: [{ id, label, kind: boolean|number|list|text }]`) і опції (`criteria: { <id>: { value, note?, source (https), verifiedAt } }`); у кожного значення власне джерело й дата перевірки. Три кроки, де відмінності — задокументовані факти: раннер (мінімальна Java, паралельне виконання), web (вбудоване автоочікування, браузери), звіти (потрібен сервер, результат). Думки («простіше», «швидше») і бенчмарки не беруться. Опції-доповнення показують «не порівнюється». Критерії інших кроків — окреме покращення. Ціна помилки: нові критерії — лише дані.
- ✅ **Рішення R-P4:** приблизний час збирання — для рівня складності (Lean/Moderate/Heavy, R-P8 плану 3f) мінімум, медіана й максимум секунд першого smoke-прогону (`mvnw -B -q test -Psmoke -Denv=dev`, компіляція й smoke-тести) комбо harness цього рівня, округлено до цілих секунд. `run-harness.mjs` пише `<out>/timings.json`, `harness/build-times.mjs` — `catalog/java/build-time.json` з командою, машиною й поясненням (en, uk). Панель складності показує «Approximate build time: about N s (measured A to B s on K harness combos of this level)» і пояснення: одна машина розробника з прогрітим кешем Maven, без завантаження залежностей, образів Docker і браузерів. Рівень без комбо нічого не показує. Ціна помилки: повторний запуск скрипту.
- ✅ **Рішення R-P5:** одне підвищення каталогу до `2026.12.13`.
- ✅ **Рішення (під час виконання):** перший справжній прогін `fb metrics` знайшов три перейменовані репозиторії — `lviggiano/owner` → `matteobaccan/owner`, `square/okhttp` → `lysine-dev/okhttp`, `square/retrofit` → `lysine-dev/retrofit` (перевірено `gh api`); каталог називає нові. Ціна помилки: немає.
- 🔵 Метрики 2026-12-07: 118 зі 144 опцій мають `githubRepo`, 96 різних репозиторіїв, архівованих немає. Решта 26 — вбудовані функції, плагіни Maven поза GitHub або продукти без публічного репозиторію («not on GitHub»).
- 🔵 Нових комбо немає. Повний harness від `6b13a30` (зміни даних каталогу надходили під час прогону; згенеровані файли від них не залежать — див. нижче) з реальними JDK 17/21/25 і `HARNESS_REQUIRE_ALL=1`: 111 PASS, 0 SKIP, 0 FAIL. Час збирання 2026-12-07 (перший smoke-прогін, секунди, мін./медіана/макс.): Lean — 7 комбо, 6/8/10; Moderate — 100 комбо, 8/18/72; Heavy — 4 комбо, 33/67/106. `npm test` — 1513 тестів; `npm run typecheck` — без помилок; e2e — 44/44.
- ✅ Згенеровані файли не змінюються: хеші виходів усіх 111 комбо після змін каталогу збігаються з базовими (після підвищення версії); дані порівняння й часу збирання читає лише майстер.

**Повторна перевірка (2026-12-07, план 4b: стан репозиторіїв і розклад метрик GitHub)**

План — `docs/superpowers/plans/2026-12-07-plan-4b-repo-status-metrics.md` (таблиця фактів із джерелами). Джерела: документація GitHub (архівування репозиторіїв; REST `GET /repos/{owner}/{repo}`; ліміти REST API), посібник Maven з релокації і модель POM, POM `io.qameta.allure:allure-junit5:2.35.6` на Maven Central. Каталог і шаблони не змінюються; `catalogVersion` лишається `2026.12.13`.
- ✅ **Рішення R-P1:** обсяг 4b — звіт про стан бібліотек (репозиторій GitHub, релокація Maven), розклад оновлення метрик і issue зі знахідками. Поза обсягом: автоматичне видалення опцій чи позначка `deprecated` (рішення G9 разом із шаблонами, альтернативами й комбо harness), стан версій поза Maven Central (Allure 3 з npm, Jenkins, JDK) і хостинги поза GitHub. Ціна помилки: ще один розділ звіту пізніше.
- ✅ **Рішення R-P2:** для кожного різного `githubRepo`: `archived`, `disabled` (поля репозиторію), «не знайдено» (404), «перейменовано» (`full_name` інший — оновити `githubRepo`) і «неактивний» (останній push щонайменше 365 днів тому; лише інформація — зріла бібліотека може бути завершеною). Кожна знахідка називає опції з цим репозиторієм. Ціна помилки: поріг (`--inactive-days`).
- ✅ **Рішення R-P3:** без евристик «deprecated»: ні GitHub, ні Maven не мають поля застарілості; слова в описі чи темах не читаються, бо позначили б бібліотеки, які лише застаріли частину API. Машинні сигнали — архівування й релокація; решта — перевірка G9. Ціна помилки: текстова евристика пізніше. Що жоден інший ендпоінт GitHub не дає такої позначки — НЕ ПЕРЕВІРЕНО.
- ✅ **Рішення R-P4:** релокація Maven: для кожного артефакту з власною або успадкованою версією (не `bomManaged` — версія з BOM, POM якого перевіряється окремо) читається POM версії каталогу; `<relocation>` звітується з ціллю (відсутні частини — з оригіналу) і `<message>`, 404 — «POM не знайдено». Для кожної координати також читається POM найновішого релізу (не pre-release), якщо він новіший за найвищу версію каталогу: релокація там — «релоковано в новішому релізі» (інакше бот свіжості пропонував би версії старої координати). Ціна помилки: два розділи звіту.
- ✅ **Рішення R-P5:** лише звіт: `fb status [--catalog] [--today] [--inactive-days 365] [--json] [--markdown]` ніколи не змінює каталог і завершується з кодом 0; збої запитів — рядки `error`. JSON рахує `actionable`: архівовані, вимкнені, не знайдені, перейменовані, релоковані, релоковані в новішому релізі, POM не знайдено (без неактивних і помилок). Ціна помилки: один прапорець.
- ✅ **Рішення R-P6:** токен: `fb status` і `fb metrics` читають `GITHUB_TOKEN` або `GH_TOKEN` (без токена — 60 запитів на годину). Workflow передає `GITHUB_TOKEN` (1000 на годину на репозиторій): близько 100 запитів на стан і близько 200 на оновлення метрик. Ціна помилки: немає.
- ✅ **Рішення R-P7:** розклад метрик: `fb metrics --write --older-than-days <n>` нічого не запитує й не пише, поки `metrics.json` молодший за `n` днів і має запис для кожного `githubRepo` (неповний файл не проходить перевірку каталогу — тоді оновлюється, рішення під час виконання). Бот бере 28: знімок оновлюється приблизно раз на чотири тижні, а не щотижня через дрейф зірок. Оновлення не підвищує `catalogVersion` (майстер показує `collectedAt`, згенеровані проєкти метрик не читають). Збій оновлення не зупиняє оновлення версій; тіло PR його називає. Ціна помилки: одне число у workflow.
- ✅ **Рішення R-P8:** ворота: typecheck і юніт-тести — для будь-якої зміни; harness і бібліотеки браузера — лише коли змінено щось, крім `metrics.json`. Пропущений harness у тілі PR — «skipped (only metrics.json changed)», не провал. Заголовок PR — «chore(catalog): weekly freshness check». Ціна помилки: одна умова.
- ✅ **Рішення R-P9:** issue стану: workflow тримає одне відкрите issue «Catalog status: libraries to review» (`issues: write`, `gh` з `GITHUB_TOKEN`, пошук за точним заголовком серед відкритих): створює або оновлює звітом Markdown, коли `actionable > 0`, закриває з коментарем, коли 0; якщо перевірка не вдалася — нічого. Знахідки не блокують PR свіжості. `fb status` запускається навіть після збою `fb freshness` (`!cancelled()`, рішення під час виконання). Ціна помилки: один крок workflow.
- ✅ **Рішення R-P10:** справжній прогін — лише сухий (звіт стану, метрики без запису); у `catalog/` нічого не записано.
- 🔵 Справжній прогін 2026-12-07 (особистий токен, живі GitHub і Maven Central): 96 репозиторіїв — 0 архівованих, 0 вимкнених, 0 не знайдених, 0 перейменованих, 4 неактивні (`anshooarora/chaintest` — останній push 2025-03-28, 619 днів; `picocontainer/picocontainer` — 2021-09-03, 1921; `ronmamo/reflections` — 2024-06-17, 903; `uchagani/stagehand` — 2022-06-20, 1631), 0 помилок; 196 версій 154 артефактів — 0 релокацій, 0 релокацій у новішому релізі, 0 «POM не знайдено», 0 помилок; до перевірки — 0; 13,7 с. `fb metrics` (сухий прогін) — 96 репозиторіїв; `--write --older-than-days 28` — знімок від 2026-12-07 збережено без запитів.
- 🔵 Живі контрольні перевірки (таких знахідок у каталозі немає): POM `allure-junit5:2.35.6` → `io.qameta.allure:allure-jupiter:2.35.6` з повідомленням «allure-junit5 has been renamed to allure-jupiter.»; POM відсутньої версії — `undefined`; `junit-team/junit5` відповідає як `junit-team/junit-framework` (перейменовано); відсутній репозиторій — `GithubNotFoundError`; `gh api repos/atom/atom` — `archived: true`.
- 🔵 Workflow: `actionlint` 1.7.12 (без shellcheck) — без зауважень; усі скрипти `run` проходять `bash -n`. `npm test` — 1526 тестів; `npm run typecheck` — без помилок; e2e — 44/44.
- ✅ Згенеровані файли не змінюються: `git diff` для `catalog/`, `templates/`, `packages/engine/`, `packages/generator/` порожній, тож harness не запускався.

**Повторна перевірка (2026-12-08, план 3e3: вибір браузера й матриця в CI)**

План — `docs/superpowers/plans/2026-12-08-plan-3e3-browser-matrix.md`, дослідження з усіма джерелами — `docs/research/2026-12-08-plan-3e3-browser-matrix.md`. Джерела: документація Playwright for Java (браузери, канали), Selenium (драйвери, Selenium Manager), Selenide (`Configuration.browser`), WebDriverManager, Serenity BDD (налаштування драйвера; код serenity-core `ConfigCache`, `W3CCapabilities`, `EnvironmentSpecificConfiguration`, `ChromiumOptionsBuilder`), JUnit Platform (Launcher API, `LauncherSessionListener`), HOCON (злиття ключів), документація матриць GitHub Actions, GitLab CI, Azure Pipelines, Bitbucket Pipelines, CircleCI, TeamCity, Jenkins; образи `actions/runner-images` (Ubuntu 24.04) і `cimg/openjdk:*-browsers`. Нових бібліотек немає. `catalogVersion` — `2026.12.14`.
- ✅ **Рішення R-P1:** обсяг 3e3 — вибір браузерів, ключ `browser.name` у кожному рушії й матриця в усіх семи CI. Поза обсягом: матриця ОС чи версій Java (відхилено в 3e2), Safari/WebDriver на macOS, віддалені гріди (Selenium Grid, BrowserStack, Sauce Labs), мобільні браузери й запуск лише UI-тестів у кожній клітинці (увесь набір виконується в кожній, тож API-тести повторюються). Ціна помилки: окремий план для грідів чи розділення UI.
- ✅ **Рішення R-P2:** окремий крок «Браузери» (`browsers`, порядок 5, кілька варіантів; наступні кроки зсунулися на один), а не опції кроку Web UI, бо опції Web UI — рушії, і логіка «кількох рушіїв» рахує їх. Опції за замовчуванням немає: проєкт лише з API не має недійсного вибору, а старі вибори зберігають значення — нічого не обрано = Chrome. Матриця з'являється лише з двома й більше браузерами (opt-in). Ціна помилки: перенесення чотирьох опцій.
- ✅ **Рішення R-P3:** один ключ `browser.name` (не `browser`: у HOCON `browser = "x"` і наявний `browser.headless` не співіснують); `ConfigLoader` зводить його до змінної середовища `BROWSER_NAME`. Значення `chrome`, `firefox`, `edge`, `webkit`; за замовчуванням — перший обраний (chrome, якщо нічого). Playwright: chrome → вбудований Chromium, edge → Chromium з каналом `msedge`, firefox, webkit; Selenium: `ChromeDriver`/`FirefoxDriver`/`EdgeDriver` (з WebDriverManager для кожного, якщо його обрано); Selenide: `Configuration.browser`; Serenity — R-P9. Невідоме значення — помилка зі списком дозволених. Перемикач є в кожному web-проєкті (і без кроку «Браузери»), тож `-Dbrowser.name=firefox` працює всюди. Ціна помилки: дрібні правки шаблонів.
- ✅ **Рішення R-P4:** WebKit — лише Playwright: `webkit` `conflictsWith [selenium, selenide]` (`fixStep: web`); Serenity означає Selenium. Кожен браузер вимагає web-рушія (`requiresAnyOf [playwright, selenium, selenide]`, `fixStep: web`). Ціна помилки: вимкнена картка.
- ✅ **Рішення R-P5:** рідна матриця кожного CI: GitHub `strategy.matrix` (`fail-fast: false`), GitLab `parallel:matrix`, Azure `strategy.matrix`, CircleCI `matrix.parameters`, Bitbucket — група `parallel` з кроком на браузер (матриці немає), TeamCity — функція збірки `matrix` (`env.BROWSER_NAME`), Jenkins — декларативна `matrix` з віссю `BROWSER_NAME`. Кожна клітинка задає `BROWSER_NAME`; імена артефактів містять браузер (upload-artifact v4+ відхиляє однакові). Перевірки коду й Sonar не множаться; вивантаження в TMS у GitHub Actions — у кожній клітинці (окремий прогін на браузер). Ціна помилки: правка шаблону одного CI.
- ✅ **Рішення R-P6:** `install-deps` Playwright отримує браузери обраного набору (chrome/edge → chromium, firefox, webkit; без вибору — `chromium`, як раніше). З Edge клітинка встановлює Microsoft Edge командою `playwright install msedge`, якщо `microsoft-edge-stable` немає (образи Ubuntu GitHub і Azure його мають, `cimg` — ні). Скрипт встановлення потребує apt і sudo; чи працює він в образах `cimg` — НЕ ПЕРЕВІРЕНО. CI самого репозиторію тепер встановлює системні бібліотеки всіх трьох браузерів Playwright. Ціна помилки: клітинки Edge у Docker-CI падають, доки образ не має Edge.
- ✅ **Рішення R-P7:** Jenkins з матрицею — `agent none` і власний `agent any` для кожного етапу й клітинки, бо клітинки в одному робочому просторі перезаписували б результати одна одної; кожна клітинка публікує JUnit і архівує звіти; плагін Allure — у кожній клітинці (об'єднання НЕ ПЕРЕВІРЕНО). Без матриці Jenkinsfile не змінюється. Ціна помилки: перебудова одного Jenkinsfile.
- ✅ **Рішення R-P8:** перевірка — тести генератора розбирають кожен файл CI й перевіряють матрицю лише з двома й більше браузерами. Локально: `ajv` проти офіційних схем GitHub Actions, GitLab CI, Bitbucket Pipelines, CircleCI — VALID; Azure Pipelines — структура після сплющення й входи задач VALID (як у 3e2); TeamCity `settings.kts` скомпільовано `teamcity-configs-maven-plugin` (XML має `type="matrix"` зі значеннями `env.BROWSER_NAME`); Jenkins — НЕ ПЕРЕВІРЕНО (немає схеми й сервера). Жоден конвеєр не запускався на своєму сервісі. Ціна помилки: помилка першого запуску, правка шаблону.
- ✅ **Рішення R-P9 (під час виконання):** Serenity не може взяти браузер із `serenity.conf`. Причини:
  - Serenity розв'язує файл лише проти системних властивостей, а ланцюжок `driver = chrome` / `driver = ${?BROWSER_NAME}` / `driver = ${?browser.name}` у typesafe-config 1.4.5 кидає `ConfigException$BugOrBroken`. Після цього Serenity бере нерозв'язаний файл і падає з «Unsupported driver type» (відтворено в jshell і harness).
  - Для Chromium-браузера без W3C `browserName` у файлі Serenity будує опції Chrome, тож Edge падав з `ClassCastException`. Системна властивість `browserName` не допомагає: можливості читаються лише з дерева HOCON.

  Рішення: `tests.support.SerenityBrowser` — `LauncherSessionListener` JUnit Platform (реєстрація через `META-INF/services`), що спрацьовує до старту рушіїв.
  - Він задає `webdriver.driver` з `Config.browserName()`, якщо не передано `-Dwebdriver.driver`.
  - Він задає `environment` Serenity тим самим ім'ям, якщо його не передано. Так обирається розділ `environments.<браузер>.webdriver.capabilities` у `serenity.conf` з `browserName` (`MicrosoftEdge` для Edge) і headless-аргументами.

  Ціна помилки: один слухач і один шаблон.
- 🔵 Нові комбо:
  - `browsers-playwright-firefox-webkit-multi`: GitHub Actions, Azure Pipelines, Jenkins, Checkstyle, Sonar; 67 smoke, verify;
  - `browsers-selenium-selenide-firefox-edge-java17-single`: GitLab CI, CircleCI, TeamCity, Spotless; 26 smoke, verify;
  - `browsers-serenity-chrome-edge-single`: Bitbucket Pipelines, PMD, Sonar; 23 smoke, verify.

  Локально smoke пройшли з небазовим браузером:
  - Playwright з `-Dbrowser.name=webkit` і `edge`;
  - Selenium/Selenide з `edge`;
  - Serenity з `edge` (через `-D` і через `BROWSER_NAME`) і `firefox`; звіт Serenity показує `"driver":"edge"` / `"firefox"`.

  Smoke-лічильники наявних комбо не змінилися. Під час локальної перевірки знайдено й виправлено подвоєний блок Sonar у Jenkinsfile з матрицею. Повний harness на `2ec0a16` (пізніші коміти — лише документація) з реальними JDK 17/21/25 і `HARNESS_REQUIRE_ALL=1`: 114 PASS, 0 SKIP, 0 FAIL — трьома частинами (67 + 33 + 14). Посеред прогону `*.github.io` став недоступним з робочої машини, і WebDriverManager не зміг дізнатися версію chromedriver (тайм-аути `googlechromelabs.github.io`) у двох комбінаціях; прогін зупинено, а решту комбінацій із WebDriverManager перезапущено з `WDM_CHROMEDRIVERVERSION`, закріпленим на драйвер із кешу (лише середовище harness, проєкт не змінювався). `npm test` — 1553 тести; `npm run typecheck` — без помилок; e2e — 45/45; CI у PR — зелений.
- ✅ Старі збережені вибори: id опцій не змінилися; файли CI без кроку «Браузери» такі самі. Java-код web-проєктів отримує перемикач `browser.name` (за замовчуванням `chrome`), а `serenity.conf` — розділи `environments`.

**Повторна перевірка (2026-12-08, план 3g: крок Mobile і набір «Mobile + API»)**

План — `docs/superpowers/plans/2026-12-08-plan-3g-mobile-appium.md`, дослідження з усіма джерелами — `docs/research/2026-12-08-plan-3g-mobile-appium.md`. Джерела: Maven Central (`maven-metadata.xml` і POM `io.appium:java-client`), README, changelog і код java-client, документація Appium (UiAutomator2, XCUITest, вимоги Node), BrowserStack App Automate і Sauce Labs (W3C-розширення capabilities). Нова бібліотека — java-client 11.1.0. `catalogVersion` — `2026.12.15`.
- ✅ **Рішення R-P1:** обсяг 3g — Appium Android і iOS, два хмарні набори capabilities, smoke без пристрою, позначений тест на пристрої й набір «Mobile + API». Відкладено: запуск на пристрої чи емуляторі в CI (потрібні KVM або macOS-ранери), Espresso, Flutter, Selenide-Appium, serenity-appium, iOS на macOS CI, AWS Device Farm і Firebase Test Lab, LambdaTest/TestMu AI (факти НЕ ПЕРЕВІРЕНО), кроки Cucumber для мобільних тестів, BrowserStack SDK. Ціна помилки: окремий план на кожен пункт.
- ✅ **Рішення R-P2:** окремий крок «Mobile» (кілька варіантів, порядок 6) між «Браузерами» й API, як у специфікації; наступні кроки зсунулися на один. За замовчуванням нічого не обрано, тож старі вибори дають ті самі файли. Ціна помилки: перенесення чотирьох опцій.
- ✅ **Рішення R-P3:** одна лінія java-client — 11.1.0 (`current`); 10.1.1 не пропонується, бо 11.0.0 змінив API, а шаблони написано під 11. Опції імпортують `selenium-bom` 4.54.0 (одна версія з опціями Selenium, Selenide і Serenity — перевіряє тест каталогу) і закріплюють `error_prone_annotations` 2.53.0 (`managedOnly`) для збіжності залежностей. Властивість pom — `java-client.version`. Ціна помилки: варіант на кожну лінію.
- ✅ **Рішення R-P4:** нові типи модулів `mobile` і `tests-mobile`: у мультимодульному проєкті — `framework/framework-mobile` і тестовий модуль `mobile-tests`; в одномодульному — один модуль. Mobile + Web не додає модуль e2e. Ціна помилки: зміна розміщення.
- ✅ **Рішення R-P5:** smoke без пристрою, тест на пристрої позначено.
  - `MobileSetupSmokeTest` (smoke) перевіряє завантаження конфігурації, capabilities для кожної платформи, хмарні блоки з фальшивими обліковими даними, помилки без `APPIUM_URL` і з невідомою платформою, зв'язування екранів через декоратор полів Appium на фальшивому драйвері (`java.lang.reflect.Proxy`). Сесію не відкриває.
  - `MobileSessionDeviceTest` (тег/група `mobile`) відкриває сесію. Surefire виключає групу `mobile` за замовчуванням, тож ні `-Psmoke`, ні звичайний прогін його не виконують; профіль `-Pmobile` запускає лише його, а без `APPIUM_URL` він пропускається.
  - **Що НЕ запускається:** жодної сесії Appium, емулятора, симулятора чи пристрою ні в CI, ні в harness. Harness перевіряє, що тест на пристрої виключено зі smoke і звичайного прогону та що під `-Pmobile` він звітується як пропущений.
  - Ціна помилки: перший реальний прогін може виявити проблеми capabilities, яких фальшивий драйвер не бачить.
- ✅ **Рішення R-P6:** хмари без бібліотек: з `mobile.cloud=browserstack|sauce-labs` capabilities отримують `bstack:options` чи `sauce:options` з обліковими даними лише зі змінних середовища (`BROWSERSTACK_USERNAME`/`BROWSERSTACK_ACCESS_KEY`, `SAUCE_USERNAME`/`SAUCE_ACCESS_KEY`; без них — зрозуміла помилка). За замовчуванням `mobile.cloud=none`. URL хаба не генерується (URL BrowserStack — НЕ ПЕРЕВІРЕНО), його задає `APPIUM_URL`. Кожна хмара вимагає платформу (`requiresAnyOf`, `fixStep: mobile`); дві хмари конфліктують. Ціна помилки: правка одного шаблону.
- ✅ **Рішення R-P7:** Serenity конфліктує з опціями Appium (`fixStep: approach`); з Cucumber генерується шар Appium, але без мобільних тестів і кроків. Ціна помилки: вимкнена картка чи додаткові шаблони.
- ✅ **Рішення R-P8:** сервер Appium — користувача: проєкт не встановлює Node, Appium чи драйвери; README наводить команди й вимоги Node (Appium 3: `^20.19.0 || ^22.12.0 || >=24.0.0`). java-client 11 із сервером Appium 4 — НЕ ПЕРЕВІРЕНО. Ціна помилки: текст README.
- ✅ **Рішення R-P9:** набір «Mobile + API» (`mobile-api`, порядок 6): Java 21, JUnit 6, classic, без web, Appium Android, REST Assured, AssertJ, SLF4J + Logback, ADR, GitHub, GitHub Actions, мультимодульний; дорівнює комбо harness `mobile-android-api-junit6-multi`. Ціна помилки: дані набору.
- ✅ **Рішення R-P10:** ключ `mobile.platform.name` (не `mobile.platform`: у HOCON він конфліктував би з `mobile.platform.version`, як `browser.name` у 3e3). Додаткові capabilities — у `mobile/<платформа>.properties` у `src/main/resources` бібліотеки (не `src/test/resources`, як планувалося), бо `MobileCapabilities` живе в модулі бібліотеки. Ключі без префікса `appium:` (у `.properties` двокрапка — роздільник). Ціна помилки: перенесення файлів.
- 🔵 Нові комбо: `mobile-android-api-junit6-multi` (набір; 49 smoke), `mobile-ios-sauce-quality-junit5-java17-single` (JDK 17, Sauce Labs, перевірки коду; 31 smoke, verify), `mobile-android-ios-browserstack-db-testng-single` (TestNG, обидві платформи, BrowserStack, БД; 36 smoke, verify). У кожному прогін `-Pmobile` звітує тест на пристрої й виконує 0 тестів. Smoke-лічильники наявних комбо не змінилися. HARNESS_RESULT
- ✅ Старі збережені вибори: id опцій не змінилися; без опцій кроку «Mobile» файли ті самі.


**Повторна перевірка (2026-12-08, план 3h: крок Hardware / QAT і набір «Hardware QAT»)**

План — `docs/superpowers/plans/2026-12-08-plan-3h-qat-hardware.md`, дослідження з усіма джерелами — `docs/research/2026-12-08-plan-3h-qat-hardware.md`. Джерела: Maven Central (`maven-metadata.xml` і POM кожного артефакту), репозиторії й документація j2mod, HiveMQ MQTT Client, Eclipse Milo, jSerialComm, сайт SNMP4J (`https://www.snmp4j.org/`; репозиторію на GitHub немає — `scm` у POM `git@snmp.app:snmp4j.git`). Перед шаблонами кожен клієнт із симулятором перевірено в окремому Maven-проєкті під `dependencyConvergence` на JDK 17, 21 і 25. `catalogVersion` — `2026.12.16`.
- ✅ **Рішення R-P1:** обсяг 3h — Modbus TCP, MQTT 3.1.1, OPC UA, SNMP v2c, SCPI через TCP і послідовний порт, кожен зі згенерованим симулятором, ядро QAT і набір «Hardware QAT». Відкладено: Pi4J (GPIO), CAN, BLE, USB, CoAP, Apache PLC4X, записи ATML/STDF, JVisa і нативна VISA, обгортки Renode/QEMU/OpenOCD, Robot Framework remote, labgrid/LAVA, Modbus RTU і Modbus через послідовний порт, MQTT 5, політики безпеки й сертифікати OPC UA, SNMPv3, кроки Cucumber для заліза, CI-завдання зі справжнім залізом. Python-інструменти (OpenHTF, pytest-embedded) не генеруються; JSON-запис лише запозичує поняття OpenHTF. Ціна помилки: окремий план на кожен пункт.
- ✅ **Рішення R-P2:** окремий крок «Hardware / QAT» (кілька варіантів, порядок 9) між «Database» і «Assertions»: протоколи — цілі інтеграції, як бази даних. Групи: `protocols` (Modbus TCP, MQTT, OPC UA, SNMP) і `instruments` (SCPI, послідовний порт). За замовчуванням нічого не обрано, тож старі вибори зберігають значення. Ціна помилки: перенесення шести опцій.
- ✅ **Рішення R-P3:** нові типи модулів `hardware` і `tests-hardware`: у мультимодульному проєкті — `framework/framework-hardware` (залежить від `framework-core`) і `tests/hardware-tests`; в одномодульному — один модуль. Симулятори лежать у `src/main` бібліотеки (scope compile), тож тести будь-якого модуля можуть їх запускати. Ціна помилки: зміна розміщення.
- ✅ **Рішення R-P4:** одне ядро QAT для всіх протоколів: кожна опція має папки шаблонів `[qat-core, qat-<протокол>]`, генератор рендерить папку один раз. Ядро: `Device`, `TestStation` (`qat.station`/`QAT_STATION`, `qat.operator`/`QAT_OPERATOR`), `Limits` (межі, одиниця, смуга MARGINAL), `Outcome` (PASS, MARGINAL, FAIL), `Measurement`, `TestRecord` (м'які перевірки: записуються всі вимірювання, `assertPassed()` падає один раз з усіма невдалими). Запис — JSON без JSON-бібліотеки у `target/qat-records/<процедура>.json`; з Allure тести прикріплюють його до звіту. Ціна помилки: зміна формату запису, поки в нього немає споживачів.
- ✅ **Рішення R-P5:** smoke із реальним трафіком протоколу, без заліза. Кожен протокол має `<Протокол>SimulatorTest` (тег/група `smoke`), який запускає симулятор на вільному порту loopback, під'єднує згенерований клієнт і вимірює через нього: регістри Modbus, publish/subscribe MQTT, читання й запис OPC UA, SNMP GET, SCPI `*IDN?`/`MEAS:VOLT:DC?`/`SOUR:VOLT`, команда/відповідь через послідовний транспорт у пам'яті. Ключ harness `qatSimulators` перевіряє кількість виконаних класів `*SimulatorTest`. **Що НЕ запускається:** жодного фізичного пристрою, послідовного порту, приладу чи PLC; smoke лише перевіряє, що нативна бібліотека jSerialComm завантажується на раннері, порт не відкривається. Ціна помилки: перший справжній стенд може виявити деталі протоколу, які симулятор приховує.
- ✅ **Рішення R-P6:** одна лінія Netty: `mqtt-hivemq` і `opcua-milo` імпортують `netty-bom` 4.2.19.Final — ту саму версію, що й `azure-sdk`, тож будь-яке їх поєднання дає один імпорт. Вони конфліктують з `aws-sdk` і `google-cloud` (з обох боків, `fixStep: utilities`), бо ті приносять Netty 4.1. Selenium, Selenide, Playwright, Appium і Testcontainers власного Netty не приносять; змішане комбо перевіряє QAT із Selenide, Playwright, REST Assured, Allure й Azure. Ціна помилки: конфлікт для поєднання, яке працює.
- ✅ **Рішення R-P7:** Milo 1.1.8, а не 0.6.16 із дослідження: підтримувана лінія — `milo-sdk-client`/`milo-sdk-server` 1.x з іншим API; `1.2.0-RC4` — передреліз (G11). Симулятор працює з політикою безпеки None і анонімними користувачами, сертифікати не створюються. Ціна помилки: шаблони під одну лінію API.
- ✅ **Рішення R-P8:** згенерований MQTT-брокер: `moquette-broker` 0.17 (2023) приносить reload4j і діапазони версій, `hivemq-community-edition-embedded` — Guice і Logback; обидва відхилено. Симулятор — мінімальний брокер MQTT 3.1.1 на чистій Java (CONNECT, SUBSCRIBE з `+`/`#`, UNSUBSCRIBE, PUBLISH QoS 0/1 з доставкою QoS 0, PINGREQ, DISCONNECT; без retained, сесій і TLS). Ціна помилки: тестовий дублер без потрібної функції; наступний крок — справжній брокер (наприклад Mosquitto у Testcontainers).
- ✅ **Рішення R-P9:** загальні виключення артефактів: j2mod 3.4.0 оголошує `slf4j-reload4j` у scope compile. Нове необов'язкове поле артефакту `exclusions: [{groupId, artifactId}]` (схема, `MavenArtifact`, генератор) пише `<exclusions>` у запис `dependencyManagement`. Це дані, доступні будь-якій опції. Ціна помилки: поле схеми, яке доведеться прибрати.
- ✅ **Рішення R-P10:** SNMP-відповідач без `snmp4j-agent`: симулятор відповідає на GET і GETNEXT для фіксованої таблиці OID через `CommandResponder` SNMP4J по UDP loopback (v2c, community `public`). SNMP4J не має репозиторію на GitHub, тож опція без `githubRepo` і без рядка в `metrics.json`. Ціна помилки: багатший агент пізніше.
- ✅ **Рішення R-P11:** послідовний порт через інтерфейс транспорту: `SerialTransport` має реалізацію на jSerialComm і в пам'яті; smoke використовує транспорт у пам'яті зі скриптованою «прошивкою», а другий smoke-тест лише завантажує нативну бібліотеку й перелічує порти. Ліцензія подвійна: каталог записує `LGPL-3.0-only OR Apache-2.0` (POM: «GNU Lesser GPL, Version 3» і Apache 2.0; «only» чи «or later» — НЕ ПЕРЕВІРЕНО, обрано вужче). Ціна помилки: перший прогін зі справжнім портом може потребувати драйверів чи прав (README описує групу `dialout`).
- ✅ **Рішення R-P12:** SCPI без бібліотеки: `ScpiInstrument` надсилає команди з переведенням рядка через TCP; порт 5025 — поширений порт raw-socket SCPI (текст специфікації LXI — НЕ ПЕРЕВІРЕНО, тож порт лише налаштовуване значення за замовчуванням). JVisa і нативну VISA відкладено. Ціна помилки: опція VISA пізніше.
- ✅ **Рішення R-P13:** з Cucumber чи Serenity BDD генерується бібліотека заліза, але без тестів симуляторів (як для mobile, R-P7 плану 3g). Конфліктів із підходами немає. Ціна помилки: додаткові шаблони.
- ✅ **Рішення R-P14:** набір «Hardware QAT» (`hardware-qat`, порядок 7): Java 21, JUnit 6, classic, усі шість опцій заліза, AssertJ, SLF4J + Logback, Allure, ADR, GitHub, GitHub Actions, мультимодульний; дорівнює комбо harness `qat-all-allure-junit6-multi`. Ціна помилки: дані набору.
- 🔵 Нові комбо: `qat-all-allure-junit6-multi` (набір; 31 smoke, 6 симуляторів), `qat-all-quality-junit5-java17-single` (JDK 17, Allure 2, перевірки коду, verify), `qat-all-quality-testng-java25-single` (TestNG, JDK 25, verify), `qat-mixed-web-azure-junit6-multi` (MQTT, OPC UA, Modbus із Selenide, Playwright, REST Assured, Azure і Allure; 94 smoke, 3 симулятори), `qat-cucumber-junit6-single` (Cucumber; 22 smoke). Перший прогін verify знайшов PMD `EnumComparison` у `QatCoreTest` — виправлено. Smoke-лічильники наявних комбо не змінилися. Повний harness на `ca5a2f9` (пізніші коміти — текст набору українською, e2e і документація) з реальними JDK 17/21/25 і `HARNESS_REQUIRE_ALL=1`: 122 PASS, 0 SKIP, 0 FAIL (локально `WDM_CHROMEDRIVERVERSION` закріплено, бо `*.github.io` недоступний з робочої машини — лише середовище). `npm test` — 1591 тест; `npm run typecheck` — без помилок; e2e — 51/51; CI у PR (unit, app, harness на Ubuntu і Windows) — зелений.
- ✅ Старі збережені вибори: id опцій не змінилися; без опцій кроку «Hardware / QAT» файли ті самі, крім позначки версії каталогу.

**Повторна перевірка (2026-12-09, план 3i: крок «Інші протоколи» і набір «API та протоколи»)**

План — `docs/superpowers/plans/2026-12-09-plan-3i-protocols.md`, дослідження з усіма джерелами — `docs/research/2026-12-09-plan-3i-protocols.md`. Джерела: Maven Central (`maven-metadata.xml` і POM кожного артефакту), репозиторії й документація grpc-java, protobuf, `protobuf-maven-plugin` (ascopes), Apache Avro, Tyrus, Apache Kafka, RabbitMQ Java Client, Testcontainers. Перед шаблонами стек перевірено в окремому Maven-проєкті під `dependencyConvergence` на JDK 17, 21 і 25. `catalogVersion` — `2026.12.17`.
- ✅ **Рішення R-P1:** обсяг 3i — GraphQL (REST Assured ⭐), SOAP (REST Assured + XmlPath ⭐), gRPC (grpc-java ⭐ з генерацією з `.proto`), Protobuf (protobuf-java ⭐ + util), Avro, WebSocket (OkHttp ⭐, Tyrus, Playwright `routeWebSocket`), Kafka (kafka-clients ⭐ + Testcontainers Kafka), RabbitMQ (Java-клієнт + Testcontainers). Відкладено: Spring `HttpGraphQlTester`, Spring-WS і Spring Kafka (потрібен контекст Spring Boot; прецедент — R-P2 плану 3c2), Apache CXF (~40 транзитивних артефактів і JAXB-ланцюжок; варіант REST Assured покриває перевірку запитів і відповідей), WireMock gRPC extension (на Central лише `1.0.0-beta.5`, G11), серіалізатори Confluent і Schema Registry (не на Central, Confluent Community License), docker-compose із брокерами (їх запускає Testcontainers; compose був би другим джерелом правди), кроки Cucumber для протоколів. Ціна помилки: окремий план на кожен пункт.
- ✅ **Рішення R-P2:** ⭐ — перша опція групи, а не значення за замовчуванням: крок необов'язковий, нічого не обрано, тож старі вибори зберігають значення; «Why chosen» рекомендованої опції це пояснює.
- ✅ **Рішення R-P3:** MQTT не дублюється — це опція `mqtt-hivemq` кроку «Hardware / QAT» (план 3h) із брокером у процесі.
- ✅ **Рішення R-P4:** нові типи модулів `protocols` і `tests-protocols`: у мультимодульному проєкті — `framework/framework-protocols` і `tests/protocols-tests`. GraphQL і SOAP живуть у модулях API (розширюють `ApiClient`), тест WebSocket у Playwright — у UI-тестах. Контракти `.proto` і `.avsc` — тестові джерела модуля тестів (`src/test/proto`, `src/test/avro`).
- ✅ **Рішення R-P5:** smoke у процесі для кожної опції, Docker — лише для брокерів. GraphQL і SOAP — власний WireMock на клас тестів; gRPC — сервер `grpc-inprocess` зі згенерованим `Greeter`; Protobuf/Avro — двійкові (і JSON) round trip; WebSocket — згенерований echo-сервер RFC 6455 на 127.0.0.1; Playwright — `routeWebSocket`; Kafka — `MockProducer`/`MockConsumer`; RabbitMQ — конфігурація клієнта і швидка відмова на закритому порту. Справжні брокери — `KafkaContainerTest` і `RabbitMqContainerTest` у групі/тегу `docker` (пропускаються без Docker, вмикаються `-Pdocker`). Ключ harness `protocolTests` перевіряє точну кількість виконаних класів `*ProtocolTest`.
- ✅ **Рішення R-P6:** одна лінія protobuf: gRPC 1.86.0 зібрано під protobuf-java 3.25.9, каталог закріплює 4.36.2 для runtime і `protoc`. gRPC автоматично додає Protobuf. gRPC і Protobuf конфліктують із Google Cloud (його BOM керує власними gRPC/protobuf) — з обох боків.
- ✅ **Рішення R-P7:** RabbitMQ без Netty: amqp-client 5.38.0 оголошує Netty 4.2.21, але використовує його лише після `useNettyIo()`; каталог виключає `netty-transport`, `netty-codec`, `netty-handler`, тож немає конфлікту з Netty 4.1 (AWS/Google) і 4.2.19 (Azure, HiveMQ, Milo).
- ✅ **Рішення R-P8:** модулі Testcontainers без BOM: Kafka і RabbitMQ оголошують `testcontainers-kafka` / `testcontainers-rabbitmq` 2.0.5 напряму (scope test) і не потребують опції Testcontainers кроку DB. З її попереднім варіантом (BOM 1.21.4) ядро керується до 1.21.4 — перевірено лише на рівні POM юніт-тестом; компіляція й запуск НЕ ПЕРЕВІРЕНО.
- ✅ **Рішення R-P9:** довірені пакети Avro: Avro 1.12 не створює згенеровані класи поза довіреними пакетами; згенерований `AvroCodec.trust(package)` додає пакет проєкту до `ClassSecurityValidator`.
- ✅ **Рішення R-P10:** згенерований код і перевірки якості: класи лежать у `<basePackage>.generated.*`; файл виключень SpotBugs став шаблоном і пропускає цей пакет, коли обрано генерацію коду; PMD уже пропускає `generated-*-sources`, Checkstyle перевіряє лише `src/`.
- 🔵 Нові комбо: `protocols-junit6-multi` (набір «API та протоколи»; 53 smoke, 6 протокольних тестів), `protocols-web-testng-java17-single` (JDK 17, TestNG, Playwright WS, Tyrus, Avro, RabbitMQ, GraphQL, SOAP), `protocols-quality-java25-single` (JDK 25, verify), `protocols-cucumber-db-junit6-multi` (Cucumber + DB), `protocols-all-no-examples-junit5-java17-multi` (усі десять опцій без прикладів), `protocols-grpc-web-testng-java25-multi`. Harness знайшов: тесту RabbitMQ у контейнері потрібен Awaitility (`autoInclude`); SpotBugs скаржився на згенеровані класи protobuf/Avro (R-P10). E2E знайшов односторонній конфлікт gRPC → Google Cloud — додано зворотний. Docker-прогін CI (Ubuntu) знайшов, що RabbitMQ 4.x відмовляє у тимчасових неексклюзивних чергах (застаріла функція `transient_nonexcl_queues`) — `RabbitMqClient.declareTemporaryQueue` тепер оголошує ексклюзивну чергу. Повний harness на `e4b8957` (пізніші коміти — лише документація й коментар) з реальними JDK 17/21/25 і `HARNESS_REQUIRE_ALL=1`: 128 PASS, 0 SKIP, 0 FAIL (локально `WDM_CHROMEDRIVERVERSION` закріплено — лише середовище; запуск `docker` пропущено без `HARNESS_DOCKER`). `npm test` — 1615 тестів; `npm run typecheck` — без помилок; e2e — 54/54.
- ✅ Старі збережені вибори: 122 наявні комбо згенеровано заново й порівняно з `main` — жодних змін, крім позначки версії каталогу.

## Відкриті уточнення

- ~~«Tree»~~ — прибрано за рішенням користувача (2026-12-03).
- ~~Прапорець `managedOnly` (закріплення версій лише в `dependencyManagement`)~~ — зроблено в плані 3b2 (2026-12-04).

## Відкладені відомі обмеження (план 3b2)

- Karate: шляхи `classpath:` у Windows працюють некоректно; причину не відтворено окремо від генератора, ймовірно, це помилка в Karate (upstream).
- ~~Абсолютний шлях `/users` у клієнтах відкидає префікс шляху в базовому URL~~ — виправлено (фінальний огляд плану 3b2): клієнт Playwright API тепер викликає відносний шлях `users/<id>` з базовим URL, що закінчується на `/`, як і Retrofit; OkHttp і Java HttpClient додають шлях до рядка базового URL, REST Assured додає шлях до `baseUri`.
- Harness не покриває: Jackson 3.3.0; REST Assured 7 разом з Jackson 3; REST Assured 7 разом із `json-schema-validator`.
- Karate локально не перевірено на Linux і Java 25 (перевірка — у CI).

## Відкладені відомі обмеження (план 3c)

- CLI і застосунок не передають бажані версії (version preferences); приховані дзеркальні опції (`flyway-*`, `testcontainers-*`) не успадковують позначки варіантів батьківської опції. Поки жоден виклик не передає уподобань, це латентно; виправлення — разом із підтримкою version preferences.
- Теги образів контейнерів не перевірено, доки не пройде Linux CI; реальний шлях із контейнерами виконується лише в CI (локально Docker немає).
- Hibernate + SQLite дає лише попередження (R-P6); `hibernate-community-dialects` користувач додає сам.
- Hibernate 6.6 (LGPL) видно лише в `details`: поля ліцензії на варіант немає; закріплення Hibernate виведені з однієї комбінації (hibernate + PostgreSQL + H2 + logback).
- Демо-міграції перевірено лише на H2; на інших драйверах — за переносимою DDL без запуску. Контейнерні тести TestNG із Testcontainers 1.x лише компілюються. JDBC-URL Testcontainers, що закінчується на `;`, не перевірено.
- Для BDD немає прикладу тесту БД і контейнерного тесту (кроків для БД не генерується); у мультимодульному проєкті в `db-tests` потрапляють лише тестові артефакти, які просять самі опції БД (Testcontainers); решта (`json-schema-validator`, `jsonunit`, `pact`, `selenium-jupiter`) розміщені, як і до плану 3c.
- Збіжність slf4j без logback (`logging: []` із Jdbi + Hikari) перевірена за POM (jdbi3-build-parent 3.55.0 і HikariCP 7.1.0 обидва дають slf4j-api 2.0.17), запуском не перевірялась; `UserEntity.id` у Hibernate — `Long` проти `INTEGER` (безпечно без `hbm2ddl validate`).
- В одномодульних проєктах Testcontainers разом із Karate або Pact: збіжність `jackson-annotations` не перевірено (`docker-java-api` 3.7.1 приносить 2.20; в одномодульному проєкті опції API оголошені раніше за опції БД). Комбінація REST Assured + `json-schema-validator` + Testcontainers перевірена.

## Відкладені відомі обмеження (план 3c2)

- Datafaker 3.0.0 разом з EasyRandom: EasyRandom 6.0.1 має Datafaker 2.7.0 як залежність, а закріплення — 2.7.0 (R-P5). Поведінка EasyRandom на Datafaker 3.0.0 не перевірена; досяжним це стане лише з підтримкою уподобань версій.
- CLI і застосунок не передають бажані версії (version preferences), тож приховані опції (`jackson2-yaml`, `jackson3-yaml`, `cucumber-*`) не успадковують позначок варіантів батьківських опцій; варіанти `data-json` на Jackson 3 і Gson можуть розходитися з вибраними версіями. Латентно, виправлення — разом з підтримкою уподобань.
- Комбо Java 25 перевіряються лише в CI (локально JDK 25 немає, harness їх пропускає): Owner 1.0.12 на Java 25 (останній реліз 2020; на Java 21/25 не перевірявся), `java25-junit6-playwright-single` без блоку `expect` (виміряти лічильник тестів локально неможливо), очікуваний лічильник `testng-api` на Java 25 (16) не перевірено.
- Apache POI 6.0.0 просить commons-codec 1.23.0; закріплення піднято до 1.23.0 для всіх опцій. Поведінку POI з codec поза цим закріпленням окремо не перевіряли.
- `@ConfigurationProperties` відкладено (R-P2): прив'язка поза застосунком Boot — окрема майбутня опція.
- Cucumber + Spring: e2e застосунку не додано. Serenity зі `spring-di` або `guice` вимкнено (R-P4). `SerenityPicoObjectFactory.stop()` не захищено: виняток `pico.stop()` пропускає `Serenity.done(false)`. Кроки Serenity з конструктором, що приймає `Pages`, разом з PicoContainer не підтримуються.
- Той самий `-Drun.id` у різних JVM дає однакові ідентифікатори (лічильник стартує заново); thread-local `TeardownRegistry` не видаляється; немає багатопотокового тесту унікальності; виявлення переривання перевіряє лише одну причину вглиб.
- `EasyRandomExampleTest` перевіряє лише, що ім'я не `null`; спільний статичний `Faker` між паралельними тестами не перевірено на потокобезпеку.
- `TestDataLoader`: шляхи помилок без тестів часу виконання; `JsonSyntaxException` Gson не обгорнуто.
- Конфігурація: Owner може додати фантомний ключ середовища; `resolve()` Typesafe читає змінні ОС для `${X}`; порядок env > `.env` > файл перевірено вихідним кодом і вручну, а не тестом часу виконання; числа й булеві значення в `.conf` без лапок; виявлення модуля — регулярний вираз, а не розбір XML.
- DI: ін'єктований `TestDataFactory` має лише статичні методи (слабкі перевірки ін'єкції); тести LIFO дублюють `TeardownRegistryTest`; закріплення guava застосовується і до проєктів лише з Guice; мультимодульне комбо для Spring/Guice одне; рядки в `guice.yaml` довші за межу.
- `userWasDeletedAfterTest` залежить від статичного id і порядку (незрозуміло при окремому запуску); `failingBodyStillCleansUp` перевіряє локальний try/finally, а не справжній хук.
- Збіжність commons-logging 1.3.5 перевірена для Spring JDBC разом із REST Assured; інші поєднання Spring з бібліотеками, що приносять commons-logging, не покриті.

## Відкладені відомі обмеження (план 3d)

- **`RetryExampleTest` і `TruthExampleTest` без Playwright не наслідують `BaseTest`** (варіанти Pioneer, TestNG retry, Surefire і приклад Truth), тому для них немає журналу окремого тесту й запису в Extent/ChainTest/ReportPortal (відкладено).
- **Звіти Extent і ChainTest завантажують стилі й скрипти з CDN** (перевірено за шаблонами в jar ExtentReports 5.1.2 і chaintest-core 1.0.12): «без сервера» не означає «без мережі»; офлайн-режим Spark не вмикали.
- **Java 25 лише в CI.** Локально JDK 25 немає, harness пропускає комбо Java 25; їхні лічильники `expect` виведено, а не виміряно (+N за кожен доданий smoke-тест). Truth, Log4j 2, Lombok-закріплення ExtentReports і Playwright на Java 25 перевіряє лише CI на PR.
- **Allure 3 — генерацію звіту не запускали.** Генерацію звіту (`allure:report` з `reportVersion` 3.33.0) не запускали ні локально, ні в CI (вона завантажує й виконує Node.js); комбо `allure3-junit6-single` перевіряє лише збірку й smoke. Потрібен ручний запуск користувачем. Генерацію Allure 2 (2.46.2) перевірено вручну.
- **ReportPortal і JUnit 6 не задокументовано.** Агента `agent-java-junit6` немає, README і CHANGELOG `agent-java-junit5` про JUnit 6 мовчать; опція з JUnit 6 показується з ⚠ і працює офлайн (`rp.enable=false`). Реальний запуск із сервером не перевірено (сервер — крок 18); у TestNG спостерігається попередження про кілька слухачів ReportPortal, дублікати на рівні елементів — повторно перевірити на кроці 18. Вимкнення телеметрії не підтверджено.
- **BDD і повторний запуск Surefire не перевірено.** Комбо `retry-surefire-cucumber-junit6-single` лише збирається й проходить smoke; повторний запуск невдалих сценаріїв Cucumber/Serenity (`cucumber-junit-platform-engine`) не перевірено, опція показується з ⚠ (R-P13), прикладу повтору для BDD немає. Глобальний повтор TestNG через `IAnnotationTransformer` під рушієм TestNG для JUnit Platform не перевірено.
- **Дерево залежностей ChainTest.** `chaintest-core` приносить ~100 артефактів (Azure Storage, AWS S3, netty, reactor, msal4j); вони лише в scope `test`, але подовжують перше завантаження. Правило `conflictsWith log4j2` діє для обох раннерів (одне правило на опцію), хоча `logback-classic` оголошує лише `chaintest-junit5`; `chaintest-testng` і `chaintest-core` його не приносять (причину в каталозі виправлено, правило лишено за рішенням). `chaintest-junit5` на JUnit 5.14.5 (`junit-platform-launcher` 1.10.5 → 1.14.5 за `junit-bom`) перевіряє лише harness.
- **JUnit 4 jar у Truth.** Truth приносить `junit:junit` 4.13.2 (і `hamcrest-core` 1.3) на тестовий classpath; без рушія vintage тести JUnit 4 не виявляються, вибір провайдера Surefire з цим jar перевіряє лише harness; можливе накладання `hamcrest-core` 1.3 з `hamcrest` 2.2 / 3.0 від REST Assured. Truth на guava 33.8.0-jre (закріплення) — лише за harness. `Expect` — правило JUnit 4, тож м'яких перевірок Truth для JUnit 5/6 і TestNG немає (R-P6).
- **Log4j `previous` і POI.** З імпортом `log4j-bom` варіант `previous` (2.25.6) знижує `log4j-api` 2.26.1 від Apache POI 6.0.0 до 2.25.6; документація Log4j гарантує сумісність старішого API з новішою реалізацією, а не навпаки. Через комбо цього не відтворити; поведінка під час виконання не перевірена.
- **HTTP-вкладення лише для REST Assured.** Запити й відповіді додає лише `AllureRestAssured`; OkHttp, Java HttpClient, Retrofit, Karate та Playwright `APIRequestContext` вкладень не мають (R-P18).
- CLI і застосунок досі не передають бажані версії (version preferences): приховані опції `reportportal-logback` / `reportportal-log4j` не успадковують позначок варіантів `reportportal`.
- `LoggingSmokeTest`, що змінює `log.level`, потребує ізоляції в паралельних запусках (позначено); `TestLogFileDiscriminator` — власний клас замість `MDCBasedDiscriminator` Logback.
- TMS-інтеграції (13.3), крок 16 (патерни) і опція `AGENTS.md` — у плані 3d3 (R-P1 плану 3d2); решту утиліт кроку 14 виконав план 3d2.

## Відкладені відомі обмеження (план 3d2)

- **MapStruct 1.6.3 на Java 25 не задокументовано** — опція показується з ⚠; 1.7.0 лише в бета-версіях.
- **Mockito і GreenMail з JUnit 6 не задокументовано** проєктами (⚠); Mockito з JUnit 6.1.3 пройшов harness, GreenMail — через ядро без розширень JUnit.
- **Один хмарний SDK на проєкт** (R-P3): `aws-sdk`, `azure-sdk`, `google-cloud` попарно несумісні (181 артефакт, 21 помилка збіжності, netty 4.1 і 4.2). `minio` поєднується з будь-яким.
- **Google Cloud закріплює Jackson 2.21**, імпортуючи `jackson-bom` першим: це може знизити Jackson для інших опцій того самого проєкту (комбо `google-cloud` + Selenium + `webdrivermanager` пройшло harness).
- **Фрагменти README компілюються лише для чотирьох опцій із прикладом-тестом** (Lombok, MapStruct, Manifold, Mockito); решта (R-P11) звіряються з документацією вручну.
- **Утримані релізи** (R-P2): AWS BOM 2.60.0, libraries-bom 26.95.0, ClassGraph 6.0.3 / 5.0.3 — наступна перевірка G9.
- **Java 25 лише в CI.** Локально JDK 25 немає, harness пропускає комбо Java 25 (4 SKIP); `java25-utilities-*` і ClassGraph 6 перевіряє лише CI на PR.
- **MinIO несе закріплення Bouncy Castle** (`bcprov`, `bcpkix`, `bcutil` 1.87) завжди, а не лише з опцією `bouncy-castle`.
- **Hibernate 6.6 (`previous`) не покрито harness:** CLI ніколи не вибирає варіант `previous` (бажана версія не передається в resolve); закріплення activation 2.1.4 перевіряє лише модульний тест.
- **`has.utilities` — жорстко закодований список id** у `packages/generator/src/generate.ts` (нову утиліту з фрагментом README треба додати туди вручну).
- **Агент Mockito** пише шлях до jar за `${settings.localRepository}` (як AspectJ): з нестандартною структурою репозиторію шлях ламається.
- **Jar Mockito, на відміну від AspectJ, не є залежністю плагіна Surefire**: модуль, який має тести, але не оголошує `mockito-core`, запустив би JVM без jar агента на чистому локальному репозиторії; згенеровані розкладки це не зачіпає, бо тести лежать лише в модулях `*-tests`, які оголошують `mockito-core`.
- Дрібні відкладені зауваження: Mockito без інших опцій окремо не запускали; у фрагменті Mockito сирий `mock(List.class)`; GreenMail із slf4j 1.7.36 без закріплення і з Log4j 2 не перевірено; тест README хмар без перевірки відсутності літералів хостів; слабкі перевірки summary для `surefire-rerun` і `aws-sdk`; немає перевірки дубльованих id груп; набір TestNG без e2e.

## Відкладені відомі обмеження (план 3d3)

- **Вивантаження в TMS НЕ ПЕРЕВІРЕНО наживо** (R-P11): кроки GitHub Actions для Xray, Zephyr Scale, TestRail і Allure TestOps, як і режим `testops` Qase, перевірено лише тестами генератора, без облікових записів SaaS. Зіставлення результатів за назвою методу (TestRail `C123_`, Zephyr Scale `PROJ_T12_`) теж не перевірено.
- **Версії інструментів CI захардкоджено в шаблоні workflow:** `xray-maven-plugin` 0.11.3, `trcli` 1.16.0, `allurectl` 2.24.3, `actions/setup-python@v7` — їх не показує підсумок майстра й не оновлює перевірка Maven Central; оновлювати разом з G9.
- **Qase пише в журнал «Starting test run»** навіть у вимкненому режимі (нічого не надсилає).
- **Приклади зв'язаних тестів дублюються** (`QaseLinkedTest`, `XrayLinkedTest`, `UserMotherTest`) у кожному тестовому модулі мультимодульного проєкту, як і інші приклади раннерів.
- **Azure Test Plans і Zephyr Essential не пропонуються** (R-P6); Azure Test Plans — разом з опцією Azure Pipelines. Zephyr Scale Data Center не налаштовано (інший API).
- **Page Factory застарілий** за документацією Selenium (⚠ у `details`); із Serenity не пропонується.
- **`UserMother` без тесту в BDD-проєктах** (Cucumber, Serenity), R-P8.
- **`AGENTS.md`** — лише підказки для агентів; дотримання не перевіряється, справжня перевірка — CI. Розмір ≤ 8 KiB і відсутність версій закріплено тестом генератора.
- Решта кроку 16 (Screenplay, Page Component, Builder, шар steps, Decorator, перелік патернів у майстрі) — план 3d4 (виконано).

## Відкладені відомі обмеження (план 3e)

- **`Jenkinsfile` НЕ ПЕРЕВІРЕНО запуском** (R-P10): локального сервера Jenkins немає; файл перевірено лише тестами генератора (етапи, параметри, cron, умови Allure і Quality). Потрібні плагіни (Pipeline, Git, JUnit, Timestamper, Workspace Cleanup, Allure Jenkins Plugin) і інструмент `JDK 21` у Jenkins налаштовує команда.
- **GitHub Actions цього репозиторію заблоковано (оплата)**: CI на PR не запускається; його замінює локальний прогін (повний harness з JDK 17, 21 і 25, `HARNESS_REQUIRE_ALL=1`, `npm test`, e2e). Згенерована задача `quality` у workflow теж не запускалась на GitHub.
- **Частина виключених правил PMD і SpotBugs — справжні запахи коду**, які зараз дає згенерований код: PMD `CloseResource`, `UseTryWithResources`, `LiteralsFirstInComparisons`, `EmptyCatchBlock`, `ReturnEmptyCollectionRatherThanNull`, `CheckResultSet`, `NullAssignment`; SpotBugs `NP_NULL_ON_SOME_PATH_FROM_RETURN_VALUE`, `OS_OPEN_STREAM`, `RV_RETURN_VALUE_IGNORED_BAD_PRACTICE`. Кандидати на виправлення шаблонів і повернення правил.
- **Прогін R-P9 покриває лише комбо harness**: вибір поза ними може не пройти Checkstyle, PMD або SpotBugs; набори правил належать проєкту, команда їх налаштовує.
- **Затвердження власниками коду в GitLab — функція Premium**; файл `.gitlab/CODEOWNERS` генерується все одно. Шаблони опису PR у Bitbucket Cloud і обов'язкові рецензенти в Azure Repos — налаштування репозиторію, а не файли: генерується лише `CODEOWNERS` або шаблон PR відповідно.
- **Spotless без форматера** (R-P5): перевіряє лише імпорти, пробіли, кінцевий рядок і LF; README показує, як додати форматер.
- **Вивантаження в TMS лише в GitHub Actions**; для Jenkins — команди в README.
- **Старі вибори отримують `.github/pull_request_template.md` і `.github/CODEOWNERS`** (обов'язковий крок `vcs`, R-P2).
- Решта 17.2 (GitLab CI, Azure Pipelines, Bitbucket Pipelines, TeamCity, CircleCI, паралель і матриця) і SonarQube/SonarCloud — план 3e2 (виконано; матриця — план 3e3, виконано).

## Відкладені відомі обмеження (план 3f)

- **ADR цитують тексти каталогу**: `details` опцій згадують приклади (`LoginPage`, `DriverFactory`, Allure тощо), тож записи можуть називати класи, яких у проєкті немає (`includeExamples: false`, Serenity). Тести, що перевіряють відсутність прикладів, виключають `docs/adr/`.
- **Розглянуті варіанти в ADR — усі видимі опції кроку**, зокрема несумісні з поточним вибором; пункт «Bad:» пояснює, коли варіант не підходить, але не каже, що його вимкнено.
- **ADR лише англійською** (як увесь згенерований проєкт); відображення в інструментах ADR (log4brains, adr-tools) НЕ ПЕРЕВІРЕНО — перевірено лише структуру MADR 4.0.0 тестами генератора.
- **Пороги складності суб'єктивні**: Lean ≤ 20, Moderate ≤ 45 калібровано на комбо harness, а не на даних користувачів; «приблизний час збирання» з'явився в плані 3f2 (R-P4).
- **Свіжість — за датою браузера**: неправильний годинник користувача дає хибну позначку; 90 днів — ритм G11, а не виміряна швидкість застарівання. Майстер каталог не оновлює; щотижневий бот версій C2 — план 4.
- ~~**Порівняння — лише факти каталогу** (рівень 1)~~ — рівні 2 і 3 (метрики GitHub, джерельні критерії) додано в плані 3f2.
- ~~**Набори не мають «Mobile + API»**~~ — додано в плані 3g (R-P9). Необов'язкові кроки, яких набір не називає, лишаються порожніми.

## Відкладені відомі обмеження (план 4)

- **Workflow НЕ ПЕРЕВІРЕНО на GitHub**: GitHub Actions заблоковано (оплата). Перевірено лише локально: розбір YAML, `actionlint` 1.7.12, команда та звіт (справжній прогін), `--apply` на копії каталогу. Для PR потрібне налаштування репозиторію «Allow GitHub Actions to create and approve pull requests»; поведінка чернетки `create-pull-request` і harness усередині workflow не перевірені.
- **Ворота лише на Linux**: PR від `GITHUB_TOKEN` не запускає `ci.yml`, тож harness на Windows для PR бота не працює; рецензент запускає його локально, якщо оновлення зачіпає залежне від ОС (драйвери, Testcontainers).
- **Не перевіряються**: константа `LOMBOK_MAPSTRUCT_BINDING` у `pom.ts` (не експортована), версії в шаблонах (Maven Wrapper, Maven у `.mvn/wrapper`), Allure 3 (npm), Jenkins LTS, JDK; варіанти без артефактів (напр. `data-json` 2.21.9, `picocontainer`) отримують лише «Review notes», коли оновлюється їхня бібліотека.
- **Текст не переписується**: згадки старої версії в `summary`, `details`, коментарях і `sourceUrls` лише перелічуються; рецензент PR бота править їх вручну.
- **Дата релізу — `Last-Modified` POM**: Maven Central не дає дати публікації напряму; перепублікований файл чи дзеркало з іншим заголовком зсуне притримку G11 на кілька днів. Невідома дата означає «притримано».
- ~~**Стан репозиторіїв і метрики GitHub** (archived/deprecated, зірки, активність) — план 4b~~ — зроблено в плані 4b (`fb status`, щомісячне оновлення `metrics.json`).
- **Мажорні лінії лише звітуються**: новий варіант `newer` (OkHttp 5, Groovy 6, Jackson 2.23) — і далі рішення G9/G11 людини.

## Відкладені відомі обмеження (план 3d4)

- **Screenplay охоплює лише сценарій входу** (`login.feature`); інші кроки й page objects лишаються класичними. Лише Serenity BDD + Selenium; з Cucumber і classic не пропонується (R-P9).
- **Screenplay перевірено лише в одномодульних проєктах**: мультимодульного комбо Serenity в harness немає.
- **Hamcrest у Screenplay приходить транзитивно** через `serenity-core` (`WaitUntil ... isVisible()`); окремої залежності немає.
- **Патерни за замовчуванням не вимикаються** (R-P3): нові класи `LoginForm`, `LoginSteps`, `UserBuilder` з'являються в кожному проєкті з прикладами, зокрема для старих виборів.
- **Decorator/Listener — наявні слухачі**, окремого класу-декоратора немає (R-P8).
- **Azure Test Plans** — план 3e2 разом з Azure Pipelines (R-P2, виконано); вивантаження з GitHub Actions не планується.

## Відкладені відомі обмеження (план 3e2)

- **Жоден конвеєр не запускався на своєму сервісі** (R-P6): облікових записів GitLab, Azure DevOps, Bitbucket, TeamCity і CircleCI немає. Перевірено лише схемами, компіляцією DSL TeamCity і тестами генератора.
- **TeamCity DSL вбудованих плагінів перевірено лише проти заглушок** (`script`, `xmlReport`, `schedule`, `vcs`, за публічною документацією DSL); `.teamcity/pom.xml` не генерується. Ціни TeamCity — НЕ ПЕРЕВІРЕНО.
- **Chrome у Docker** (GitLab, Bitbucket, CircleCI в образі `cimg/openjdk:*-browsers`) може потребувати `--no-sandbox` і більшого `/dev/shm`; не перевірено запуском. Права файлів під користувачем `circleci` (GitLab — `image:docker:user`, Bitbucket — `run-as-user`) і шлях кешу Maven — НЕ ПЕРЕВІРЕНО.
- **`playwright install-deps`** у задачі Azure Test Plans потребує `sudo` агента; НЕ ПЕРЕВІРЕНО.
- **Розклад Azure Pipelines** припускає гілку `main`; інша гілка — правка `schedules`.
- **Схема Azure Pipelines не моделює шаблонні вирази** `${{ }}`: структуру перевірено після сплющення, входи задач — окремо.
- **Як `AzureTestPlan@0` викликає Maven** — НЕ ПЕРЕВІРЕНО (R-P5); зв'язок тестів з тест-кейсами — ручний крок у порталі Azure DevOps.
- **Вивантаження в інші TMS лише в GitHub Actions** (R-P1); для інших CI — примітка в README.
- **Розклад CircleCI недоступний для проєктів GitLab** (документація CircleCI); нічний прогін там налаштовують інакше.
- **Матриця браузерів** — план 3e3 (R-P3, виконано).

## Відкладені відомі обмеження (план 3f2)

- **Метрики GitHub — знімок на дату `collectedAt`**: між запусками `fb metrics` вони старіють; бот оновлює їх раз на 28 днів (план 4b). Зірки — не міра якості й не враховують форки чи дзеркала.
- **Останній реліз — лише релізи GitHub**: монорепозиторії (Azure SDK for Java) показують тег іншого пакета; бібліотеки без релізів GitHub (напр. `jackson-databind`) показують «No GitHub releases», хоча версії є на Maven Central.
- **Критерії лише для трьох кроків** (раннер, web, звіти, R-P3); значення взято з документації, не з власних вимірювань. Критерії інших кроків не плануються окремим планом.
- **Час збирання виміряно на одній машині Windows** (win32-x64, 22 CPU) з прогрітим кешем Maven; під час прогону паралельно працювали юніт-тести, тож числа трохи завищені. Перша збірка на новій машині (завантаження залежностей, браузерів, образів Docker) значно довша. Рівень складності — з R-P8 плану 3f, тож у межах рівня розкид великий.
- ~~**Набору «Mobile + API» немає**~~ — додано в плані 3g (R-P9).

## Відкладені відомі обмеження (план 4b)

- **Workflow не запускався на GitHub** (R-P10): перевірено `actionlint`, `bash -n` і локальним запуском `gh issue list --jq`; створення, оновлення й закриття issue та пропуск harness для зміни лише метрик перевіряться першим запуском бота.
- **«Deprecated» не визначається** (R-P3): бібліотека, яку автори оголосили застарілою лише в README чи на сайті, не потрапляє у звіт, доки репозиторій не архівовано або артефакт не релоковано.
- **Лише GitHub і Maven Central**: опції без `githubRepo` (26 зі 144) мають лише перевірку релокації своїх артефактів; Allure 3 (npm), Jenkins, JDK і плагіни з `PLUGIN_VERSIONS` не перевіряються.
- **Неактивність — за останнім push** будь-якої гілки; репозиторій з ботами залежностей виглядатиме активним. Поріг 365 днів — домовленість, не правило G9.
- **Перейменування визначається за відповіддю GitHub** (перенаправлення): якщо на старому імені створено новий репозиторій, перейменування не видно.
- **Метрики оновлюються раз на 28 днів** разом із PR бота; між оновленнями майстер показує дату `collectedAt`.

## Відкладені відомі обмеження (план 3e3)

- **Жоден конвеєр із матрицею не запускався на своєму сервісі** (R-P8): перевірено схемами, компіляцією DSL TeamCity і тестами генератора; Jenkinsfile — лише тестами генератора.
- **Edge в образах `cimg`** (GitLab, Bitbucket, CircleCI): Playwright встановлює його командою `playwright install msedge` (apt, sudo) — НЕ ПЕРЕВІРЕНО; Selenium Manager завантажує браузер сам, але WebDriverManager — лише драйвер, тож Selenium із WebDriverManager потребує Edge в образі.
- **Плагін Allure Jenkins у клітинках матриці** — кожна клітинка будує власний звіт; об'єднання НЕ ПЕРЕВІРЕНО.
- **Аргументи розміру вікна Firefox** (`--width`, `--height`) у `serenity.conf` перевірено лише локальним прогоном (запуск і проходження), не документацією.
- **Serenity займає системну властивість `environment`** (R-P9): власні `environments` Serenity в `serenity.conf` разом із вибором браузера потребують ручного злиття розділів.
- **Увесь набір тестів у кожній клітинці** (R-P1): API-тести повторюються для кожного браузера; запуск лише UI-тестів — окреме покращення.
- **Гріди й хмарні ферми браузерів** (Selenium Grid, BrowserStack, Sauce Labs) і Safari на macOS — поза обсягом (R-P1).

## Відкладені відомі обмеження (план 3g)

- **Жодна сесія Appium не відкривалася** (R-P5): ні емулятора, ні симулятора, ні пристрою, ні хмари; smoke перевіряє лише конфігурацію, capabilities і зв'язування екранів на фальшивому драйвері. Згенерований CI не запускає тести на пристрої.
- **iOS лише на macOS із Xcode**; на Windows і Linux — лише через хмару. Запуск XCUITest не перевірявся.
- **java-client 11 і Appium 4** — НЕ ПЕРЕВІРЕНО (R-P8); URL хаба BrowserStack App Automate — НЕ ПЕРЕВІРЕНО (R-P6).
- **Cucumber отримує лише шар Appium** — без мобільних сценаріїв і кроків; Serenity з Appium недоступний (R-P7).
- **Одна лінія java-client** (11.1.0, R-P3); Espresso, Flutter, Selenide-Appium, serenity-appium, AWS Device Farm, Firebase Test Lab, LambdaTest/TestMu AI — поза обсягом (R-P1).

## Відкладені відомі обмеження (план 3h)

- **Жодного справжнього заліза** (R-P5): усі протоколи перевірено лише проти згенерованих симуляторів у процесі; послідовний порт не відкривався, прилад SCPI, PLC, сервер OPC UA чи агент SNMP від виробника не підключалися.
- **Симулятори — мінімальні тестові дублери:** брокер MQTT без retained, сесій, QoS 2 і TLS (R-P8); OPC UA лише з політикою None й анонімним входом (R-P7); SNMP лише v2c GET/GETNEXT (R-P10); SCPI — один блок живлення з кількома командами (R-P12).
- **Порт SCPI 5025 за специфікацією LXI** і **ліцензія jSerialComm «only» чи «or later»** — НЕ ПЕРЕВІРЕНО (R-P11, R-P12).
- **Нативна бібліотека jSerialComm** перевірялася лише на Windows x64 і Linux x64 (раннер CI); macOS і ARM — НЕ ПЕРЕВІРЕНО.
- **HiveMQ MQTT Client і Milo на Netty 4.2** (R-P6): обидва зібрано під Netty 4.1; на 4.2.19 працюють у smoke й harness, але офіційна підтримка 4.2 — НЕ ПЕРЕВІРЕНО. AWS SDK і Google Cloud із ними несумісні.
- **SNMP4J без GitHub:** метрики популярності й свіжості репозиторію для нього не збираються (R-P10).
- **Cucumber і Serenity отримують лише бібліотеку заліза** — без сценаріїв і кроків (R-P13).

## Відкладені відомі обмеження (план 3i)

- **Тести брокерів у Docker** (R-P5): `KafkaContainerTest` і `RabbitMqContainerTest` запускаються лише в CI на Linux з `HARNESS_DOCKER=1`; локально (Windows без Docker) — НЕ ПЕРЕВІРЕНО.
- **Попередній Testcontainers (1.21.4) разом із модулями Kafka/RabbitMQ 2.0.5** (R-P8): перевірено лише POM; компіляцію й запуск — НЕ ПЕРЕВІРЕНО.
- **Тестові дублери мінімальні:** echo-сервер WebSocket без розширень і TLS; smoke RabbitMQ не має брокера в пам'яті (лише конфігурація й відмова з'єднання); Kafka у smoke — `MockProducer`/`MockConsumer`, без справжнього протоколу.
- **gRPC 1.86.0 на protobuf 4.36.2** (R-P6): gRPC зібрано під 3.25.9; на 4.36.2 працює в smoke і harness, офіційна підтримка — НЕ ПЕРЕВІРЕНО. Google Cloud із gRPC/Protobuf несумісний.
- **Cucumber і Serenity** отримують лише бібліотеку протоколів — без сценаріїв і кроків.
