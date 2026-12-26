# Як долучитися до AQA-Framework-Builder

English: [CONTRIBUTING.md](CONTRIBUTING.md).

Дякуємо за допомогу! Найчастіше внесок — це новий інструмент у каталозі або оновлення наявного. Каталог — це дані:
кожен інструмент, який пропонує майстер, — один YAML-файл у `catalog/<language>/` (`catalog/java/`,
`catalog/typescript/`, `catalog/python/` або `catalog/csharp/`), а рушій, генератор і вебзастосунок читають його, не знаючи жодного
інструмента на ім'я. Цей посібник показує, як безпечно змінювати ці дані; перевірка pull request (`fb validate`)
підкаже файл і рядок того, чого ще бракує.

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
| `envFiles` | `true` лише тоді, коли опція пише файл `.env.<environment>` для кожного середовища поруч із `.env.example` (Python: python-dotenv); тоді назву середовища `example` відхилено |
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

Якщо генератор використовує інструмент і тоді, коли на необов'язковому кроці з одним вибором нічого не вибрано (Maven,
npm, uv), опишіть цей інструмент у полі кроку `implicitDefault`: `title`, `summary` (що отримує проєкт), `license.spdx`
і `docsUrl`. Майстер показує його першою карткою, вибраною замість «Жодного». Це не опція, і у вибір вона не потрапляє,
тож жодна видима опція кроку не може мати `default: true`. Генератор поле не читає: доповніть
`packages/generator/test/generate-implicit-default.test.ts`, який звіряє текст зі згенерованим проєктом.

### 4. Версії, verifiedAt і джерела

- `versions`: рівно один варіант із міткою `current`; `previous` і `newer` — необов'язкові альтернативи. Кожен
  варіант перелічує Maven-артефакти `artifacts` (`groupId`, `artifactId`, `version`, `scope`; `bomManaged`, коли
  версію задає імпортований BOM; `managedOnly` лише закріплює версію транзитивної бібліотеки; закріплення або імпорт BOM
  може залежати від інших опцій через `ifSelected` і `unlessSelected`, R-J670).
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
проєкту): npm і pnpm отримують `overrides`, Yarn — `resolutions` `'<пакет>/<залежність>'`, усі з версією проєкту. Вразливий пакет, який приходить лише через інший пакет, описується в `transitivePins` варіанта (R-T793: `name`, `version`, `dependencyOf`) і потрапляє в ті самі місця з власною версією. Пакет, який проєкт завантажує за назвою, а не через імпорт (репортер у списку рядків, драйвер бази даних, який підключає бібліотека), задає `loadedByName: true` (план 7f1d2), щоб Knip не вважав його невикористаним. Залежність, чий скрипт встановлення ніколи не має запускатися,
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

**PyPI: бот свіжості й метрики (план 9i).** «Catalog freshness» перевіряє й `catalog/python` на PyPI (реєстр
визначає `language` у catalog.json): порядок PEP 440, лише фінальні релізи з 2–4 чисел, без yanked-релізів, G11 для
першого завантаження і без релізу, чий `Requires-Python` відкидає мінорну версію Python з опцій `build`. Після
підвищення Python він запускає комбінації py-* (після підвищення Java — усі); коли Java не змінилася, він генерує
комбінації незмінених мов до і після підвищення й вимагає тотожних дерев. `version:` setup-uv у ci.yml і workflow
свіжості береться з uv у `catalog/python/options/build`; пін setup-uv (за комітом), setup-python і мінорні версії
Python на endoflife.date — лише у звіті: змінюйте `packages/generator/src/python/package-manager.ts` і workflow
вручну. Локально: `npm run fb -- freshness --catalog catalog/python`.

**nuget.org: бот свіжості, перевірка ліцензій і метрики (план 10i).** Бот перевіряє `catalog/csharp` на nuget.org без ключа:
без попередніх, прихованих і застарілих версій, G11 за датою публікації, у межах лінійки версій каталогу і без релізу, який
відкидає цільовий фреймворк з опцій `build`. Нову версію, ліцензію якої не дозволяють правила
`packages/cli/src/nuget-licence.ts`, бот ніколи не застосовує: звіт і issue статусу позначають її «потребує заміни» (R-C23).
Бот читає сам пакет і ті прямі залежності, які названо в правилах; повний граф перевіряє harness. «Catalog PR check»
запускає `harness/nuget-catalog-audit.mjs`: кожен новий пакет або нова версія отримує порожній проєкт, і перевіряються
ліцензії всього, що розв'язує `dotnet restore`. Піни setup-dotnet, образи Microsoft і версії .NET на endoflife.date — лише
у звіті. nuget.org віддає тільки загальну кількість завантажень, без тижневої, тож майстер показує саме її, а жоден крок
C# не має `popularity: true` (R-C407). Локально: `npm run fb -- freshness --catalog catalog/csharp` і
`npm run fb -- metrics --write --catalog catalog/csharp`.

