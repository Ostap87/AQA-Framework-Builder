# Перевірка каталогу G9 — зведення (2026-12-03)

## Як перевіряли
- 5 агентів паралельно, лише першоджерела: Maven Central (`repo1.maven.org` → `maven-metadata.xml`; індекс `search.maven.org` застарів і не використовувався), GitHub releases / README / changelog, офіційна документація та сторінки цін.
- Незалежний рецензент вибірково перевірив 20 найвпливовіших висновків: **18 підтверджено, 2 — частково, хибних немає** (див. [review.md](verification/review.md)).

## Детальні таблиці
| Частина | Кроки | Файл |
|---|---|---|
| 1 | 1–4: Java, раннери, BDD, Web UI | [part-1-steps-1-4.md](verification/part-1-steps-1-4.md) |
| 2 | 5–7: Mobile, API/JSON, протоколи | [part-2-steps-5-7.md](verification/part-2-steps-5-7.md) |
| 3 | 8–12: БД, assertions, дані, конфіг/DI, логування | [part-3-steps-8-12.md](verification/part-3-steps-8-12.md) |
| 4 | 13–14: звіти, TMS, утиліти | [part-4-steps-13-14.md](verification/part-4-steps-13-14.md) |
| 5 | 15, 17–19: нефункціональне, CI, інфраструктура, домени | [part-5-steps-15-19.md](verification/part-5-steps-15-19.md) |
| — | Рецензія | [review.md](verification/review.md) |

## Уточнення рецензента
- java-client 10.x: мінімальний Selenium залежить від мінорної версії — 10.0.0 → 4.35, 10.1.0 → 4.40, 10.1.1 → 4.42.
- jPOS 3.0.2 скомпільовано під Java 24 (байткод 68); 3.0.0 — під Java 22.
- Між Appium 2.x і 4.x існує лінія 3.x.
- Цифра Azul «~18 % на JDK 25» знайдена лише у вторинному джерелі (InfoWorld).

Зміни до рішень — у [decisions.md](decisions.md), розділ «Результати G9».

## План 3b2: API + JSON (повторна перевірка 2026-12-04)

Джерело: Maven Central (`maven-metadata.xml`, POM), README і changelog проєктів; докладно — у розділі «Повторна перевірка (2026-12-04, план 3b2: API + JSON)» у [decisions.md](decisions.md).

| Опція | Версія в каталозі | Перевірено |
|---|---|---|
| `jackson2` | 2.21.9 (LTS) | `com.fasterxml.jackson.core:jackson-databind`; конфліктує з `jackson3`, `gson` |
| `jackson3` | 3.1.9 (LTS, за замовчуванням); 3.3.0 (non-LTS) — новіша | `tools.jackson.core:jackson-databind`, анотації `com.fasterxml.jackson.core` 2.21; Java 17 |
| `gson` | 2.15.0, deprecated | README: «Gson is currently in maintenance mode» |
| `java-httpclient` | JDK 11+ | артефакту немає |
| `okhttp` | 4.12.0 | 5.x у Maven потребує `okhttp-jvm`; Retrofit 3.0.0 залежить від `okhttp` 4.12.0 |
| `retrofit` | 3.0.0, 2.12.0 | `converter-jackson` (Jackson 2) або `converter-gson`; конвертера для Jackson 3 немає |
| `playwright-api` | 1.66.0 (з опції `playwright`) (1.66.0 — пункт 31, перевірка 2026-12-17) | `APIRequestContext`, окремого артефакту немає |
| `karate` | 2.1.4 | `io.karatelabs:karate-junit6`; Java 21+; JUnit `provided`; MIT, платні плагіни → freemium |
| `json-schema-validator` | за версією REST Assured | `rest-assured-bom`; 7.0.0 приносить Jackson 3 (networknt 3.0.9) |
| `jsonunit` | 6.4.1 | `json-unit-assertj`; Java 17; потрібна одна JSON-бібліотека |
| `pact` | 4.7.7 | `au.com.dius.pact.consumer:junit5`; лише JUnit 5; Groovy 4.0.33, Kotlin 2.3.21, netty 4.2.19.Final |
| `rest-assured` | 6.3.0 / 7.0.0 / 5.5.7 | кожен варіант додає `rest-assured-bom`; 5.5.7 — `requiresAnyOf [jackson2, gson]` |

## План 3c: Database (повторна перевірка 2026-12-05)

Джерело: Maven Central (`maven-metadata.xml`, POM, байткод jar), GitHub і документація проєктів; докладно — у розділі «Повторна перевірка (2026-12-05, план 3c: Database)» у [decisions.md](decisions.md) і в `docs/research/2026-12-05-plan-3c-db-versions.md`.

| Опція | Версія в каталозі | Перевірено |
|---|---|---|
| `jdbc` | JDK | артефакту немає; `java.sql` і HikariCP |
| `spring-jdbc` | 7.1.0 | `org.springframework:spring-jdbc`; Java 17; 6.2.x без OSS-підтримки з червня 2026 |
| `jdbi` | 3.55.0 | `org.jdbi:jdbi3-core`; Java 17 |
| `mybatis` | 3.6.0 | `org.mybatis:mybatis`; залежностей немає |
| `hibernate` | 7.4.17.Final; 6.6.59.Final — попередня | `hibernate-core`; 7.4 Apache-2.0, 6.6 LGPL-2.1; 8.0.0.CR1/CR2 на Central, не пропонуються |
| `hikaricp` | 7.1.0 (прихована) | `com.zaxxer:HikariCP`; slf4j-api 2.0.17 |
| `postgresql` | 42.7.15 | `org.postgresql:postgresql` |
| `mysql` | 26.10.0; 9.7.0 — попередня | `com.mysql:mysql-connector-j`; GPL-2.0-only WITH Universal-FOSS-exception-1.0, обмежувальна |
| `mariadb` | 4.0.0; 3.5.11 — попередня | `mariadb-java-client`; LGPL-2.1-or-later; 4.0.0 — Java 17 |
| `oracle` | 23.26.4.0.0 | `ojdbc17`; Oracle Free Distribution, Hosting, and Use Terms and Conditions v1.0 (license.txt у jar; POM — FUTC), обмежувальна. Перевірено 2026-12-23 на jar із Central (SHA-1 `95a35a3f4617ec69b738ae39b6975ed12af06c24`, як `.jar.sha1`): `META-INF/license.txt` — 6551 байт, SHA-256 `6e2b82bc4990f8dfc8b4c64a802b6c89262e035aefc79672563db36d19b8a839`, починається словами «Your use of this Program is governed by the Oracle Free Distribution, Hosting, and Use Terms and Conditions set forth below» і закінчується «Last updated:  28 June 2022» |
| `mssql` | 13.6.3.jre11 | `mssql-jdbc`; `<release>` метаданих — `14.1.0.jre11-preview`, не використовується |
| `sqlite` | 3.54.1.0 | `org.xerial:sqlite-jdbc`; у процесі |
| `h2` | 2.4.240; 2.5.252 — новіша | `com.h2database:h2`; 2.4.240 — версія, з якою тестується Hibernate 7.4 |
| `mongodb` | 5.16.0 | `mongodb-driver-sync` |
| `jedis` | 8.1.0; 7.5.3 — попередня | `redis.clients:jedis`; 8 — `RedisClient`, 7.5.3 — `JedisPooled` |
| `lettuce` | 7.9.0.RELEASE; 6.9.0.RELEASE — попередня | `lettuce-core`; `<release>` метаданих — `8.0.0.BETA2`, не використовується |
| `testcontainers` | 2.0.5; 1.21.4 — попередня | `testcontainers-bom` і по модулю на драйвер (у 1.x без префікса `testcontainers-`); Redis — `GenericContainer` |
| `flyway` | 13.13.0; 12.11.0 — попередня | `flyway-core` і приховані модулі БД; community — Apache-2.0 |
| `liquibase` | 5.0.4; 4.33.0 — попередня | `liquibase-core`; 5.x — FSL-1.1-ALv2, обмежувальна; 4.33.0 — Apache-2.0 |
| `flyway-postgresql`, `flyway-mysql`, `flyway-sqlserver`, `flyway-oracle` | як у `flyway` (приховані) | `flyway-database-postgresql`, `flyway-mysql` (MySQL і MariaDB), `flyway-sqlserver`, `flyway-database-oracle`; мітки варіантів дзеркалять `flyway` |
| `testcontainers-postgresql`, `-mysql`, `-mariadb`, `-oracle`, `-mssql`, `-mongodb` | як у `testcontainers` (приховані) | `testcontainers-postgresql`, `-mysql`, `-mariadb`, `-oracle-free`, `-mssqlserver`, `-mongodb` (2.x; у 1.x без префікса `testcontainers-`); додаються лише в `db-tests` |

