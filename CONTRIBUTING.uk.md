# Як долучитися до AQA-Framework-Builder

English: [CONTRIBUTING.md](CONTRIBUTING.md).

Дякуємо за допомогу! Найчастіше внесок — це новий інструмент у каталозі або оновлення наявного. Каталог — це дані:
кожен інструмент, який пропонує майстер, — один YAML-файл у `catalog/<language>/` (`catalog/java/` або
`catalog/typescript/`), а рушій, генератор і вебзастосунок читають його, не знаючи жодного інструмента на ім'я. Цей
посібник показує, як безпечно змінювати ці дані; перевірка pull request (`fb validate`) підкаже файл і рядок того,
чого ще бракує.

## Як можна допомогти

- **Повідомити про застарілу версію чи хибний факт**: створіть issue за формою "Outdated version".
- **Попросити новий інструмент**: створіть issue за формою "New tool".
- **Додати чи оновити інструмент самостійно**: виконайте кроки з розділу
  [Додавання або оновлення інструмента](#додавання-або-оновлення-інструмента) і відкрийте pull request.
- **Змінити рушій, генератор, шаблони чи вебзастосунок**: прочитайте специфікацію
  (`docs/superpowers/specs/2026-12-03-framework-builder-design.md`) і Global Constraints найновішого плану в
  `docs/superpowers/plans/`; для великих змін спершу створіть issue.

## Перед початком

- Node.js 24 і `npm ci` у корені репозиторію. Цього досить для модульних тестів, перевірки каталогу й вебзастосунку.
- Для harness (він генерує проєкти й запускає їхні smoke-тести через Maven): JDK 21 (комбінації на Java 17 або 25
  шукають `JAVA_HOME_17_X64` / `JAVA_HOME_25_X64`) і Chrome або Edge для вебкомбінацій. Сам Maven постачається з
  кожним згенерованим проєктом (Maven Wrapper).

## Налаштування редактора

JSON Schema в `catalog/java/schema/` описують кожен файл каталогу. Це ті самі файли, які використовують тести й
перевірка pull request, тож редактор показує саме ті помилки, що їх повідомив би CI, а ще опис кожного поля під
курсором і автодоповнення дозволених значень.

- **VS Code**: встановіть рекомендоване розширення "YAML" від Red Hat (`redhat.vscode-yaml`); закомічений
  `.vscode/settings.json` зіставляє кожен файл каталогу з його схемою.
- **IntelliJ IDEA**: *Settings → Languages & Frameworks → Schemas and DTDs → JSON Schema Mappings*, додайте по одному
  зіставленню на схему з тими самими шаблонами файлів, що в `.vscode/settings.json` (наприклад, `option.schema.json`
  для `catalog/java/options/*/*.yaml`).

## Додавання або оновлення інструмента

### 1. Створіть файл опції

Опція лежить у `catalog/java/options/<step>/<id>.yaml`. Тека — це крок майстра (їх перелічено в
`catalog/java/steps/`), ім'я файлу — ідентифікатор опції в нижньому kebab case, наприклад `rest-assured`. Ніколи не
перейменовуйте опублікований ідентифікатор: на нього посилаються збережені вибори й посилання для поширення. Скопіюйте
схожу опцію того самого кроку й змініть її; [приклад опції](#приклад-опції) показує мінімум.

### 2. Заповніть поля

Обов'язкові: `id`, `step`, `name`, `summary`, `details`, `status`, `pricing`, `license`, `depth`, `module`,
`versions`, `verifiedAt`, `sourceUrls`. Схема описує кожне поле; найважливіші:

| Поле | Що писати |
|---|---|
| `status` | `active`; `deprecated` разом із `deprecatedNote`; `hidden` лише для допоміжних опцій, які додають інші опції |
| `depth` | `full` (робочі класи й приклади, що проходять smoke-запуск), `wired` (залежність, конфігурація, допоміжний клас і розділ README) або `dependency` (лише залежність) |
| `module` | Maven-модуль багатомодульного проєкту, який її отримує (`core`, `ui`, `api`, `db`, …, `root`) |
| `default` | лише коли опцію слід вибрати наперед; ніколи для платного чи обмежувального інструмента |
| `group` | група, оголошена кроком, якщо крок має групи |
| `docsUrl`, `githubRepo` | офіційна документація; `owner/name` GitHub-репозиторію (потім запустіть `npm run fb -- metrics --write`) |
| `criteria` | значення критеріїв порівняння кроку, якщо крок їх оголошує |

### 3. Напишіть тексти англійською й українською

Кожен текст (`summary`, `details`, примітки, причини обмежень) має `en` і `uk`, обидва непорожні. `summary` каже, що
це за інструмент і що отримує згенерований проєкт; `details` побудовано як "Чому обирають: … Коли не підходить: …" і
згадує ціну. Якщо ви не пишете українською, зробіть найкращу спробу (машинний переклад підходить), скажіть про це в
pull request, і рецензент виправить. Позначайте все, чого не змогли перевірити, як НЕ ПЕРЕВІРЕНО, а не вгадуйте.

Новому кроку також потрібен `learn` (en і uk): одне-два речення, що пояснюють крок людині, яка ще не користувалася
таким інструментом. Майстер показує його в навчальному режимі, а згенерований `TUTORIAL.md` пояснює ним обраний стек.
Опціям окремий навчальний текст не потрібен: використовується їхній `summary`.

### 4. Версії, verifiedAt і джерела

- `versions`: рівно один варіант із міткою `current`; `previous` і `newer` — необов'язкові альтернативи. Кожен
  варіант перелічує Maven-артефакти `artifacts` (`groupId`, `artifactId`, `version`, `scope`; `bomManaged`, коли
  версію задає імпортований BOM).
- Беріть версії з `maven-metadata.xml` кожного артефакту на Maven Central — найновіший стабільний реліз (без alpha,
  beta, RC чи milestone) — і перевірте, що він працює з іншими версіями каталогу, з якими зустрічається.
- `sourceUrls`: https-адреси, з яких ви взяли версії й факти (зазвичай ці `maven-metadata.xml`).
- `verifiedAt`: дата перевірки (`YYYY-MM-DD`, у лапках). Перевірка pull request вимагає дату не старшу за 30 днів для
  нової опції й щоразу, коли змінюються `versions`.

**Опції TypeScript (план 7a).** Опція з `catalog/typescript/` має `artifacts: []` і перелічує свої пакети npm у
`packages` (`name`, точна `version` з реєстру npm, `dev: true` для запису в `devDependencies`); вбудована можливість
(`expect` Playwright, його клієнт `request`) пакетів не має. Одна назва пакета має одну версію в усьому каталозі: дві
опції з різними версіями того самого пакета не проходять валідацію (`packageVersionConflict`), крім альтернатив одного
кроку з одним варіантом, як-от `node-22` / `node-24`. npm-скрипти, які опція додає до згенерованого `package.json`, —
теж дані: `scripts` зіставляє назву скрипта з командою (`lint: eslint .`), і назва скрипта належить лише одній опції.
`sourceUrls` містить щонайменше сторінку кожного пакета в реєстрі npm.

**Шаблони TypeScript і багатомодульне розміщення (план 7b2).** Шаблони написано для одномодульного розміщення
(`src/pages/LoginPage.ts`, `tests/web/login.spec.ts`); у багатомодульному проєкті генератор кладе кожен файл у його
workspace (`packages/generator/src/typescript/layout.ts`). Тож шаблон ніколи не пише шлях у проєкті чи імпорт іншого
файлу проєкту вручну: `{{importOf "src/config/env.ts"}}` дає специфікатор імпорту (відносний шлях усередині модуля,
`@<artifactId>/framework-core/config/env.ts` з іншого модуля), `{{pathOf "src/pages/"}}` — шлях для тексту й
коментарів, а `{{upToRoot}}` — сегменти `'..'` від теки файлу до кореня проєкту. Тестовий модуль імпортує лише модулі
фреймворку, від яких залежить; інакше генератор кидає помилку.

**Peer-залежності, скрипти встановлення і шляхи в скриптах (план 7c).** Пакет, чий оголошений діапазон peer не
включає версію, яку закріплює проєкт, перелічує цей peer в `acceptPeers` (`acceptPeers: [typescript]`; peer має бути
пакетом проєкту): npm отримує `overrides` у `package.json`, pnpm — `overrides` `'<пакет>><peer>:peer'` у
`pnpm-workspace.yaml` (його пише й одномодульний проєкт pnpm), а Yarn, де такого налаштування немає, лише попереджає,
тож опція додає обмеження `warnWith` для `yarn`. Пакет, чий власний діапазон залежності встановив би версію, що
ламається (старіший нативний модуль), перелічує цю залежність у `pinDependencies` (план 7d4; вона має бути пакетом
проєкту): npm і pnpm отримують `overrides`, Yarn — `resolutions` `'<пакет>/<залежність>'`, усі з версією проєкту. Пакет, який проєкт завантажує за назвою, а не через імпорт (репортер у списку рядків, драйвер бази даних, який підключає бібліотека), задає `loadedByName: true` (план 7f1d2), щоб Knip не вважав його невикористаним. Залежність, чий скрипт встановлення ніколи не має запускатися,
потрапляє в `blockedScripts` варіанта (npm `allowScripts`, pnpm `allowBuilds`, обидва `false`). Скрипт, що називає
файл проєкту, пише його як `{{path:src/api/openapi/users.yaml}}` — одномодульний шлях, який генератор замінює
розміщеним (`catalog:validate` відхиляє будь-який інший `{{…}}`). Бібліотека, яку імпортує код фреймворку (API-клієнт), — залежність `dependencies`; інструмент, запускач
тестів чи `@types/*` — `dev: true`.

**Протоколи (план 7c2).** Опція протоколу належить до кроку `protocols` і модуля `protocols` (`framework-protocols`
і `protocols-tests` у багатомодульному проєкті); `playwright-websocket` потребує `page`, тож належить до модуля `ui`.
Її клієнт іде в `src/protocols/<область>/` (`graphql`, `grpc`, `soap`, …, а не id опції), специфікація — в
`tests/protocols/`. Сервери-заглушки — лише приклади: вони слухають `127.0.0.1` на порту 0 у процесі тестів, ніколи не
на фіксованому порту й не в Docker. Теку шаблонів, яку ділять кілька опцій (помічник HTTP-заглушки `protocols-http`),
перелічує `templates` кожної опції (`templates: [protocols-http, soap]`), а генератор рендерить її один раз. Файли без
`.hbs` (`.proto`, `.wsdl`, `.avsc`) копіюються як є, і код знаходить їх через `import.meta.dirname`, а не шляхом від
кореня проєкту. Імпорт кількох імен з іншого файлу проєкту пишуть як
`{{fitImport "a, b" "src/protocols/soap/soapClient.ts"}}`, тож його надруковано так, як Prettier, коли багатомодульний
специфікатор переростає 120 символів.

**Брокери повідомлень і тести з Docker (план 7c3).** Тести, яким потрібен контейнер (Kafka, RabbitMQ через
Testcontainers), мають тег `@docker`, а варіант перелічує `taggedRuns: [docker]`: тоді `test` і `test:smoke`
отримують `--grep-invert @docker`, а генератор додає `test:docker` (`--grep @docker --workers=1`; один воркер, бо
файлове блокування Testcontainers у Windows змагається між процесами воркерів). Опція не може сама визначати
`test:<тег>`. Кожен describe `@docker` використовує `test.describe.configure({ mode: 'default' })`, тож його тести
ділять один контейнер, і пропускає себе в `beforeAll`, коли `dockerAvailable()` (`src/docker/dockerRuntime.ts`, тека
шаблонів `docker-tests`) повертає false; smoke-тестам такої опції брокер не потрібен. Залежність, чий скрипт
встановлення має запускатися (готовий нативний модуль), потрапляє в `allowedScripts` (npm `allowScripts` і pnpm
`allowBuilds` — `true`, Yarn — `dependenciesMeta` `built: true`); пакет не може бути водночас дозволеним і
заблокованим. Комбінація TypeScript із такими тестами задає `"expect": { "docker": true }`: тоді harness перевіряє,
що smoke- і повний запуски не містять тестів `@docker`, а з `HARNESS_DOCKER=1` запускає `test:docker` і вимагає
принаймні одного виконаного тесту.

**Хмарні тести й контейнери (план 7h).** Тести платних або зовнішніх сервісів (хмарні браузери, хмарні постачальники
ідентичності, AWS) мають тег `@cloud` через `taggedRuns: [cloud]`, як `@docker`: генератор додає `test:cloud`, інші
скрипти їх не запускають, а кожен тест пропускає себе без облікових даних (жодних облікових даних у шаблоні — лише
порожня змінна в `.env.example.hbs`). Комбінація TypeScript із такими тестами задає `"expect": { "cloud": true }`:
harness перевіряє, що smoke- і повний запуски не містять тестів `@cloud`, потім запускає `test:cloud`, який має
пройти, містити хоча б один тест `@cloud` (без прикладів — жодного) і не виконати жодного. Комбінація, проєкт якої має
`Dockerfile`, задає `"expect": { "container": true }`: з `HARNESS_DOCKER=1` harness виконує
`docker compose config -q`, збирає образ, запускає в ньому smoke-тести й видаляє образ.

**Бази даних і супутні опції (план 7d).** Опція, чиї пакети залежать від інших виборів (Testcontainers потрібен
модуль для кожної обраної БД), лишається однією видимою опцією: вона `requiresAnyOf` опції, яким служить, і через
`autoInclude` з `ifSelected` додає приховану опцію (`status: hidden`, без шаблону, лише пакет) для кожної БД — як у
каталозі Java. Опція БД отримує своє налаштування лише разом із клієнтом (`DB_URL`, `MONGODB_URI`, `REDIS_URL` в
`env.ts.hbs` і `.env.example.hbs`), а клієнти генеруються й без прикладів, тож комбінація з
`"includeExamples": false` і `"expect": { "docker": true }` вимагає, щоб `test:docker` виконав рівно 0 тестів.

**Конструктори запитів і міграції (план 7d2).** Бібліотека, якій потрібен інший драйвер, ніж шару `sql` (Knex і
Kysely не мають клієнта для `node:sqlite` і працюють із SQL Server через tedious), додає цей драйвер прихованою опцією
через `autoInclude` з `ifSelected` на БД; дві приховані опції з тим самим пакетом і версією зливаються в одну (mysql2).
Кожна SQL-специфікація users іде через `openSqlUsers(url)` і `usersSuite` (`tests/db/usersSuite.ts`), а запуск
контейнерів зібрано в одному файлі (`tests/db/sqlContainers.ts`), тож нова бібліотека використовує обидва: додає
`UsersStore` для свого клієнта й проходить циклом по `SQL_CONTAINERS`. Інструмент міграцій, що створює таблицю users,
має прибрати `createUsersTable` (`{{#unless has.<id>}}`) і передати `migrations: true` — це перевіряє, що повторне
застосування міграцій нічого не змінює. README теки міграцій не має потрапляти під шаблон файлів інструмента.

**ORM (план 7d3).** ORM використовує ті самі `usersSuite` і `SQL_CONTAINERS`; якщо вона не підтримує БД, то
попереджає про неї через `warnWith`, а її специфікація пропускає цей контейнер (Drizzle не має Oracle). Перевірка
дубліката в наборі порівнює повідомлення драйвера, тож бібліотека, що обгортає помилки драйвера, має повторно кинути
помилку драйвера (`DrizzleQueryError.cause` у Drizzle). Файли, які інструмент пише у своєму форматі (міграції
drizzle-kit), генеруються як є і вносяться в `.prettierignore`. Код має працювати без кроку збирання під вилученням
типів Node і раннером Playwright: жодних декораторів (сутності TypeORM — через `EntitySchema`), а команда CLI в README
йде через `{{@root.pm.exec}}` зі шляхами `pathOf`.

**Тестові дані (план 7e1).** Опції, що мають один спільний згенерований файл (`src/data/testData.ts` чотирьох опцій
файлів даних), мають і спільну теку шаблонів (`data-files`), а файл показує частину кожної опції через
`{{#if has.<id>}}`; імпорт теж умовний, тож проєкт не отримує невикористаних імпортів. Дані для кожного середовища
задає `{{env}}` у шляху (`testdata/{{env}}/users.json.hbs` пише `testdata/dev/`, `testdata/stage/`, …), і в
багатомодульному проєкті вони лишаються в корені. Двійковий файл, потрібний прикладам (книгу Excel), пише сам тест, а
не шаблон. Версія пакета, молодша за три дні, ламає встановлення під Yarn 4 і pnpm 12 у згенерованому проєкті: беріть
найновішу версію, якій щонайменше три дні.

**Конфігурація і логування (план 7e2).** Коли дві опції кроку мають однаковий API (pino і winston), спільні шаблони
перемикаються за прапорцем кроку (`has.logging`), а не за однією опцією. Опції, яка лише змінює спільний файл (`envalid`
у `src/config/env.ts`), тека шаблонів не потрібна; дві опції, що пишуть той самий файл (`node-config` і `convict` з
`config/{{env}}.json`), мають спільну теку й виключають одна одну через `conflictsWith`. Налаштування спершу читається
зі змінної середовища, тож файл конфігурації ніколи не заважає CI перевизначити значення.

**Звіти й управління тестами (план 7e3).** Репортер, що працює із сервером (ReportPortal, Qase), додається до
`playwright.config.ts` лише тоді, коли його ввімкнено (`RP_ENABLE=true`, `QASE_MODE` не `off`), тож згенеровані тести
проходять без сервісу. Секрети (API-ключі, токени) читаються лише зі змінних середовища, ніколи з файлу конфігурації,
а workflow GitHub Actions вмикає інтеграцію лише тоді, коли існує її секрет. Інтеграція, якій потрібна інша опція,
оголошує це через `requiresAnyOf` (Allure TestOps потребує allure-playwright).

Інтеграція, що лише імпортує звіт (Xray, Zephyr Scale, TestRail; план 7e4), не додає пакетів: вона читає JUnit-звіт
Playwright, чиї властивості тест-кейсу несуть анотації тесту, а її крок CI йде після тестів з `if: always()` лише тоді,
коли існує її секрет (прапорець `HAS_*` на рівні задачі, бо `secrets` не можна використати в `if` кроку).

**npm: бот свіжості, метрики й час збирання (план 7i2).** Щотижневий workflow «Catalog freshness»
(`.github/workflows/catalog-freshness.yml`) перевіряє й каталог TypeScript у реєстрі npm і кладе оновлення обох
каталогів в один pull request: новіший реліз тієї самої лінійки, не deprecated і не вище dist-tag `latest`;
закріплений передреліз (Drizzle `1.0.0-rc.6`) переходить лише на пізнішу стадію того самого релізу або на стабільний.
Реліз, чий `engines.node` втрачає одну з мажорних Node.js каталогу, потрапляє у звіт, але не застосовується. Версії,
які бот не переписує (варіант без пакетів, що лише показує версію, версія в описі чи шаблоні), перелічено в «Review
notes» його звіту: оновіть їх у pull request бота. Локально: `npm run fb -- freshness --catalog catalog/typescript`
(з `--apply` — записати оновлення). Після злиття нових опцій TypeScript оновіть їхні метрики командою
`npm run fb -- metrics --write --catalog catalog/typescript` (токен GitHub — лише зі змінної `GITHUB_TOKEN` або
`GH_TOKEN`), а оцінку часу збирання — `npm run harness -- <комбінації ts-*>` і потім
`node harness/build-times.mjs --language typescript --timings <тека виводу harness>/timings.json`; закомітьте
`catalog/typescript/metrics.json` і `catalog/typescript/build-time.json`.

### 5. Ліцензія і ціна

- `license.spdx`: SPDX-вираз артефактів, які використовує згенерований проєкт (`Apache-2.0`, `MIT`, …;
  `LicenseRef-Proprietary-Service` для SaaS). Встановіть `restrictive: true` для ліцензій, що обмежують використання
  чи поширення (BUSL, FSL, …).
- `pricing.model`: `free`, `freemium` або `paid`, з приміткою `note` про ліміти й плани. Платні й обмежувальні
  інструменти ніколи не бувають типовими й не входять до доменних пресетів.

### 6. Обмеження й автоматичні опції

- `constraints`: `requiresAnyOf` (потрібна одна з `options`) і `conflictsWith` (не можна поєднувати з `options`)
  потребують `fixStep` — кроку, який майстер відкриє, щоб виправити вибір; `warnWith` лише попереджає. Кожне правило
  має en/uk `reason`.
- `autoInclude`: опції, що додаються автоматично (часто допоміжні `hidden`), за потреби лише `ifSelected` або
  `unlessSelected` іншої опції.
- Посилання на ідентифікатори перевіряються: невідома опція чи крок — це помилка.

### 7. Шаблони

`templates` перелічує теки `templates/java/`, які генератор рендерить для опції: файли Handlebars (`.hbs`), шляхи
яких можуть містити `{{packagePath}}`. Почніть із теки схожої опції. Опція `full` потребує прикладів, що проходять
smoke-запуск; згенеровані проєкти мають компілюватися на кожній підтримуваній версії Java і з кожним раннером, які
дозволяє опція. Опція `dependency` зазвичай не має шаблонів.

**Gradle (плани 6a, 6b).** Одна опція обслуговує обидва інструменти збирання: генератор рендерить ті самі `artifacts`
(координати й scope) як Maven POM або як файли Gradle `build.gradle.kts` з каталогом версій `gradle/libs.versions.toml`.
Плагіни Maven беруться з фрагментів `pom/<root|library|tests>/<plugins|profiles|dependencies|smoke|surefire>.xml[.hbs]`;
для Gradle варіант перелічує свої плагіни в `gradlePlugins` (`id`, а також `version` з Gradle Plugin Portal, якщо це не
вбудований плагін на кшталт `checkstyle` чи `pmd`), а тека шаблонів може додати фрагменти Kotlin у
`gradle-build/<root|library|tests>/<build|dependencies|test|smoke|project|classpath>.kts[.hbs]` (`project` — код
кореневого проєкту після його плагінів, `classpath` — залежності `buildscript` кореневого збирання; обидва лише для
`root`). Типово плагін застосовано до кожного jar-модуля; `applyTo: root` застосовує його лише до кореневого проєкту
(аналіз усього збирання, як Sonar), а `applyTo: tests` — до модулів тестів, що отримують тести опції. Плагін, який
виходить разом із бібліотекою (Serenity), має `followsVariant: true`: його версія мусить дорівнювати версії варіанта, а
бот свіжості, що перевіряє версії плагінів на Gradle Plugin Portal, оновлює обидві разом. Команди в шаблонах пишіть як
команди Maven Wrapper усередині `{{#cmd}}…{{/cmd}}`: у проєкті Gradle їх буде перекладено (`./mvnw test -Psmoke` →
`./gradlew test -Psmoke`); текст лише про Maven кладіть у `{{#if has.gradle}}…{{else}}…{{/if}}`. Опція, яка не
працює з Gradle, оголошує `conflictsWith: [gradle]` з `fixStep: buildtool`, і майстер вимикає її, поки вибрано Gradle
(зараз такої опції немає). Перевіряйте збирання Gradle комбінацією harness `gradle-*`.

**Тексти для Gradle (план 6c).** Тексти каталогу рендеряться як написано (без перекладу `{{#cmd}}`), тож текст, що
називає Maven-плагін, `mvnw`, `pom.xml`, Surefire чи профіль Maven, отримує версію для Gradle в `textsWith.gradle` —
тексти, які показано замість власних, поки обрано Gradle: у майстрі та в README, ADR і `TUTORIAL.md` проєкту Gradle.
Опція може перевизначити `name`, `summary`, `details`, `docsUrl`, `licenseNote`, `pricingNote` і `version` (версія,
показана для кожного варіанта: `n/a` або один токен); елемент обмеження — `reason`; крок — `learn` і `groups`
(заголовки за id групи). Поля, яких немає, лишаються власними текстами опції. Номер версії Gradle пишіть токеном
`{gradlePlugin:<id плагіна>}`: він показує `version` цього плагіна з `gradlePlugins` варіанта, тож бот свіжості тримає
текст актуальним; перевірка падає, якщо токен не розв'язується в кожному варіанті. Описуйте те, що справді робить
збирання Gradle: id плагінів, задачі, команди `./gradlew` і властивості проєкту `-P<назва>` замість профілів Maven.
Проєкти Maven цих текстів не бачать. Юніт-тест (`packages/generator/test/generate-texts.test.ts`) падає, якщо текст для
вибору з Gradle досі вживає термін лише Maven; факт, правдивий для обох збирань (опублікований POM бібліотеки, Maven
Central), додається до його списку дозволених.

```yaml
textsWith:
  gradle:
    summary:
      en: Adds the SonarScanner for Gradle to the build ...
      uk: Додає SonarScanner for Gradle до збірки ...
    version: '{gradlePlugin:org.sonarqube}'
```

**Раннери тестів TypeScript (план 7g).** Шаблон специфікації TypeScript має працювати з кожним раннером, який
дозволяє опція: Playwright Test, Vitest і Jest. Імпортуйте `test` і `expect` з `src/fixtures.ts` проєкту, коли
`(or has.pino has.testAdapter)` істинне, інакше — з `@playwright/test`; з Vitest або Jest цей файл — адаптер
(прихована опція `test-adapter`) з тією частиною API Playwright Test, яку використовують приклади:
`test(title, { tag: '@smoke' }, body)`, `test.describe`, `test.beforeAll` / `test.afterAll`,
`test.skip(condition, reason)`, `test.setTimeout` і `expect` (з `expect.poll`). Нічого іншого з Playwright Test не
використовуйте (жодних фікстур `page` чи `request`, `test.step`, `test.use` чи `test.extend`); опція, якій вони
потрібні, оголошує `requiresAnyOf: [playwright-test]` з `fixStep: runner`, і майстер вимикає її з Vitest і Jest.
Позначайте тести тегом в об'єкті параметрів, а не в назві: Vitest отримує нативний тег, Jest — тег у кінці назви й
фільтр `-t`. Нова опція раннера описує запуск у `testRunner` (`command`, `tagFilter`, `serial`, `passWithNoTests`,
`configFile`); генератор будує з нього npm-скрипти, а `nodeTestRunner` у `harness/node-combo.mjs` має знати його
JSON-звіт. Рядки спільних шаблонів (CI, ESLint, `.env`), потрібні лише Playwright, беріть у
`{{#if has.playwrightTest}}…{{/if}}`. Перевірте шаблон комбінацією harness з Vitest або Jest.

### 8. Комбінація harness

Кожну опцію, яку можна вибрати, має вибирати принаймні одна комбінація в `harness/combos/` (перевірка pull request
це вимагає). Додайте опцію до відповідної комбінації або скопіюйте комбінацію, змініть `project.artifactId` і
`project.basePackage` і виберіть опції. Запустіть її й запишіть в `expect` кількість smoke-тестів, яку побачили:

```sh
npm run harness -- <combo-name>
```

### 9. Версія каталогу й журнал змін

Кожна зміна даних каталогу — це реліз каталогу. Збільште `catalogVersion` у `catalog/java/catalog.json`
(`2026.12.21` → `2026.12.22`), потім запишіть зміну:

```sh
npm run fb -- changelog draft
npm run fb -- changelog add --source "PR: add my-tool" --summary-en "Adds My Tool." --summary-uk "Додає My Tool."
```

`add` записує запис у `catalog/java/changelog.yaml` і перегенеровує `catalog/java/CHANGELOG.md`; закомітьте обидва.
Якщо цільова гілка тим часом отримала новий реліз каталогу, злийте її, збережіть її записи, збільште `catalogVersion`
понад неї й запустіть `changelog add` знову.

### 10. Перевірте

```sh
npm run catalog:validate
```

Команда перевіряє синтаксис YAML і JSON, розташування файлів (неправильно розміщений чи названий файл
повідомляється, а не мовчки ігнорується), схеми й перехресні посилання, теки шаблонів, журнал змін, комбінації
harness і їхнє покриття опцій та друкує `path:line:column: message` для кожної проблеми. Виправляйте, доки вона не
надрукує `Catalog OK`.

## Приклад опції

Мінімальна опція `dependency`, `catalog/java/options/utilities/my-tool.yaml`:

```yaml
id: my-tool
step: utilities
name: My Tool
summary:
  en: Adds My Tool 1.2.3 as a test dependency.
  uk: Додає My Tool 1.2.3 як тестову залежність.
details:
  en: "Why chosen: small and maintained. When not: you already use a library that does the same. Free (Apache-2.0)."
  uk: "Чому обирають: невелика бібліотека, що підтримується. Коли не підходить: ви вже маєте бібліотеку з тією ж метою. Безкоштовна (Apache-2.0)."
status: active
pricing:
  model: free
license:
  spdx: Apache-2.0
depth: dependency
module: core
versions:
  - label: current
    version: 1.2.3
    artifacts:
      - groupId: org.example
        artifactId: my-tool
        version: 1.2.3
        scope: test
verifiedAt: "2026-12-12"
sourceUrls:
  - https://repo1.maven.org/maven2/org/example/my-tool/maven-metadata.xml
docsUrl: https://example.org/my-tool/docs
```

## Додавання мови

Сьогодні мов дві — Java і TypeScript (план 7a); наступна (Python) пройде ті самі кроки. Рушій не знає жодного id
опції, тож мова — це переважно дані й один модуль генератора.

### Метадані каталогу

`catalog/<language>/catalog.json` містить `catalogVersion`, `language` (назва теки) і три необов'язкові поля: `title`
(en/uk, назва в перемикачі мови майстра), `order` (позиція в перемикачі, менше — раніше) і `structures` (структури
проєкту, які підтримує мова, `single` і/або `multi`; без поля — обидві; перша з переліку — типова в майстрі, а каталог
без поля типово дає багатомодульну для вебу з API). Вибір зі структурою, якої каталог не перелічує, відхиляється
(`UNSUPPORTED_STRUCTURE`). Новий каталог починає власну календарну версію (TypeScript почав
із `2026.12.1`) і власні `changelog.yaml` / `CHANGELOG.md` (`npm run fb -- changelog add --catalog catalog/<language> …`).

### Кроки для нової мови

1. **Теки.** `catalog/<language>/` (`catalog.json`, `changelog.yaml`, `CHANGELOG.md`, `schema/`, `steps/`,
   `options/`) і `templates/<language>/` (`core/` і по теці на опцію). Кожен каталог потребує кроків `build`
   (середовище виконання, наприклад Node.js) і `runner`.
2. **Схеми.** Скопіюйте `catalog/java/schema/*.json` байт у байт; зміна схеми потрапляє в кожну копію. Додайте тест на
   зразок `packages/cli/test/typescript-catalog.test.ts`, який перевіряє, що копії однакові й каталог валідний.
3. **Рушій і CLI.** Додайте id до `Language` і `LANGUAGES` у `packages/engine/src/types.ts`; CLI бере з нього
   `--language <id>` і типові теки `catalog/<id>` і `templates/<id>`.
4. **Модуль генератора.** `packages/generator/src/<language>/` з функцією `generate…`, яку викликає перемикач мов у
   `packages/generator/src/generate.ts`. Він має лишатися чистим (без `fs`, `path`, `process`) і виводити прапорці
   шаблонів загально (`has.<id>`), без id опцій у коді.
5. **Запуск у harness.** Комбінації `harness/combos/<prefix>-*.json` з `"language": "<id>"`; `harness/run-harness.mjs`
   обирає спосіб запуску за мовою комбінації (`runNodeCombo` для TypeScript). Кожна опція, яку можна вибрати, має бути
   в якійсь комбінації своєї мови.
6. **Пакет застосунку.** Майстер сам пакує кожну теку `catalog/*` і `templates/*`
   (`packages/app/src/data/catalog-bundle.ts`, `template-bundle.ts`); перевірте перемикач мови, завантаження ZIP
   (`npm run app:e2e`) і тест паритету ZIP, який порівнює ZIP браузера з ZIP CLI для кожної комбінації.
7. **Документація й перевірки.** `npm test`, `npm run typecheck`, `npm run catalog:validate` (усі каталоги), нові
   комбінації через harness і доказ байтової ідентичності Java: згенеруйте кожну комбінацію Java до й після за
   допомогою `node harness/generate-all.mjs <dir>` і порівняйте `node harness/compare-trees.mjs <before> <after>`.

## Запуск перевірок

```sh
npm run catalog:validate                 # the pull-request check
npm test                                 # unit tests (they also validate the catalog and the changelog)
npm run typecheck
npm run harness -- <combo-name>          # generate and build one combo; without a name, all of them
npm run harness:upgrade                  # fb upgrade of projects made by older commits (needs the git history)
npm run app:e2e                          # the web app in a browser
```

`npm run app:e2e` використовує Playwright; без його браузерів скористайтеся встановленим: `PW_CHANNEL=msedge`
(PowerShell: `$env:PW_CHANNEL='msedge'; npm run app:e2e`). Параметри harness описано в README.

## Коміти й pull request

- Один інструмент або одна цілісна зміна на pull request; користуйтеся чеклистом шаблону pull request.
- Повідомлення комітів англійською, у наказовому способі, з коротким заголовком (наприклад, "Add My Tool to
  utilities").
- Назвіть в описі pull request джерела, які перевірили, і все, чого перевірити не вдалося.
- Не змінюйте згенерований вивід, якого ваша зміна не стосується: інші комбінації мають генерувати ті самі файли.
- Жодних секретів, токенів чи персональних даних, зокрема в комбінаціях і прикладах.

## Що повідомляє перевірка pull request

Workflow "Catalog PR check" (`.github/workflows/catalog-pr.yml`) запускає `fb validate` для кожного pull request, що
зачіпає каталог, комбінації harness, рушій чи CLI. Він порівнює каталог із цільовою гілкою, тож перевіряє й
`verifiedAt` нових опцій та опцій зі зміненими версіями. Кожна проблема з'являється як анотація на файлі й рядку у
вкладці "Files changed", а підсумок job перелічує проблеми й додані, змінені та вилучені опції, кроки, стартери й
пресети. Звичайний CI (`ci.yml`) запускає модульні тести, тести вебзастосунку й повний harness на Linux і Windows.