**Задачі бота (план 9i, ревʼю безпеки RN3-1).** Задача `freshness` workflow завантажує дані, оновлює версії й
запускає перевірки з `contents: read` і checkout без збережених облікових даних. Перш ніж будь-яка перевірка запустить
оновлені пакети, вона вивантажує зміни каталогів як артефакт `catalog-freshness-patch` (`git diff --binary`,
зберігається 7 днів) і звіти, а SHA-256 кожного віддає як вихід задачі. Конфігурація не зберігає жодного кешу: Gradle
і uv лише відновлюються, Maven і npm не кешуються (код, який запускає перевірка, усе ж може навмисно записати кеш
Actions; це відстежуване доопрацювання). Після підвищення версій задача `harness` (`contents: read`, ті самі правила
щодо облікових даних і кешів) звіряє хеш патча, застосовує його й запускає комбінації щонайбільше у трьох частинах
(`harness/freshness-shards.mjs`); невдала частина робить запуск червоним, а pull request — чернеткою. «Re-run failed jobs» повторює й `publish`, яка
перезаписує ваші коміти в `bot/catalog-freshness`. Задача `publish` (`contents: write`, `pull-requests: write`, checkout без
збережених облікових даних; create-pull-request отримує токен задачі) запускається лише тоді, коли каталоги змінилися.
Вона перевіряє обидва хеші й те, що артефакти містять лише очікувані файли. Вона також перевіряє, що патч лише
створює, змінює чи видаляє звичайні файли `.yaml`, `.json` і `.md` у `catalog/java`, `catalog/typescript`,
`catalog/python` і `catalog/csharp`, без сегмента шляху, що починається з крапки, і що він не більший за 5 МіБ, інакше падає. Потім вона
застосовує патч і відкриває або оновлює pull request. Задача `status-issue` (`issues: write`) перевіряє хеш звітів і
оновлює з них issue статусу. Жодна з них не запускає скриптів репозиторію й не встановлює пакетів. Хеші привʼязують ці
задачі до того, що `freshness` мала до своїх перевірок; межа безпеки — це список дозволених шляхів плюс ваше ревʼю
pull request. Новий файл каталогу іншого типу валить `publish`: спершу розширте список дозволених шляхів у workflow.
Крок, що запускає код репозиторію, змінюйте лише у `freshness` або `harness`, а його результати передавайте іншим задачам через
виходи задачі, використані в `env`, ніколи не підставляючи їх у скрипт.

**Python: оцінка часу збирання (план 9i).** Запустіть комбінації `py-*` з `HARNESS_PYTHON_PACKAGE_MANAGER=uv`, а
частину з них — з `poetry` і з `pip` (спершу прогрів для кожної пари комбінація — менеджер пакетів, потім вимірюваний
прогін; збережіть `timings.json` кожного прогону), далі `node harness/build-times.mjs --language python --timings
<файл> [--timings <файл> …]` і закомітьте `catalog/python/build-time.json`. На комбінаціях, виміряних і з uv, і з ними,
Poetry — це час uv плюс медіана різниці (цілі секунди), а pip — час uv, помножений на медіану відношення
(`PYTHON_MODELS` у `harness/python-build-time.mjs`, записано в `estimates` файлу); без такої пари для кожного команда
завершується з помилкою.

**C#: оцінка часу збирання (план 10i).** Запустіть комбінації `cs-*` кожного рівня складності; harness записує відновлення
пакетів, збирання і перший smoke-запуск. Далі `node harness/build-times.mjs --language csharp --timings <файл> [--timings
<файл> …]` і закомітьте `catalog/csharp/build-time.json`. Комбінація, виміряна кілька разів, рахується як медіана.

