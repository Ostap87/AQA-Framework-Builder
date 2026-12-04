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