## План 3c2: тестові дані, конфігурація та DI (повторна перевірка 2026-12-05)

Джерело: Maven Central (`maven-metadata.xml`, POM, байткод jar, дерева залежностей), GitHub і документація проєктів; докладно — у розділі «Повторна перевірка (2026-12-05, план 3c2: тестові дані, конфігурація, DI)» у [decisions.md](decisions.md) і в `docs/research/2026-12-05-plan-3c2-versions.md`.

| Опція | Версія в каталозі | Перевірено |
|---|---|---|
| `datafaker` | 2.7.0; 3.0.0 — новіша | `net.datafaker:datafaker`; Java 17; Apache-2.0; шаблони використовують лише API, спільний для обох ліній; за замовчуванням |
| `instancio` | 6.2.2 (JUnit 6 і TestNG); 5.6.0 (JUnit 5) | `instancio-core`, плюс `instancio-junit` лише для варіантів JUnit; модуля TestNG немає |
| `easy-random` | 6.0.1 | `org.jeasy:easy-random`; MIT; Java 17; приносить Datafaker 2.7.0 і slf4j-api 2.0.18; README: «maintenance mode» |
| `data-json` | без власного артефакту | автододає `jackson2`, якщо не вибрано `jackson3` чи `gson`; за замовчуванням |
| `data-yaml` | без власного артефакту | автододає `jackson2`, якщо не вибрано `jackson3` чи `gson` (конфліктує з `gson`), і приховану `jackson2-yaml` / `jackson3-yaml` |
| `jackson2-yaml` (прихована) | 2.21.9 (за `jackson2`) | `com.fasterxml.jackson.dataformat:jackson-dataformat-yaml`; приносить snakeyaml 2.5 |
| `jackson3-yaml` (прихована) | 3.1.9; 3.3.0 — новіша (за `jackson3`) | `tools.jackson.dataformat:jackson-dataformat-yaml`; приносить snakeyaml-engine 3.0.1 |
| `data-csv` | 1.14.1 | `org.apache.commons:commons-csv`; приносить commons-io 2.20.0 і commons-codec 1.19.0 |
| `data-excel` | 5.5.1; 6.0.0 — новіша | `org.apache.poi:poi-ooxml`; 6.0.0 — Java 17; log4j-api, xmlbeans, commons-compress 1.28.0, commons-collections4, commons-io, commons-codec 1.23.0 |
| `dotenv` | 3.2.0 | `io.github.cdimascio:dotenv-java`; Java 11; без залежностей; за замовчуванням |
| `typesafe-config` | 1.4.10 | `com.typesafe:config`; без залежностей; Serenity 5.4.2 приносить 1.4.5 → закріплення 1.4.10 |
| `smallrye-config` | 4.3.0; 3.18.3 — попередня | `io.smallrye.config:smallrye-config`; Java 17; внутрішній конфлікт jboss-logging 3.6.0 / 3.6.3 → закріплення 3.6.3.Final |
| `owner` | 1.0.12, `deprecated` ⚠ | `org.aeonbits.owner:owner`; BSD-3-Clause; без релізу з 2020-06-06 |
| `spring-di` | 7.1.0 | `spring-context` і `spring-test`; лише JUnit 6 і TestNG; `SpringExtension` 7.x потребує Jupiter 6 |
| `guice` | 7.0.0, `deprecated` ⚠ | `com.google.inject:guice`; без релізу з 2023-05-12, репозиторій активний; приносить guava 31.0.1-jre → закріплення 33.8.0-jre |
| `picocontainer` | 2.16 (2.15.2 з JUnit 5 / Cucumber 7.34.9) | `org.picocontainer:picocontainer` через `cucumber-picocontainer`; BSD-3-Clause; автододається з BDD |
| `cucumber-picocontainer`, `cucumber-spring`, `cucumber-guice` (приховані) | за `cucumber-bom`: 8.1.0 / 7.34.9; з Serenity 8.0.4 | `io.cucumber:<id>`, scope test; `cucumber-spring` і `cucumber-guice` не приносять Spring і Guice |

Закріплення збіжності (`managedOnly`): slf4j-api 2.0.20, snakeyaml 2.7, datafaker 2.7.0, jboss-logging 3.6.3.Final, `com.typesafe:config` 1.4.10, guava 33.8.0-jre, commons-logging 1.3.5; commons-codec піднято до 1.23.0.

## План 3d: assertions, логування, звіти, повтори (повторна перевірка 2026-12-05)

Джерело: Maven Central (`maven-metadata.xml`, POM, байткод jar, дерева залежностей), реєстр npm, GitHub і документація проєктів; докладно — у розділі «Повторна перевірка (2026-12-05, план 3d: assertions, логування, звіти, повтори)» у [decisions.md](decisions.md) і в `docs/research/2026-12-05-plan-3d-versions.md`.

| Опція | Версія в каталозі | Перевірено |
|---|---|---|
| `truth` | 1.4.5 | `com.google.truth:truth`, scope `test`; Java 8; Apache-2.0; приносить `junit:junit` 4.13.2, guava 33.4.3-android, error_prone_annotations 2.41.0; закріплення guava 33.8.0-jre і error_prone_annotations 2.53.0; `Expect` — правило JUnit 4 |
| `slf4j-logback` | без змін (Logback 1.6.8, slf4j-api 2.0.20) | повторно перевірено; додано `log.level`, файл логу на тест і `TestLog` |
| `log4j2` | 2.26.1; 2.25.6 (LTS) — попередня | `log4j-bom` (імпорт), `log4j-slf4j2-impl`, `log4j-core` (`bomManaged`), slf4j-api 2.0.20; Java 8; Apache-2.0; Log4j 3 (alpha/beta) і 1.x не пропонуються |
| `junit-pioneer` | 2.3.0 | `org.junit-pioneer:junit-pioneer`; лише JUnit 5; Java 11; EPL-2.0; 3.0.0-RC1 (JUnit 6) — пре-реліз, не пропонується |
| `testng-retry` | 7.12.0 (версія TestNG), без артефактів | згенерований `RetryAnalyzer extends RetryAnalyzerCount`; лише TestNG |
| `surefire-rerun` | 3.6.1 (версія Surefire), без артефактів | `rerunFailingTestsCount` 2 у `pluginManagement`; документація: JUnit 4, JUnit 5, TestNG; BDD — ⚠ |
| `allure` («Allure Report 2») | адаптери 3.1.1 (JUnit 6, TestNG), 2.35.6 (JUnit 5); `allure-maven` 3.2.0 з `reportVersion` **2.46.2** | `allure-maven` 3.x без `reportVersion` будує Allure 3, тому Allure 2 закріплено; Allure Java 3.2.0 (2026-12-04) не взято (R-P1) |
| `allure3` | 3.33.0 | npm `allure` 3.33.0; Node.js ≥ 22.18 (завантажує `allure-maven` у `.allure/`); Apache-2.0; вимагає `allure`; генерацію звіту (`allure:report`) не запускали ні локально, ні в CI; потрібен ручний запуск користувачем |
| `reportportal` | 5.5.8 (JUnit 5, JUnit 6 ⚠); 5.6.8 (TestNG) | `com.epam.reportportal:agent-java-junit5` / `agent-java-testng`; Java 11; Apache-2.0; `agent-java-junit6` не існує; `rp.enable=false` за замовчуванням |
| `reportportal-logback`, `reportportal-log4j` (приховані) | 5.4.0 | `com.epam.reportportal:logger-java-logback` / `logger-java-log4j`, scope `test`; поріг Java не виміряно |
| `extentreports` | 5.1.2, `deprecated` ⚠ | `com.aventstack:extentreports`; Java 11; Apache-2.0; закріплення lombok 1.18.48 (бо 1.18.26 у POM) і gson 2.15.0 |
| `chaintest` | 1.0.12, `deprecated` ⚠ | `chaintest-junit5` (JUnit 5) / `chaintest-testng` (TestNG); без релізу з 2025-03-28; `logback-classic` оголошує лише `chaintest-junit5`; ядро приносить Azure Storage і AWS S3 (≈ 100 артефактів, `test`) |
| `aspectj`, `allure-cucumber` | без змін | повторно перевірено у складі `allure` |
| `lombok`, `gson` (закріплення) | 1.18.48; 2.15.0 | лише `managedOnly` в `extentreports` |

