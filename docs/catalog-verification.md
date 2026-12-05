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
| `playwright-api` | 1.65.2 (з опції `playwright`) | `APIRequestContext`, окремого артефакту немає |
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
| `oracle` | 23.26.4.0.0 | `ojdbc17`; Oracle FUTC, обмежувальна |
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