**Опції Python (план 9a).** Опція з `catalog/python/` має `artifacts: []` і перелічує свої пакети PyPI у `packages`
(`name`, нормалізована за PEP 503 — малі літери, `-`, точна `version` з PyPI, `dev: true` для групи залежностей `dev`,
інакше — `[project] dependencies`); згенерований `pyproject.toml` закріплює їх через `==`, за абеткою. `sourceUrls`
містить щонайменше сторінку `https://pypi.org/project/<name>/` кожного пакета. Версія Python — це `version` варіанта
опції кроку `build` (`"3.12"`, …), і кожен варіант `build` має `packageManager: "uv@x.y.z"`. `acceptPeers`,
`blockedScripts`, `allowedScripts` і `scripts` не використовуються, а `pinDependencies` і `loadedByName` відхилено
(їх використовує лише генератор TypeScript); `taggedRuns` називає маркери pytest (`docker`, `ai`,
`a11y`, …), тести яких звичайні запуски пропускають (плани 9c–9g). Інструмент без власних файлів (ruff,
mypy, pytest-html, allure-pytest) має `templates: []` і діє лише через блоки `{{#if has.<id>}}` у
`templates/python/core/pyproject.toml.hbs`. Код фреймворку лежить у `src/{{pkg}}/`. Новий або оновлений пакет може
потребувати запису в мапі `DISTRIBUTIONS` у `packages/generator/src/python/pyproject.ts` (його імена імпорту й
дистрибутиви, яких він потребує, — з його файла `RECORD` і `uv tree`): за нею пакет фреймворку й назва проєкту не
збігаються з жодним установленим дистрибутивом; мапу підтримують вручну.

**Python, план 9b.** Опція кроку `buildtool` має `packageManager: "poetry@x.y.z"` або `"pip@x.y[.z]"` (для них
дозволено й версію PEP 440 з двох частин) замість uv. Її команди, рядки CI і тексти беруться з таблиці в
`packages/generator/src/python/package-manager.ts`, тексти багатомодульної структури — з її записів `multi`, браузери —
з `browsers.ts`, а розкладка модулів — з `layout.ts`; шаблони не розгалужуються за назвою інструмента. Текст каталогу,
який показують README чи TUTORIAL (learn-текст кроку, summary опції), пишуть для uv; `catalogPhrases` цієї таблиці
переписують його uv-фрази для Poetry і pip, тож нова uv-фраза потребує запису там (інакше падає тест генератора).
Harness знаходить модулі багатомодульного проєкту за їхніми `pyproject.toml` і перевіряє, що кожен установлено на місці
(`modules: N in place`); комбінації multi — `py-uv-web-api-multi`, `py-poetry-gitlab-renames-multi` і
`py-pip-jenkins-teamcity-multi`.

**Python, виправлення плану 9b.** Python-шаблони: умови, від яких залежить набір імпортів згенерованого файлу,
обчислюються один раз у packages/generator/src/python/generate-py.ts (наприклад, py.conftestImports для кореневого
conftest.py), а шаблон лише читає прапорці. Такий прапорець покривайте тестом на всі комбінації опцій, від яких він
залежить. Тест має перевіряти і розташування імпортів (I001), і те, що кожне імпортоване ім'я використовується, а кожне
використане — імпортоване (F401/F821). Python-комбо харнеса: новий приклад-тест змінює очікувані кількості
(smokeTestsMin/Max, fullTestsMin/Max) усіх Python-комбо з прикладами; оновлюйте їх, а також підсумок smoke-прогону в
туторіалах, у тому самому коміті. Сторонні GitHub Actions без тегу мажорної версії (astral-sh/setup-uv) закріплюються
SHA коміту з коментарем `# vX.Y.Z` — і в згенерованому workflow, і в CI цього репозиторію. SHA оновлюється вручну разом
із версією: визначте його через `gh api repos/<owner>/<repo>/git/ref/tags/<tag>`, а анотований тег розіменуйте до
коміту.

**Python, план 9c.** Каталог Python отримує п'ять опцій API і крок Інші протоколи (order 7). Опції API: httpx (демо-тести
Requests на httpx), Pact (контракт споживача плюс перевірка провайдера), DeepDiff (порівняння всієї відповіді),
Schemathesis (property-based тести з опису OpenAPI) і openapi (закомічений клієнт openapi-python-client того самого
опису). Крок протоколів має GraphQL (gql), gRPC (grpcio), payload-и Protocol Buffers і Avro, Kafka (confluent-kafka),
RabbitMQ (pika), WebSocket (websockets, а в браузері — `route_web_socket` Playwright), SOAP (zeep), FHIR (fhir.resources)
і маніфести HLS/DASH (m3u8, mpegdash). Кожен протокол приносить клієнт і приклад тесту проти stub-сервера в процесі тестів.
Тести Kafka і RabbitMQ запускаються в контейнерах Docker і мають тег `docker`; тести Schemathesis мають тег `property`,
який CI запускає разом із повним набором. CI перевіряє, що закомічений клієнт OpenAPI відповідає своєму опису
(`regenerate.py --check`). Клієнт SOAP відхиляє DTD, зовнішні сутності й локальні імпорти. Хелпери FHIR перевіряють id
ресурсів, а хелпер DASH розгортає шаблони сегментів за номером до межі `max_segments`.