Закріплення (`managedOnly`) у плані 3d: lombok 1.18.48 і gson 2.15.0 (`extentreports`); guava 33.8.0-jre і error_prone_annotations 2.53.0 (`truth`, скопійовано з наявних).

## План 3d2: утиліти (повторна перевірка 2026-12-06)

Джерело: Maven Central (`maven-metadata.xml`, POM, байткод jar, дерева залежностей), GitHub і документація проєктів; докладно — у розділі «Повторна перевірка (2026-12-06, план 3d2: утиліти)» у [decisions.md](decisions.md) і в `docs/research/2026-12-06-plan-3d2-utilities-versions.md`.

| Опція | Версія в каталозі | Перевірено |
|---|---|---|
| `lombok` | 1.18.48 | `org.projectlombok:lombok`; MIT; шлях процесора + compile; JDK 21 від 1.18.30, JDK 25 від 1.18.40; за замовчуванням |
| `mapstruct` | 1.6.3; 1.7.0 лише бета | `mapstruct` + `mapstruct-processor`; Apache-2.0; Java 25 не задокументовано (⚠); з Lombok — `lombok-mapstruct-binding` 0.2.0 |
| `manifold` | 2026.1.16 | `manifold-ext-rt` + `manifold-ext` (процесор); Apache-2.0; Java 8–27 за документацією |
| `commons-lang3` | 3.22.0 | `org.apache.commons:commons-lang3`; Apache-2.0; за замовчуванням |
| `commons-io` | 2.22.0 | `commons-io:commons-io`; Apache-2.0 |
| `commons-text` | 1.15.0 | `org.apache.commons:commons-text`; закріплення commons-lang3 3.22.0 (приносить 3.20.0) |
| `guava` | 33.8.0-jre | `com.google.guava:guava`; закріплення error_prone_annotations 2.53.0 |
| `awaitility` | 4.4.0 | `org.awaitility:awaitility`, scope `test`; Apache-2.0; за замовчуванням |
| `reflections` | 0.10.2, `deprecated` ⚠ | `org.reflections:reflections`; WTFPL / Apache-2.0; реліз 2021-10-25, останній коміт 2023-06-15 |
| `classgraph` | 5.0.2 (Java 17, 21); 6.0.2 (Java 25) | `io.github.classgraph:classgraph`; MIT; 6.x — байткод 25, 5.x — 17; 6.0.3 / 5.0.3 (2026-12-04) утримано |
| `pdfbox` | 3.0.8 | `org.apache.pdfbox:pdfbox`; Apache-2.0; закріплення commons-logging 1.4.0 |
| `jsoup` | 1.24.1 | `org.jsoup:jsoup`; MIT |
| `aws-sdk` | BOM 2.59.16 | `software.amazon.awssdk:bom` + `s3`; Apache-2.0; 2.60.0 (2026-12-04) утримано; v1 не пропонується; закріплення httpclient5, httpcore5, httpcore5-h2, slf4j-api |
| `azure-sdk` | BOM 1.3.10 (storage-blob 12.37.2) | `com.azure:azure-sdk-bom` + `azure-storage-blob`; MIT; імпорт `jackson-bom` 2.21.9 і `netty-bom` 4.2.19.Final; закріплення jspecify, slf4j-api |
| `google-cloud` | libraries-bom 26.94.0 | `com.google.cloud:libraries-bom` + `google-cloud-storage`; Apache-2.0; 26.95.0 (2026-12-05) утримано; імпорт `jackson-bom` 2.21.9 першим, `opentelemetry-bom` 1.68.0; закріплення commons-codec 1.23.0 |
| `minio` | 9.0.4 | `io.minio:minio`; Apache-2.0; імпорт `jackson-bom`; закріплення commons-codec, commons-io, commons-lang3, guava, error_prone_annotations, kotlin-stdlib 2.3.21, annotations 26.1.0, Bouncy Castle 1.87 |
| `bouncy-castle` | 1.87 | `bcprov-jdk18on` + `bcpkix-jdk18on`; ліцензія Bouncy Castle (подібна до MIT, `spdx: MIT`) |
| `nimbus-jose-jwt` | 10.11 | `com.nimbusds:nimbus-jose-jwt`; Apache-2.0; Java 8 |
| `angus-mail` | 2.0.5 | `org.eclipse.angus:angus-mail` + `jakarta.mail-api` 2.1.5; EPL-2.0 / GPL-2.0 з Classpath / BSD-3-Clause; 2.1.0-M1 — пре-реліз; конфлікт із `greenmail` |
| `greenmail` | 2.1.16 | `com.icegreen:greenmail`, scope `test`; Apache-2.0; JUnit 6 не задокументовано (⚠); `greenmail-junit5` не береться (R-P8) |
| `hibernate-validator` | 9.2.0.Final | `org.hibernate.validator:hibernate-validator` + `org.glassfish.expressly:expressly` 6.0.0; Apache-2.0; Java 17 |
| `mockito` | 5.25.0 | `org.mockito:mockito-core`, scope `test`; MIT; Java 11, `-javaagent` на Java 21+; JUnit 6 не задокументовано (⚠, запуск із 6.1.3 пройшов) |
| `mockito-junit` (прихована) | 5.25.0 | `org.mockito:mockito-junit-jupiter`, scope `test`; лише JUnit 5 і JUnit 6; додається автоматично з `mockito` |
| `jsch` | 2.28.9 | `com.github.mwiede:jsch`; Revised BSD / ISC (`spdx: BSD-3-Clause`); `StrictHostKeyChecking` за замовчуванням `ask` (за кодом `JSch.java`) |
| `aspectj`, `data-excel` (Apache POI) | без змін (1.9.27; 6.0.0 / 5.5.1) | повторно перевірено; окремої опції POI немає |

Закріплення збіжності (`managedOnly`) у плані 3d2: нові — Bouncy Castle 1.87 (`minio`), `jackson-bom` 2.21.9, `netty-bom` 4.2.19.Final, `opentelemetry-bom` 1.68.0, kotlin-stdlib 2.3.21, annotations 26.1.0, jspecify 1.0.1, httpclient5 / httpcore5 / httpcore5-h2; наявні значення скопійовано (guava, error_prone_annotations, commons-lang3, commons-io, commons-codec, slf4j-api, lombok); підвищено commons-logging до 1.4.0 (`spring-di`, `spring-jdbc`) і jakarta.activation-api до 2.1.4 (варіант `previous` `hibernate`).

## План 3d3: TMS, патерни, AGENTS.md (повторна перевірка 2026-12-06)

