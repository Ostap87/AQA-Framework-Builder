# Як долучитися до AQA-Framework-Builder

English: [CONTRIBUTING.md](CONTRIBUTING.md).

Дякуємо за допомогу! Найчастіше внесок — це новий інструмент у каталозі або оновлення наявного. Каталог — це дані:
кожен інструмент, який пропонує майстер, — один YAML-файл у `catalog/java/`, а рушій, генератор і вебзастосунок
читають його, не знаючи жодного інструмента на ім'я. Цей посібник показує, як безпечно змінювати ці дані; перевірка
pull request (`fb validate`) підкаже файл і рядок того, чого ще бракує.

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