**Python, план 9d.** Крок `db` (order 8) кладе код у `src/<pkg>/db` і `tests/db`, які multi розділяє на модулі
`<project>-db` і `<project>-db-tests`. Кожен PyPI-пакет опції db має `dev: true`; приховані супутники
`testcontainers-<db>` додають потрібний extra (`testcontainers[postgres]` тощо), а `extras` дозволені лише в
Python-каталозі. Опція Testcontainers декларує `taggedRuns: [docker]`, її тести викликають `require_docker()` спільного
помічника, а combo, що її обирає, задає `"expect": { "docker": true }`. З `HARNESS_DOCKER=1` harness ще запускає
`pytest -m docker` (щонайменше один тест, коли приклади ввімкнено) і перевіряє, що жоден docker-тест не потрапив у
smoke чи full; образи Oracle і SQL Server — близько 1 ГБ кожен. Сім combos `py-db-*` покривають uv, pip і Poetry, single
і multi, з Testcontainers і без, а також pytest-xdist; `generate-python-db.test.ts` рендерить кожну базу з
Testcontainers і без.

**Python, план 9e.** Кожен пакет PyPI опції Python має `dev: true`, а `pyproject.toml` модуля перелічує лише сусідні
модулі. Згенерований код має проходити ruff і mypy strict: для пакета без типів додайте запис `[[tool.mypy.overrides]]`
(або `untyped_calls_exclude`) у `pyproject.toml.hbs` за умовою опції. Список, довжина якого росте з назвою пакета,
пишіть багаторядковим із кінцевою комою, щоб ruff зберіг цю форму. Тексти каталогу не називають версій інструментів:
CI-інструмент, що не є залежністю проєкту (trcli, allurectl, Allure 3), тримає версію в `versions` опції, а контрольну суму
чи мінімальну версію Node.js — у `packages/generator/src/python/tools.ts` (невідома версія зупиняє генерацію).
Комбінації 9e — `py-9e-*`, по одній TMS у кожній (крок tms — з одиничним вибором).

**Python, план 9f.** Harness запускає pyright, bandit, vulture і deptry, коли їх вибрано, з тієї самої таблиці команд,
що й генератор (`packages/generator/src/python/checks.ts`). Теговані запуски (`a11y`, `visual`, `perf`, `security`,
`docker`) harness не виконує: запускайте їх вручну через `pytest -m <тег>` (`HARNESS_DOCKER=1` додає запуск `docker`).
Тест, якому потрібен Docker, бере `require_docker` зі спільного `docker/docker_runtime.py` і оголошує тег `docker` у
`taggedRuns`. `except (A, B):` без `as` пишіть через іменований кортеж: Ruff форматує його інакше для Python 3.14 і
новіших. Комбінації 9f — `py-hardware-single`, `py-utilities-single`, `py-poetry-hardware-utilities-multi`,
`py-nonfunctional-quality-single`, `py-poetry-patterns-gitlab-multi`, `py-pip-nonfunctional-bitbucket-multi` і
`py-poetry-deptry-visual-single`.

**Python, план 9g (L1).** У Python-шаблонах `has.web` означає будь-який веб-рушій (Playwright, Selenium,
SeleniumBase), а `has.playwrightWeb` — лише Playwright: сторінки, фікстури, трейси Playwright і кроки
`playwright install` ідуть під `has.playwrightWeb`. Генератор виводить `py.browsers.webDriver` з пакета `selenium`, а
`py.browsers.playwrightWeb` — з веб-опції, що приносить `playwright`; тексти, які від них залежать (фраза про браузер
CI, версія опції з варіантами), переписують таблиці в `browsers.ts` і `generate-py.ts`, а не id опцій. Combos
`py-selenium-single`, `py-seleniumbase-poetry-multi` (з pytest-xdist) і `py-selenium-playwright-pip-multi` локально
запускаються з `BROWSER=edge` і `PW_CHANNEL=msedge`; `generate-python-web-engines.test.ts` покриває обидва рушії.

**Python, план 9g (L2).** AI-рушії дотримуються конвенції L1: `has.web` для них істинний, частини лише для
Playwright лишаються на `has.playwrightWeb`, а власні частини — на `has.stagehand` / `has.browserUse` (шаблони
`web-stagehand`, `web-browser-use`; тести в `tests/web/stagehand/` і `tests/web/browser_use/`). Їхні LLM-тести мають
маркер `ai` з `taggedRuns: [ai]`: harness лише збирає їх (`pytest -m ai --collect-only`), ніколи не запускає, і
CI-шаблони їх не запускають. Сесія Stagehand — синхронний фасад над асинхронним SDK на окремому потоці з власним event
loop (працює поруч із pytest-playwright); `close()` має лишатися ідемпотентним, а кожен `run()` — з тайм-аутом. Combos
`py-stagehand-single`, `py-browser-use-poetry-multi` і `py-stagehand-playwright-pip-single` локально запускаються з
`PW_CHANNEL=msedge`, `BROWSER=edge`, а на машинах із керованим Chrome/Edge — зі `STAGEHAND_BROWSER_PATH=<Chromium>`;
`generate-python-ai-engines.test.ts` покриває обидва рушії. Нові секретні поля `Settings` оголошуються як
`field(repr=False, compare=False)`; тести `ai` отримують `flaky(reruns=0)` і `timeout(AI_TEST_TIMEOUT)`, коли обрано ці плагіни;
опція python-dotenv має тримати версію, яку фіксує browser-use (це перевіряє vitest).