Джерело: Maven Central (`maven-metadata.xml`, POM, jar), PyPI, GitHub і документація сервісів; докладно — у розділі «Повторна перевірка (2026-12-06, план 3d3: TMS, патерни, AGENTS.md)» у [decisions.md](decisions.md) і в `docs/research/2026-12-06-plan-3d3-tms.md`, `docs/research/2026-12-06-plan-3d3-patterns-agents-md.md`.

| Опція | Версія в каталозі | Перевірено |
|---|---|---|
| `qase` | 4.1.67 | `io.qase:qase-junit5-reporter` (JUnit 5/6), `io.qase:qase-testng-reporter`; scope `test`; Apache-2.0; реліз 2026-11-30; закріплення lombok 1.18.48 і `org.json:json` 20260814; не з Cucumber і Serenity |
| `xray` | 1.1.0 (JUnit 6); 0.12.0 (JUnit 5) | `app.getxray:xray-junit-extensions`; scope `test`; EPL-2.0; 1.1.0 — 2026-10-15; імпорт — Xray Cloud REST API v2, лише в CI (з 2026-12-25; раніше для Maven — `xray-maven-plugin` 0.11.3); TestNG не пропонується (`xray-testng-extensions` 0.5.0 приносить JUnit 4) |
| `zephyr-scale` | n/a | Zephyr Scale Cloud REST API `POST /v2/automations/executions/junit`; без артефактів; пропрієтарний сервіс |
| `testrail` | n/a | `trcli` 1.16.0 (PyPI, 2026-10-30; MPL-2.0), `actions/setup-python@v7` (v7.1.0); без артефактів |
| `allure-testops` | n/a | `allurectl` 2.24.3 (GitHub, 2026-11-19, `allurectl_linux_amd64`); потребує Allure Report 2; без артефактів |
| `page-factory` | n/a | `selenium-support` уже приходить із `selenium-java` 4.54.0 (POM); Apache-2.0; документація Selenium — legacy |
| `object-mother` | n/a | лише шаблони (`UserMother`); джерело патерну — martinfowler.com |
| `agents-md` | n/a | лише шаблони (`AGENTS.md`, `CLAUDE.md`); agents.md, code.claude.com/docs/en/memory; за замовчуванням |

## План 3d4: патерни за замовчуванням, Screenplay (повторна перевірка 2026-12-07)

Джерело: Maven Central (`maven-metadata.xml`, POM, jar — класи перевірено `javap`) і документація Serenity BDD; докладно — у розділі «Повторна перевірка (2026-12-07, план 3d4 …)» у [decisions.md](decisions.md). Патерни за замовчуванням (`LoginForm`, `UserBuilder`, `LoginSteps`) — лише шаблони, без артефактів.

| Опція | Версія в каталозі | Перевірено |
|---|---|---|
| `screenplay` | 5.4.2 | `net.serenity-bdd:serenity-screenplay`, `net.serenity-bdd:serenity-screenplay-webdriver`; scope `test`; Apache-2.0; реліз 2026-11-02, як `serenity-core`; POM залежать лише від `serenity-core` 5.4.2; версія успадковується від Serenity (`${serenity.version}` у документації); лише із Serenity BDD і Selenium |

## План 3e: VCS, Jenkins, якість коду (повторна перевірка 2026-12-06)

Джерело: Maven Central (`maven-metadata.xml`), центр оновлень Jenkins (`stable/latestCore.txt`), документація хостингів, Dependabot і Renovate; докладно — у розділі «Повторна перевірка (2026-12-06, план 3e: VCS, Jenkins, якість коду)» у [decisions.md](decisions.md) і в `docs/research/2026-12-06-plan-3e-vcs-ci-quality.md`.

| Опція | Версія в каталозі | Перевірено |
|---|---|---|
| `github`, `gitlab`, `bitbucket`, `azure-repos` | n/a | лише шаблони (шаблон PR/MR, `CODEOWNERS`); документація хостингів; `github` за замовчуванням |
| `jenkins` | 2.580.3 (LTS) | лише `Jenkinsfile` (declarative); MIT; запуском НЕ ПЕРЕВІРЕНО |
| `spotless` | 3.12.0 | `com.diffplug.spotless:spotless-maven-plugin` (2026-11-21); Apache-2.0; `plugin: true`; за замовчуванням |
| `checkstyle` | 14.5.0 (Java 21/25); 12.3.1 (Java 17) | `com.puppycrawl.tools:checkstyle` (14.5.0 — 2026-11-29; 13.0.0+ потребує Java 21); `maven-checkstyle-plugin` 3.6.0 (2025-10-31); LGPL-2.1-or-later |
| `pmd` | 7.30.0 | `pmd-core`, `pmd-java`, `pmd-javascript`, `pmd-jsp` (2026-11-27) замість 7.17.0 плагіна; `maven-pmd-plugin` 3.28.0 (2025-10-10); BSD-style |
| `spotbugs` | 4.10.5.0 | `com.github.spotbugs:spotbugs-maven-plugin` (2026-10-12; рушій 4.10.5); LGPL-2.1 |
| `dependabot` | n/a | `.github/dependabot.yml` (maven, github-actions з GitHub Actions); лише з GitHub |
| `renovate` | n/a | `renovate.json` (`config:recommended`); застосунок AGPL-3.0, генерується лише конфіг |

**Прогін R-P9 (2026-12-06):** до кожного з 105 комбо harness (90 на Java 21, 9 на Java 17, 6 на Java 25; JDK 21.0.12, 17.0.21.1, 25.0.5.1) додано Spotless, Checkstyle, PMD і SpotBugs, після чого виконано `mvnw -B verify -DskipTests -Denv=dev -fae` без послаблень: **105 PASS, 0 FAIL**. Знайдене першим прогоном виправлено в шаблонах і наборах правил (35 правил PMD і 13 шаблонів SpotBugs виключено з причиною в самих файлах).

## План 3e2: інші CI, Sonar, Azure Test Plans (повторна перевірка 2026-12-07)

Джерело: Maven Central (`maven-metadata.xml`), документація SonarScanner for Maven, GitLab CI/CD, Azure Pipelines, Bitbucket Pipelines, TeamCity Kotlin DSL і CircleCI, образи `cimg/openjdk`; докладно — у розділі «Повторна перевірка (2026-12-07, план 3e2 …)» у [decisions.md](decisions.md) і в `docs/research/2026-12-07-plan-3e2-ci-systems-sonar.md`.

| Опція | Версія в каталозі | Перевірено |
|---|---|---|
| `sonar` | 5.9.0.7382 | `org.sonarsource.scanner.maven:sonar-maven-plugin` (2026-11-16); LGPL-3.0; кореневий POM без executions; `mvnw sonar:help` у згенерованому проєкті |
| `gitlab-ci` | n/a | лише `.gitlab-ci.yml`; схема GitLab `ci.json` — VALID; лише з GitLab |
| `azure-pipelines` | n/a | лише `azure-pipelines.yml`; схема `service-schema.json` (azure-pipelines-vscode) — VALID (входи задач окремо); з Azure Repos, GitHub, Bitbucket |
| `bitbucket-pipelines` | n/a | лише `bitbucket-pipelines.yml`; схема Bitbucket Pipelines — VALID; лише з Bitbucket |
| `teamcity` | DSL 2026.3-dsl15 | лише `.teamcity/settings.kts` (`version = "2026.03"`); скомпільовано `teamcity-configs-maven-plugin:generate` (DSL вбудованих плагінів — заглушки); ціни НЕ ПЕРЕВІРЕНО |
| `circleci` | n/a | лише `.circleci/config.yml` (`version: 2.1`); схема circleci-yaml-language-server — VALID; з GitHub, Bitbucket, GitLab |
| `azure-test-plans` | n/a | задачі `PublishTestResults@2`, `AzureTestPlan@0` в `azure-pipelines.yml`; лише з Azure Pipelines; як `AzureTestPlan@0` викликає Maven — НЕ ПЕРЕВІРЕНО |

