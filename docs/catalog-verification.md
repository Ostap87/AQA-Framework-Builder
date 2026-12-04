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