**Python, план 9h (M1).** Команди для контейнерів беруться з таблиці `py.pm.docker` у `package-manager.ts`
(встановлення, запуск і каталоги, якими має володіти pwuser), а не з id опцій. Python-harness не має перевірки
`container` (R-P296): після змін у `templates/python/infra-containers/**` або `infra-remote-playwright/**` згенеруйте
проєкт і вручну запустіть `docker compose run --rm tests` (smoke і повний прогін, з `PW_CHANNEL=msedge` у
`.env.<env>`), `docker compose up -d playwright` і прогін на хості з `PW_TEST_CONNECT_WS_ENDPOINT=ws://localhost:3000/`,
потім `docker compose --profile playwright down --rmi local -v`; перевірте uv, Poetry і pip. Правило для секретів: усе,
що тримає ключ хмари, повертає `ConnectOptions` (його `repr` показує лише endpoint без query і ключі опцій), а кожен
кадр функції, що тримає ключ або `os.environ`, ставить `__tracebackhide__ = True`; браузери під'єднуються лише
через `infra.connect()` (її використовує й перевизначена в conftest `launch_browser`); нова секретна змінна
додається до `SECRET_VARIABLES` або до виклику `redaction_hooks(...)` у conftest, а не другим
`pytest_runtest_makereport`; перевіряйте фальшивими ключами проти закритого порту і `pytest --tb=long --showlocals
--junitxml --html` на тестах, що падають: нуль збігів. Імпорти в шаблонах, довші за 120 колонок, проходять
через хелпер `pyImport`. Крок покривають combos `py-infrastructure-single` і `py-pip-podman-clouds-multi`, генератор —
`generate-python-infrastructure.test.ts`; хмарні тести зі справжніми ключами не запускаються ні в harness, ні в CI.

**Python, план 9h (M2).** Групи `auth` і `secrets` Python-кроку Infrastructure використовують прапорці шаблонів
`has.authClient` (будь-який постачальник ідентичності, через приховану опцію `auth-client`), `has.keycloak`,
`has.entraId`, `has.okta`, `has.auth0`, `has.genericOidc`, `has.hashicorpVault` і `has.awsSecretsManager`; у Python
немає `has.secretStore` (цей прапорець лише Java), тож «будь-яке сховище секретів» — це
`(or has.hashicorpVault has.awsSecretsManager)`. `generate-py.ts` переносить `auth/` і `secrets/` у core-модуль
multi-проєктів (`py.infraDirs`, таблиця шляхів README). Згенерований код не має показувати секрети у виводі pytest із
типовими параметрами, `--tb=long`, `--full-trace`, `--showlocals` і `--junitxml`: чисті помилки піднімаються поза
блоками `except` на межі бібліотеки, секретні поля мають `field(repr=False, compare=False)`, значення, які отримують
тести (токени), загортаються в `SecretText`, токени перевіряються як булеві значення чи числа з повідомленням. Кожна опція auth і
secrets тягне й `infra-base` (`infra/redact.py`, `SECRET_VARIABLES`), тож хук звіту маскує їхні змінні й без
віддаленого браузера; нова секретна змінна додається до `SECRET_VARIABLES` під рядком-коментарем `# <група>` (коментар тримає кортеж з
одним іменем на рядках для `ruff format`). Згенерований код чистий для Bandit і
Vulture: тестове значення отримує вузький `# nosec <id>  # <причина>` на своєму рядку, аргумент, якого вимагає
сигнатура, — `del <ім'я>  # <причина>`; без `skips` і без whitelist. Порти
контейнерів docker-запуску публікуються через `publish_port` з `docker_runtime.py` (127.0.0.1 з локальним
двигуном; так само Playwright-сервер). Smoke-тести працюють із заглушками OIDC, Vault і Stubber у тому ж процесі;
`pytest -m docker` і `pytest -m cloud` не запускаються ні в типовому запуску, ні в CI. Combos
`py-auth-keycloak-single`, `py-pip-auth-oidc-api-single` і `py-secrets-vault-aws-poetry-multi` локально запускаються з
`HARNESS_DOCKER=1` і `PW_CHANNEL=msedge`; `generate-python-infrastructure-auth.test.ts` покриває опції.