Жоден конвеєр не запускався на своєму сервісі.

## План 3f2: критерії порівняння й метрики GitHub (перевірка 2026-12-07)

Джерела критеріїв — у таблиці фактів плану `docs/superpowers/plans/2026-12-07-plan-3f2-comparison-starters-buildtime.md` і в самих опціях (`criteria.<id>.source`, `verifiedAt`). Кожне значення перевірено на сторінці свого джерела; там, де сайт документації недоступний (ReportPortal — 403, extentreports.com — немає відповіді), джерело — README у репозиторії GitHub.

| Крок | Критерії | Опції |
|---|---|---|
| `runner` | мінімальна Java, паралельне виконання | `junit6`, `junit5`, `testng` |
| `web` | вбудоване автоочікування, браузери | `playwright`, `selenide`, `selenium` |
| `reports` | потрібен сервер, результат | `allure`, `allure3`, `reportportal`, `extentreports`, `chaintest` |

Метрики GitHub (`catalog/java/metrics.json`, `fb metrics`, 2026-12-07): 96 репозиторіїв для 118 опцій, архівованих немає; перейменовані `lviggiano/owner`, `square/okhttp`, `square/retrofit` замінено новими назвами. Метрики не є частиною перевірки G9 (не впливають на вибір за замовчуванням) — це довідка в таблиці порівняння.

## План 4: бот свіжості каталогу (2026-12-06)

Ручна перевірка G9 (розділи вище) складається з трьох частин: поточні версії, сумісність і «найпоширеніше сьогодні» (G11). Бот `fb freshness` автоматизує **лише першу**: він читає ті самі першоджерела (`maven-metadata.xml` на `repo1.maven.org`; дата релізу — `Last-Modified` POM, а не індекс `search.maven.org`) і застосовує ті самі правила — без попередніх релізів, релізи віком 0–2 дні притримано (G11), лінія версії каталогу зберігається (`versionLine` для LTS-ліній, як Jackson 2.21). Сумісність бот перевіряє лише через ворота свого PR (typecheck, юніт-тести, повний harness на Linux); дерева залежностей, закріплення `managedOnly`, нові мажорні лінії, `versionHold` і текст опцій лишаються ручною частиною G9 — звіт бота перелічує їх як підказки для рецензента.

Коли PR бота зливається, `verifiedAt` змінених опцій означає «версію перевірено ботом, збірку — harness». Опції без змін дату не отримують, тож позначка C1 (> 90 днів) і далі вимагає ручної повторної перевірки.

Перший прогін (лише звіт, Maven Central, 2026-12-06): 156 груп версій, 3 оновлення (OkHttp 4.12.0 → 4.12.1, `netty-bom` 4.2.19.Final → 4.2.21.Final, `groovy-bom` 5.1.3 → 5.1.4), 4 закріплення до ручної перевірки (`httpcore5`/`httpcore5-h2` 5.4.4 → 5.5, `kotlin-stdlib`/`-jdk8` 2.3.21 → 2.5.0), 6 релізів притримано G11, нові лінії — Jackson 2.23, OkHttp 5.5.1, Groovy 6.0.1; помилок 0. Оновлення не застосовано (рішення R-P13 плану 4): перший щотижневий прогін workflow запропонує їх разом із harness.

## План 3e3: вибір браузера й матриця в CI (перевірка 2026-12-08)

Джерело: документація Playwright for Java (браузери, канал `msedge`), Selenium (Chrome, Firefox, Edge, Safari, Selenium Manager), Selenide, Serenity BDD і код serenity-core, документація матриць семи CI, образи `actions/runner-images` і `cimg/openjdk`; докладно — у розділі «Повторна перевірка (2026-12-08, план 3e3 …)» у [decisions.md](decisions.md) і в `docs/research/2026-12-08-plan-3e3-browser-matrix.md`. Новий крок «Браузери» (`browsers`, порядок 5); `catalogVersion` — `2026.12.14`.

| Опція | Версія в каталозі | Перевірено |
|---|---|---|
| `chrome` | n/a | Playwright — вбудований Chromium; Selenium/Selenide/Serenity — Chrome через Selenium Manager; браузер пропрієтарний (`LicenseRef-Proprietary`) |
| `firefox` | n/a | Playwright Firefox; Selenium Manager завантажує Firefox, якщо його немає (перевірено локально); MPL-2.0 |
| `edge` | n/a | Playwright — Chromium з каналом `msedge` (встановлений Microsoft Edge); Selenium `EdgeDriver`; Serenity потребує `browserName = "MicrosoftEdge"` (R-P9); пропрієтарний |
| `webkit` | n/a | лише Playwright (`conflictsWith [selenium, selenide]`); BSD-2-Clause |

Кожен браузер вимагає web-рушія (`fixStep: web`). Smoke з небазовим браузером пройшли локально для кожного рушія; жоден конвеєр із матрицею не запускався на своєму сервісі.

## План 3g: Mobile (Appium) (перевірка 2026-12-08)

Джерело: Maven Central (`maven-metadata.xml` і POM `io.appium:java-client`), README і changelog java-client, документація Appium (драйвери UiAutomator2 і XCUITest, вимоги Node), документація BrowserStack App Automate і Sauce Labs (`bstack:options`, `sauce:options`); докладно — у розділі «Повторна перевірка (2026-12-08, план 3g …)» у [decisions.md](decisions.md) і в `docs/research/2026-12-08-plan-3g-mobile-appium.md`. Новий крок «Mobile» (`mobile`, порядок 6); `catalogVersion` — `2026.12.15`.

| Опція | Версія в каталозі | Перевірено |
|---|---|---|
| `appium-android` | java-client 11.1.0 | Maven Central (опубліковано 2026-11-30, поза притримкою G11); потребує `selenium-api` [4.50.0, 5.0) — опція імпортує `selenium-bom` 4.54.0; `error_prone_annotations` 2.53.0 закріплено (`managedOnly`) для збіжності залежностей; Apache-2.0 |
| `appium-ios` | java-client 11.1.0 | те саме; XCUITest потребує macOS і Xcode (запуск не перевірявся) |
| `browserstack` | n/a | лише `bstack:options` (`userName`, `accessKey` зі змінних середовища); URL хаба App Automate — НЕ ПЕРЕВІРЕНО; платний |
| `sauce-labs` | n/a | лише `sauce:options` (`username`, `accessKey` зі змінних середовища); платний |

java-client 10.x більше не пропонується (R-P3 плану 3g): 11.0.0 змінив API. Сервер Appium 4 з java-client 11 — НЕ ПЕРЕВІРЕНО. Жодна сесія Appium не відкривалася: smoke перевіряє конфігурацію, capabilities і зв'язування екранів без пристрою.

## План 3h: Hardware / QAT (перевірка 2026-12-08)

Джерело: Maven Central (`maven-metadata.xml` і POM кожного артефакту; дата випуску — заголовок `Last-Modified` POM), репозиторії та документація j2mod, HiveMQ MQTT Client, Eclipse Milo і jSerialComm, сайт SNMP4J; докладно — у розділі «Повторна перевірка (2026-12-08, план 3h …)» у [decisions.md](decisions.md) і в `docs/research/2026-12-08-plan-3h-qat-hardware.md`. Новий крок «Hardware / QAT» (`hardware`, порядок 9); `catalogVersion` — `2026.12.16`.

| Опція | Версія в каталозі | Перевірено |
|---|---|---|
| `modbus-j2mod` | `com.ghgande:j2mod` 3.4.0 | Maven Central (2026-09-06); `slf4j-reload4j` виключено (`exclusions`), `slf4j-api` 2.0.20 закріплено; Apache-2.0 |
| `mqtt-hivemq` | `com.hivemq:hivemq-mqtt-client` 1.4.2 | Maven Central (2026-11-03); імпорт `netty-bom` 4.2.19.Final, `reactive-streams` 1.0.4 і `org.jetbrains:annotations` 26.1.0 закріплено; конфліктує з `aws-sdk` і `google-cloud`; Apache-2.0 |
| `opcua-milo` | `org.eclipse.milo:milo-sdk-client` і `milo-sdk-server` 1.1.8 | Maven Central (2026-10-06); `1.2.0-RC4` — передреліз (G11); імпорт `netty-bom` 4.2.19.Final, Bouncy Castle 1.87, `jspecify` 1.0.1, `slf4j-api` 2.0.20; конфліктує з `aws-sdk` і `google-cloud`; EPL-2.0 |
| `snmp-snmp4j` | `org.snmp4j:snmp4j` 3.13.2 | Maven Central (2026-11-02); репозиторію на GitHub немає (`scm` — `git@snmp.app:snmp4j.git`), тож метрик GitHub немає; Apache-2.0 |
| `serial-jserialcomm` | `com.fazecast:jSerialComm` 2.11.4 | Maven Central (2025-11-01); POM: «GNU Lesser GPL, Version 3» і Apache 2.0 — у каталозі `LGPL-3.0-only OR Apache-2.0` («only» чи «or later» — НЕ ПЕРЕВІРЕНО) |
| `scpi-socket` | n/a | згенерований код на `java.net.Socket`; порт 5025 — налаштовуване значення за замовчуванням (LXI — НЕ ПЕРЕВІРЕНО) |

Кожен протокол перевірено лише проти згенерованого симулятора в процесі (smoke на JDK 17, 21 і 25); справжнє залізо не підключалося. HiveMQ MQTT Client і Milo зібрано під Netty 4.1, у каталозі вони працюють на 4.2.19 — офіційна підтримка НЕ ПЕРЕВІРЕНО.

## План 3i: інші протоколи та формати (перевірка 2026-12-09)

Джерело: Maven Central (`maven-metadata.xml` і POM кожного артефакту), репозиторії та документація grpc-java, protobuf, `protobuf-maven-plugin` (ascopes), Apache Avro, Tyrus, Apache Kafka, RabbitMQ Java Client і Testcontainers; докладно — у розділі «Повторна перевірка (2026-12-09, план 3i …)» у [decisions.md](decisions.md) і в `docs/research/2026-12-09-plan-3i-protocols.md`. Новий крок «Інші протоколи» (`protocols`, порядок 8); `catalogVersion` — `2026.12.17`.

| Опція | Версія в каталозі | Перевірено |
|---|---|---|
| `graphql-rest-assured` | n/a | згенерований код на REST Assured і WireMock кроку API; потребує `rest-assured` |
| `soap-rest-assured` | n/a | згенерований код (REST Assured `XmlPath`, WireMock); потребує `rest-assured` |
| `grpc-java` | `io.grpc:grpc-bom` 1.86.0; `protoc-gen-grpc-java` 1.86.0 | Maven Central; додає `protobuf-java`; Guava 33.8.0-jre, `error_prone_annotations` 2.53.0, Gson 2.15.0 закріплено; конфліктує з `google-cloud` (з обох боків); Apache-2.0 |
| `protobuf-java` | `com.google.protobuf:protobuf-java`, `protobuf-java-util` 4.36.2; `io.github.ascopes:protobuf-maven-plugin` 5.1.13 | Maven Central; 4.37.x — лише RC (G11); `protoc` тієї ж версії, що й runtime; конфліктує з `google-cloud`; BSD-3-Clause |
| `avro` | `org.apache.avro:avro`, `avro-maven-plugin` 1.12.2 | Maven Central; commons-io 2.22.0, commons-codec 1.23.0, commons-lang3 3.22.0 закріплено; Apache-2.0 |
| `websocket-okhttp` | `com.squareup.okhttp3:okhttp` 4.12.0 | те саме закріплення, що в опції API `okhttp`; Apache-2.0 |
| `websocket-tyrus` | `org.glassfish.tyrus.bundles:tyrus-standalone-client` 2.2.2 | Maven Central; 2.3.0 — лише milestone (G11); EPL-2.0 OR GPL-2.0-with-classpath-exception |
| `playwright-websocket` | n/a | Playwright 1.66.0 кроку Web (`routeWebSocket` з 1.48); потребує `playwright` (1.66.0 — пункт 31, перевірка 2026-12-17) |
| `kafka-clients` | `org.apache.kafka:kafka-clients` 4.4.0; `org.testcontainers:testcontainers-kafka` 2.0.5 (test) | Maven Central; Apache-2.0 (Testcontainers — MIT) |
| `rabbitmq` | `com.rabbitmq:amqp-client` 5.38.0; `org.testcontainers:testcontainers-rabbitmq` 2.0.5 (test) | Maven Central; Netty виключено (блокувальний IO); Apache-2.0 OR GPL-2.0 OR MPL-2.0 |

Smoke кожної опції працює в процесі без Docker на JDK 17, 21 і 25. Тести брокерів у Testcontainers (`docker`) локально не запускалися — лише в CI на Linux з `HARNESS_DOCKER=1`; поєднання попереднього варіанта Testcontainers (1.21.4) з модулями 2.0.5 перевірено лише на рівні POM (НЕ ПЕРЕВІРЕНО під час виконання).

## План 3j: нефункціональне тестування (перевірка 2026-12-09)

Джерело: Maven Central (`maven-metadata.xml`, POM і дескриптори плагінів `META-INF/maven/plugin.xml`), списки тегів Docker Hub і GHCR, GitHub REST API, документація axe-core Maven, Gatling, ZAP, Dependency-Check і Testcontainers; докладно — у розділі «Повторна перевірка (2026-12-09, план 3j …)» у [decisions.md](decisions.md) і в `docs/research/2026-12-09-plan-3j-non-functional.md`. Новий крок «Нефункціональне тестування» (`nonfunctional`, порядок 18); `catalogVersion` — `2026.12.18`.

| Опція | Версія в каталозі | Перевірено |
|---|---|---|
| `axe-selenium` | `com.deque.html.axe-core:selenium` 4.14.1 | Maven Central; Selenium і WebDriverManager виключено (беруться з кроку Web); jackson-bom 2.21.9, commons-io 2.22.0, commons-lang3 3.22.0 закріплено; потребує `selenium` або `selenide`; MPL-2.0 |
| `axe-playwright` | `com.deque.html.axe-core:playwright` 4.14.1 | Maven Central; Playwright виключено; ті самі закріплення плюс commons-codec 1.23.0 (commons-lang3 3.22.0 — через commons-compress 1.28.0 → 3.18.0 проти 3.21.0 у REST Assured); потребує `playwright`; MPL-2.0 |
| `visual-comparator` | n/a | згенерований код на JDK `ImageIO`; потребує веб-рушій |
| `gatling` | `io.gatling.highcharts:gatling-charts-highcharts` 3.16.1 (test); `io.gatling:gatling-maven-plugin` 4.22.4 | Maven Central; `error_prone_annotations` 2.53.0 і `slf4j-api` 2.0.20 закріплено; Netty 4.2.20 керується `netty-bom` 4.2.19.Final, коли його імпортує інша опція (R-P6); з Log4j 2 Logback Gatling виключено (`exclusions[].ifSelected`, R-P11); Apache-2.0 + ліцензія Gatling Highcharts (безкоштовний модуль звітів) |
| `zap` | `org.zaproxy:zap-clientapi` 1.17.0, `org.testcontainers:testcontainers` 2.0.5 (test); образ `zaproxy/zap-stable:2.17.1` | Maven Central, Docker Hub (2026-11-29); Apache-2.0 |
| `dependency-check` | `org.owasp:dependency-check-maven` 13.0.0 | Maven Central (2026-08-03); Java 11+ за дескриптором; Apache-2.0 |
| `toxiproxy` | `org.testcontainers:testcontainers-toxiproxy` 2.0.5 (test); образ `ghcr.io/shopify/toxiproxy:2.13.0` | Maven Central, GHCR (2026-10-14); Gson 2.15.0 і `slf4j-api` 2.0.20 закріплено; MIT (Toxiproxy, Testcontainers), Apache-2.0 (toxiproxy-java) |