**Python, план 9h (Selenium Grid).** `selenium-grid` живе в `templates/python/infra-selenium-grid` і використовує
`docker-tests` (`docker_runtime.py`: виявлення Docker, `publish_port` на 127.0.0.1 з локальним двигуном). Тримайте
`GRID_IMAGE` (`config/selenium_grid.py.hbs`) і рядок `docker run` розділу README «Selenium Grid» на одному тегу, його
версію Grid рівною піну selenium у `selenium.yaml` і `seleniumbase.yaml` (інакше падає згенерований smoke-тест), а тег —
не молодшим за 3 доби UTC. `demo_sut` лишається лише на стандартній бібліотеці: docker-тест запускає його python3
образу Grid. Користувач і пароль Grid ніколи не потрапляють у помилки, repr, рядки логу чи локальні змінні
`pytest -l`. Combos `py-selenium-grid-single` і `py-seleniumbase-grid-poetry-multi` запускають Docker-перевірку з
`HARNESS_DOCKER=1`. `selenium-grid` тягне й `infra-base`: увесь `BROWSER_REMOTE_URL` входить до `SECRET_VARIABLES` і
маскується у звітах. `py-playwright-server-vault-single` (Playwright-сервер без хмари і лише Vault) тримає шляхи коду
з однією опцією під ruff, Bandit і Vulture. Частини постачальників ідентичності лише для Playwright (storage state,
сторінка застосунку-стабу) вмикайте за `has.playwrightWeb`, а не `has.web`: `py-selenium-auth-keycloak-single`
(Selenium з Keycloak і Auth0) ловить імпорт Playwright у проєкті без Playwright, а `py-seleniumbase-auth-entra-single`
(без опції API) — параметр, який від Vulture ховав би лише код опції API: параметр, який callback мусить приймати,
але не читає, позначайте підкресленням на початку (`_method`). Імпорти згенерованих пакетів пишіть через
`{{pyImport …}}`, який понад 120 символів бере їх у дужки (artifactId до 64 символів). З `allure-pytest` маскування
ще реєструє `AllureRedaction` у `allure_commons.plugin_manager` (`pytest_sessionstart = allure_redaction(SECRET_VARIABLES)`):
воно маскує модель результату до запису файлу і переписує текстові вкладення після нього. Його хуки ніколи не кидають виняток у pytest чи allure: збій
дає попередження (`RuntimeWarning`, лише ім'я файлу), а текстове вкладення, яке не вдалося переписати, видаляється
(fail closed); `tests/infra/test_redact.py` запускає pytest з `--alluredir` через `pytester` і ламає `os.replace`, щоб
перевірити обидва; `py-allure-rp-server-aws-keycloak-single` (Allure і ReportPortal із Playwright server, AWS і Keycloak, Bandit і
Vulture) запускає свій smoke-тест, що в allure-results немає секрету.

**Python, план 9h (axe-selenium).** `templates/python/nf-axe-selenium/vendor/axe-core/` містить `axe.min.js` і
`LICENSE` npm-пакета axe-core (копіюються з закінченнями рядків, нормалізованими до LF; в axe.min.js немає CR, тож він
лишається побайтовим, а `generate-python-axe-selenium.test.ts` перевіряє SHA-256; кореневі `.editorconfig` і
`.gitattributes` не чіпають `templates/**/vendor/**`) і `README.md.hbs` (походження). Оновлення axe-core: взяти обидва файли з тарболу нової версії
`latest` (не молодшої за 3 доби UTC), оновити `AXE_VERSION` і `AXE_SHA256` у `webdriver_a11y.py.hbs`, версію,
integrity і хеш у `vendor/axe-core/README.md.hbs`, `version`, `sourceUrls` і `verifiedAt` у
`catalog/python/options/nonfunctional/axe-selenium.yaml` і хеші в тесті. `templates/python/core/.editorconfig` і
`.gitattributes` тепер `.hbs` (блок `vendor/**` лише з axe-selenium). Прапорці CI: `ciInstallsBrowsers` (браузери
Playwright, `axe-playwright`) і `ciWebDriverA11y` (`axe-selenium` із запуском a11y: Chrome у nf-задачі GitLab,
Bitbucket і CircleCI, артефакт `latest_logs/` із SeleniumBase). Harness запускає `pytest -m a11y` Python-combo з
`"expect.a11y": true` і падає, якщо запуск не виконав жодного тесту. Combos: `py-selenium-axe-single`,
`py-seleniumbase-axe-poetry-multi`.

**C#, плани 10a–10c.** Опція `catalog/csharp/` має `artifacts: []` і перелічує свої NuGet-пакети в `nuget: [{ id,
version }]` свого варіанта, з точними id NuGet; `fb validate` відхиляє id зі списку заборонених у
`packages/engine/src/nuget.ts` (наприклад, FluentAssertions, Moq чи метапакет MSTest), а генератор відхиляє пакет
спільного фреймворку .NET і дві версії одного id. Генератор (`packages/generator/src/csharp/`) будує в коді `global.json`,
`Directory.Packages.props` (Central Package Management: один відсортований `PackageVersion` на id, посилання без версій),
`.csproj` і `.slnx`; решта береться з `templates/csharp/<folder>/`. Згенерований код має збиратися з `-warnaserror` і
проходити `dotnet format --verify-no-changes`: harness запускає обидва для кожної комбінації `cs-*`, потім аудит ліцензій
NuGet (`harness/nuget-licence-audit.mjs`: SPDX-вирази з дозволеного списку, файл ліцензії лише з SHA-256 відомого тексту
в `LICENCE_FILES`, URL ліцензії лише якщо `LICENCE_URLS` містить його для цієї версії пакета і, коли пакет постачає
текст, з його SHA-256, нативні бінарні файли лише такі, як перелічено в `NATIVE_FILES`), smoke-запуск
(`Category=Smoke`, з MSTest `TestCategory=Smoke`) і повний запуск,
лічені з JUnit XML. Новому пакету з файлом ліцензії потрібен його хеш там, після перевірки тексту. План 10b додає
структуру `multi` (аудит ліцензій для кожного тестового проєкту, результати Allure сумуються), xUnit.net v3, MSTest,
Selenium, .NET 11 (комбінаціям `cs-dotnet11-*` і `cs-selenium-mstest-single` потрібен SDK .NET 11) та інші CI- і
VCS-хости; план 10c — API-клієнти, протоколи і Polly (з `multi` їхні клієнти, хелпери, схеми і `.proto`-файли лежать у
бібліотеці фреймворку, тести — у тестових проєктах; їхні приклади беруть атрибути з `runner-attrs.ts` і
працюють з кожним раннером). Названі вище списки ліцензій лежать у
`packages/cli/src/nuget-licence.ts` (план 10i), їх спільно читають harness і бот. Стартери й пресети (план 10i) вмикають лише
безплатні опції без обмежувальної ліцензії. Пресет нової галузі отримує тексти інших мов і комбінацію
`cs-preset-<id>-single`; їх перевіряють `csharp-starters.test.ts`, `csharp-presets.test.ts`, `preset-wording.test.ts` і
`preset-promises.test.ts`. Локально запускайте комбінації з SDK .NET 10 і 11 (`dotnet` у PATH або
`HARNESS_DOTNET`) і встановленим браузером (`PW_CHANNEL=msedge`; ніколи `playwright install`); запуски у Firefox і WebKit
потребують CI або `HARNESS_PLAYWRIGHT_INSTALL=1`. `generate-csharp.test.ts`, `csharp-combo.test.ts` і
`nuget-licence-audit.test.ts` покривають генератор і допоміжні функції harness.

### 5. Ліцензія і ціна

- `license.spdx`: SPDX-вираз артефактів, які використовує згенерований проєкт (`Apache-2.0`, `MIT`, …;
  `LicenseRef-Proprietary-Service` для SaaS). Встановіть `restrictive: true` для ліцензій, що обмежують використання
  чи поширення (BUSL, FSL, …).
  Каталог C# застосовує одне правило до кожної опції (R-C118): комерційний хостований сервіс (SaaS, хмара) —
  `LicenseRef-Proprietary-Service`; сервер чи інструмент, який команда запускає сама, має власну ліцензію (Keycloak
  `Apache-2.0`, HashiCorp Vault `BUSL-1.1` з `restrictive: true`); без постачальника (generic OpenID Connect) —
  `NOASSERTION`. Примітка `note` називає ліцензії пакетів NuGet і контейнерних образів згенерованого проєкту, якщо вони
  відрізняються від `spdx`.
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

## Створення доменного пресета

Доменний пресет (`catalog/<language>/presets/<id>.yaml`, напр. `finance`) попередньо вибирає опції для галузі. Окрім
`id`, `order`, en/uk `title`, `summary` і `notes` (з них стають Domain notes у README) і `harnessCombo` (одна комбінація
на пресет, напр. `py-preset-finance-single`), він містить `recommends`: опції з en/uk `reason` (текст позначки), що
застосовуються в порядку списку.

- Рекомендацію вибрано наперед, лише якщо опція видима, її модель ціни не платна (`free` і `freemium` підходять
  обидві), вона не під обмежувальною ліцензією, доступна за поточного вибору, у її кроці з одиничним вибором ще нічого не
  вибрано і її додавання не робить вибір менш коректним; інакше вона лишається рекомендацією (лише позначка). Вибране
  користувачем ніколи не вилучається й не замінюється.
- `preselect: false`: рекомендовано, але ніколи не вибрано наперед.
- `unlessSelected: [ids]`: рекомендовано, але не вибрано наперед, коли вже вибрано одну з цих опцій, бо вона виконує ту
  саму роль (Python: `playwright-request`, якщо не вибрано `requests` чи `httpx`). Опції, які той самий пресет додав
  раніше, вважаються вибраними, тож ставте бажану опцію першою.
- Це відрізняється від `autoInclude` опції з `unlessSelected`: `autoInclude` перевіряється під час кожного resolve і
  автоматично додає супутню опцію, а пресет перевіряє `unlessSelected` один раз, коли його застосовано (майстер
  застосовує його знову після стартера), і користувач усе одно може вибрати опцію.

## Додавання мови

Сьогодні мов чотири — Java, TypeScript (план 7a), Python (план 9a) і C# (план 10a); наступна пройде ті самі кроки. Рушій не знає жодного
id опції, тож мова — це переважно дані й один модуль генератора.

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
   обирає спосіб запуску за мовою комбінації (`runNodeCombo` для TypeScript, `runPythonCombo` для Python, `runCsharpCombo` для C#). Кожна опція,
   яку можна вибрати, має бути в якійсь комбінації своєї мови.
6. **Пакет застосунку.** Майстер сам пакує кожну теку `catalog/*` і `templates/*`
   (`packages/app/vite/catalogs.ts`: каталог кожної мови — окремий JSON-файл, який майстер завантажує, коли цю мову
   вибрано; `packages/app/src/data/template-bundle.ts`: шаблони); перевірте перемикач мови, завантаження ZIP
   (`npm run app:e2e`) і тест паритету ZIP, який порівнює ZIP браузера з ZIP CLI для кожної комбінації.
7. **Документація й перевірки.** `npm test`, `npm run typecheck`, `npm run catalog:validate` (усі каталоги), нові
   комбінації через harness і доказ байтової ідентичності інших мов: згенеруйте кожну комбінацію Java і TypeScript до
   й після за допомогою `node harness/generate-all.mjs <dir>` і порівняйте
   `node harness/compare-trees.mjs <before> <after>`.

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

`npm run harness:upgrade` запускає й Python-випадки `py-single`, `py-multi`, `py-add-option` і `py-conflict`
(план 9i; три з них стартують з коміту main cb73d89): їм потрібні uv (`HARNESS_UV` або `PATH`) і Python 3.14, яким
керує uv; вони перевіряють, що `uv.lock` / `poetry.lock` лишаються байт у байт тими самими і що нотатка `- Lockfile:`
в `UPGRADE.md` називає команду оновлення, потім пишуть lock-файл, встановлюють залежності й запускають `pytest -m smoke`.
Новий коміт `from` випадку має бути комітом першого батька (first-parent) main.

C#-випадки `cs-single`, `cs-multi`, `cs-add-option` і `cs-conflict` (план 10i) потребують SDK .NET 10. Вони перевіряють, що
`fb upgrade` зливає `Directory.Packages.props` і файли `.csproj` за пакетами, зберігає власний пакет команди й ніколи не
змінює `packages.lock.json`, а лише називає `dotnet restore --force-evaluate`.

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
пресети. Звичайний CI (`ci.yml`) запускає модульні тести, тести вебзастосунку й harness на Linux і Windows.
У `main` і в ручному запуску це повний harness (на кожній ОС трьома частинами, `HARNESS_SHARD`; план 10a). Для pull
request задача `plan` (`harness/plan-combos.mjs`) обирає комбінації: усі, якщо зміна зачіпає harness, workflow,
engine, CLI, файл, який harness читає напряму (`package.json`, lock-файл, кілька файлів каталогу), невідомий їй шлях
або якщо pull request спрямований не в `main`; жодної для документації, майстра й тестів пакетів; інакше ті, що нові,
мають змінений JSON або чий згенерований проєкт відрізняється від базового коміту, і всі, щойно таких понад половину.
Задача `ci-ok` підсумовує запуск. Комбінація з позначкою `FLAKY` спершу впала, а з повторної спроби пройшла: запуск
лишається зеленим, але перед злиттям перегляньте попередження й артефакт `harness-results-<os>-<shard>`.
Повний запуск на гілці — вручну: `gh workflow run ci.yml --ref <гілка>`.