A11y, візуальне порівняння й Gatling працюють проти демо-SUT без Docker на JDK 17, 21 і 25 (harness). ZAP і Toxiproxy локально не запускалися (немає Docker) — лише в CI на Linux з `HARNESS_DOCKER=1` (пройшли на `66fa2f3`). Dependency-Check проти NVD не запускався: harness проходить профіль `security` з `-Ddependency-check.skip=true` (НЕ ПЕРЕВІРЕНО). Applitools Eyes, Percy, JMeter DSL і `jmeter-maven-plugin` перевірено лише в дослідженні й відкладено (R-P1 плану 3j).

## План 3k: інфраструктура (перевірка 2026-12-10)

Джерело: Maven Central (`maven-metadata.xml`, POM), списки тегів Docker Hub, quay.io і MCR, документація постачальників і сторінки цін; докладно — у розділі «Повторна перевірка (2026-12-10, план 3k …)» у [decisions.md](decisions.md) і в `docs/research/2026-12-10-plan-3k-infrastructure.md`. Новий крок «Інфраструктура» (`infrastructure`, порядок 23); `catalogVersion` — `2026.12.19`.

| Опція | Версія в каталозі | Перевірено |
|---|---|---|
| `docker` | n/a; образи `eclipse-temurin:{17.0.21.1_2,21.0.13.1_2,25.0.5.1_2}-jdk-noble`, `mcr.microsoft.com/playwright:v1.66.0-noble` (1.66.0 — пункт 31, перевірка 2026-12-17), `selenium/standalone-{chrome,firefox,edge}` (грід 4.54.0-20261124) | Docker Hub, MCR; позначено в новому майстрі; конфліктує з `podman`; Apache-2.0 (Docker Engine), Temurin — GPL-2.0 with Classpath Exception |
| `podman` | n/a; ті самі образи | ті самі файли; лише Docker'ом (R-P10); Apache-2.0 |
| `selenium-grid` | `org.testcontainers:testcontainers` 2.0.5 (test); образи `selenium/hub:4.54.0-20261124`, `selenium/node-{chrome,firefox,edge}` | Maven Central, Docker Hub; `jackson-annotations` 2.21 і `slf4j-api` 2.0.20 закріплено; потребує `selenium` або `selenide`, конфліктує з `serenity`; Apache-2.0 |
| `playwright-server` | `org.testcontainers:testcontainers` 2.0.5 (test); образ `mcr.microsoft.com/playwright:v1.66.0-noble` (`run-server`) (1.66.0 — пункт 31, перевірка 2026-12-17) | Maven Central, MCR; ті самі закріплення; потребує `playwright`; Apache-2.0 |
| `browserstack-web`, `sauce-labs-web`, `testmu-ai-web` | n/a (можливості постачальника W3C) | документація постачальників; потребує `selenium` або `selenide`, конфліктує з `serenity` і між собою; пропрієтарні служби 💲 |
| `keycloak` | `org.testcontainers:testcontainers` 2.0.5 (test); образ `quay.io/keycloak/keycloak:26.8.2` | Maven Central, quay.io; ті самі закріплення; Apache-2.0 |
| `entra-id`, `okta`, `auth0`, `generic-oidc` | n/a (згенерований `AuthClient` на JDK `HttpClient`) | документація OIDC постачальників; один провайдер на проєкт; пропрієтарні служби / згенерований код |
| `hashicorp-vault` | `org.testcontainers:testcontainers` 2.0.5 (test); образ `hashicorp/vault:2.2.2` | Maven Central, Docker Hub; ті самі закріплення; конфліктує з `aws-secrets-manager`; BUSL-1.1 (Vault), згенерований клієнт |
| `aws-secrets-manager` | `software.amazon.awssdk:bom` + `secretsmanager` 2.59.16 | Maven Central (новіша 2.60.3 — утримано на лінії утиліти `aws-sdk`); httpclient5 5.6.5, httpcore5 / httpcore5-h2 5.4.4, `slf4j-api` 2.0.20 закріплено; конфліктує з `azure-sdk`, `google-cloud`, `mqtt-hivemq`, `opcua-milo` (Netty 4.1 проти 4.2); Apache-2.0 |

Служби compose за профілями: `apache/kafka:4.4.0`, `rabbitmq:4.4.1-management-alpine` (як у плані 3i), `sonarqube:26.12.0.136340-community` (LGPL-3.0). Smoke кожної опції працює проти заглушок у процесі без Docker на JDK 17, 21 і 25 (harness). Перевірки в Docker і збирання образу локально не запускалися (немає Docker) — лише в CI на Linux з `HARNESS_DOCKER=1`. Хмарні перевірки (`cloud`) проти справжніх акаунтів не запускалися — harness перевіряє лише їхній пропуск без облікових даних (НЕ ПЕРЕВІРЕНО). MockServer, Moon, Azure Playwright Workspaces, Azure Key Vault і ReportPortal у compose перевірено лише в дослідженні й відкладено (R-P1 плану 3k).

## План 3l: доменні пресети (перевірка 2026-12-10)

Джерело: Maven Central (`maven-metadata.xml`, POM), файли ліцензій і документація HAPI FHIR, Prowide, jPOS, dcm4che і Synthea; докладно — у розділі «Повторна перевірка (2026-12-10, план 3l …)» у [decisions.md](decisions.md) і в `docs/research/2026-12-10-plan-3l-domain-presets.md`. Десять пресетів галузей (`catalog/java/presets/*.yaml`) і нова група «Галузеві стандарти» кроку «Інші протоколи»; `catalogVersion` — `2026.12.20`.

| Опція | Версія в каталозі | Перевірено |
|---|---|---|
| `hapi-fhir` | `ca.uhn.hapi.fhir:hapi-fhir-base`, `hapi-fhir-structures-r4` 9.0.0 (без `hapi-fhir-bom`) | Maven Central (найновіший GA); виключено `okhttp-jvm`, `okio`, `jcl-over-slf4j`; закріплено Jackson 3 3.1.9, commons-io 2.22.0, commons-codec 1.23.0, commons-lang3 3.22.0, commons-text 1.15.0, slf4j-api 2.0.20, error_prone_annotations 2.53.0, анотації OpenTelemetry 2.28.0 (R-P7 плану 3l); Java 17+; Apache-2.0 (транзитивно Saxon-HE — MPL-2.0) |
| `prowide-swift` | `com.prowidesoftware:pw-swift-core` SRU2025-10.3.20 | Maven Central (найновіший GA, 2026-10-07); закріплено commons-lang3 3.22.0, commons-text 1.15.0, gson 2.15.0; Java 11+; Apache-2.0 |

Smoke обох опцій працює офлайн на JDK 17, 21 і 25 (harness: два комбо `industry-*` і пресети Medical та Finance): розбір і повторне кодування Bundle FHIR R4; побудова MT103, запис тексту FIN і повторний розбір. Клієнт REST і валідатор FHIR, мережа SWIFT і ISO 20022 не перевірялися (НЕ ПЕРЕВІРЕНО). jPOS 3.0.2 / 2.1.10 (AGPL-3.0), dcm4che (немає в Maven Central; MPL-1.1 / GPL-2.0 / LGPL-2.1) і Synthea 4.0.0 перевірено лише в дослідженні й залишено нотатками галузей (R-P6 плану 3l).

## План 5a: захист від секретів, покращення B4 (перевірка 2026-12-11)

Джерело: релізи gitleaks на GitHub (файл `gitleaks_8.30.1_checksums.txt`), Docker Hub `zricethezav/gitleaks`, README gitleaks і gitleaks-action; докладно — у розділі «Повторна перевірка (2026-12-11, план 5a …)» у [decisions.md](decisions.md) і в `docs/research/2026-12-11-plan-5a-secrets-protection.md`. Нова група «Secret scanning» кроку «Якість коду»; `catalogVersion` — `2026.12.21`.

| Опція | Версія в каталозі | Перевірено |
|---|---|---|
| `gitleaks` | gitleaks 8.30.1 (бінарний файл релізу, без артефактів Maven) | GitHub Releases (найновіший стабільний, 2026-03-21; без RC); SHA-256 архіву Linux x64 `551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb` закріплено в шаблонах CI (тест перевіряє збіг версії й контрольної суми з каталогом); MIT; лише виправлення безпеки (наступник — Betterleaks) |

Справжній gitleaks 8.30.1 перевірено локально у Windows (сканування згенерованих проєктів, hook спрацював) і в harness CI на Linux і Windows (`HARNESS_GITLEAKS`). Завдання `secrets` семи CI перевірено схемами й компіляцією TeamCity DSL, але на самих платформах не запускалися (НЕ ПЕРЕВІРЕНО).

## План 5b: журнал змін каталогу, покращення C4 (2026-12-11)

Нових опцій і версій немає, тож нових фактів G9 не перевіряли; `catalogVersion` лишається `2026.12.21`. Відтепер кожен випуск каталогу має запис у `catalog/java/changelog.yaml` (згенерований `catalog/java/CHANGELOG.md`): що додано, змінено (версії, статус, крок), застаріло й прибрано. Записи 2026.12.0…2026.12.21 відновлено з історії git (дата — найраніший коміт із цією версією); примітки про перевірку фактів, як і раніше, — у розділах цього файлу. Бот свіжості додає запис сам (R-C6 плану 5b у [decisions.md](decisions.md)).

## План 3m: ще чотири доменні пресети (перевірка 2026-12-12)

Джерело: Maven Central (`maven-metadata.xml`, POM, модуль Gradle `.module`), sources jar і ліцензія m3u8-parser на GitHub; специфікації HLS (RFC 8216) і MPEG-DASH; сторінки стандартів, на які посилаються пресети (WCAG 2.2, Section 508, EN 301 549, eIDAS, European Accessibility Act, DASH-IF, стандарти GLI, NDC IATA, PCI DSS, база часових поясів IANA тощо); докладно — у розділі «Повторна перевірка (2026-12-12, план 3m …)» у [decisions.md](decisions.md) і в `docs/research/2026-12-12-plan-3m-more-domains.md`. Чотири нові пресети (`government`, `media`, `gaming`, `travel`) з `verifiedAt` і `sourceUrls`; одна нова опція в групі «Галузеві стандарти» кроку «Інші протоколи»; `catalogVersion` — `2026.12.25`.

| Опція | Версія в каталозі | Перевірено |
|---|---|---|
| `streaming-manifests` | `io.lindstrom:m3u8-parser` 0.30 (HLS); DASH MPD — XML-парсер JDK без залежностей | Maven Central (найновіший, 2025-05-19; релізів на GitHub немає — лише теги `release-*`); без залежностей; Java 8+ (`org.gradle.jvm.version` 8); MIT; репозиторій `carlanton/m3u8-parser` не архівовано |

Smoke опції працює офлайн на JDK 17, 21 і 25 з Maven і Gradle (harness: три комбо `industry-*`, пресет Media для Maven і Gradle): розбір багатоваріантного й медійного плейлистів HLS (драбина бітрейтів, тривалість сегментів), розбір MPD DASH (тривалість, представлення з успадкованими `codecs`), відмова для зламаних маніфестів і MPD з DOCTYPE. Справжні CDN, DRM (Widevine, FairPlay, PlayReady), відтворення відео й ABR-перемикання не перевірялися (НЕ ПЕРЕВІРЕНО). Інші доменні бібліотеки (Unity / ігрові рушії, GDS / NDC SDK, PDF/UA-валідатори тощо) перевірено лише в дослідженні й залишено нотатками галузей (R-P11 плану 3m).

## План 9c: Python, API та протоколи — межа G11 для транзитивних залежностей (2026-12-17)

G11 (релізи віком 0–2 дні UTC притримано) перевіряє лише версії, закріплені в каталозі. Згенерований Python-проєкт не має закоміченого lock-файла (`uv.lock`, `poetry.lock` чи pip-констрейнтів), тож транзитивні залежності резолвер вибирає під час встановлення — і може взяти реліз, якому кілька годин. Нативні бінарні транзитивні пакети тому закріплюються в опції явно, як `pact-python-ffi` 0.5.13.0 в опції `pact` (PyPI, 2026-11-20; найновіший 0.5.14.0 від 2026-12-16 притримано G11; `pact-python` 4.2.0 вимагає `~=0.5.12`). Решта транзитивних залежностей G11 не охоплює, доки проєкт не закомітить свій lock-файл.

## План 9i: Python — доменні пресети, стартери, PyPI у боті свіжості (перевірка 2026-12-19)

Нових версій пакетів немає; `catalogVersion` Python — `2026.12.10` (Java і TypeScript не змінено).

- **Доменні пресети (N1).** Чотирнадцять пресетів `catalog/python/presets/*.yaml` з `verifiedAt` і `sourceUrls`; джерела, перевірені 2026-12-19 (HTTP 200): https://github.com/globocom/m3u8, https://github.com/sangwonl/python-mpegdash, https://grpc.io/docs/languages/python/, https://docs.locust.io/, https://playwright.dev/python/docs/clock, https://docs.python.org/3/library/decimal.html (решта — як у TypeScript 7i1b). Кожен пресет — комбінація `py-preset-<id>-single`.
- **Стартери (N2).** Вісім стартерів, кожен — комбінація harness, усі PASS на Windows (smoke / повний прогін): `py-starter-api-db-multi` 8/44, `py-starter-api-only-multi` 2/4, `py-starter-hardware-qat-multi` 10/17 (16 до тесту SNMP плану 9i N1), `py-starter-minimal-single` 1/2, `py-starter-protocols-multi` 9/25, `py-starter-web-api-multi` 4/9, `py-starter-web-infrastructure-single` 113/116, `py-starter-web-nonfunctional-single` 7/12.
- **PyPI і метрики (N3).** Перший `catalog/python/metrics.json` (118 репозиторіїв GitHub, 119 проєктів PyPI, pypistats.org). `githubRepo` у Python оновлено: containers/podman → podman-container-tools/podman, gurock/trcli → sembi-oss/trcli, seperman/deepdiff → qlustered/deepdiff, заархівований googleapis/python-storage → googleapis/google-cloud-python (монорепозиторій google-cloud-storage). У Java ще старі назви podman і trcli, у TypeScript — trcli.
- **Оцінка часу збирання (N4).** Перший `catalog/python/build-time.json`, виміряний 2026-12-20 на Windows (спільна машина під навантаженням, теплий кеш після розігрівального запуску): uv — на 65 комбінаціях harness; Poetry — час uv + 35 с, pip — час uv × 7,18 (з 5 парних комбінацій кожен; блок `estimates`, майстер пише «Оцінка на основі вимірів uv»). 22 нові комбінації `py-preset-*`/`py-starter-*` ще не виміряно — окремий запуск (див. «Відкладені відомі обмеження (план 9i)» у `docs/decisions.md`).
- **`fb upgrade` для Python (N5).** Випадки `py-*` у `harness/upgrade-check.mjs` перевіряють, що `uv.lock` і `poetry.lock` лишаються байт-тотожними, а нотатка `- Lockfile:` в UPGRADE.md називає команду оновлення lock-файла; smoke — lock → install → `pytest -m smoke`. Запис журналу змін Python 2026.12.10 позначає `snmp` як «змінено згенерований код», тож UPGRADE.md перелічує її в «Your options changed».
