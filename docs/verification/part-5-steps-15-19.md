# Верифікація каталогу — частина 5 (кроки 15, 17, 18, 19)

Дата перевірки: 2026-12-03.

**Методика.**
- Версії й дати: `https://repo1.maven.org/maven2/<group>/<artifact>/maven-metadata.xml` плюс `Last-Modified` POM-файлу.
- Ліцензії: блок `<licenses>` у POM на Maven Central або файл LICENSE у репозиторії.
- Мінімальна Java: major-версія байткоду класів у JAR (52 = 8, 55 = 11, 61 = 17, 68 = 24) або `org.gradle.jvm.version` у Gradle module metadata.
- Ціни: офіційні сторінки pricing/docs.

⚠ Індекс `search.maven.org/solrsearch` застарів: показує дані приблизно до квітня 2025, тож для версій він непридатний. Використано `repo1.maven.org`.

Легенда: ✅ — підтверджено; ⚠ — є застереження; ❌ — не підтримується; 💲 — платне; 🆓💲 — freemium; 🆓 — безкоштовне.

## Таблиця

| Бібліотека/інструмент | Maven-координати / артефакт | Актуальна стабільна (дата) | Попередня масова | Новіша / RC | Java мін. · 21 · 25 | JUnit 6 · TestNG | Статус підтримки | Ліцензія / платність | Джерело (URL) | Примітка |
|---|---|---|---|---|---|---|---|---|---|---|
| **Крок 15 — нефункціональне тестування** |||||||||||
| Deque axe-core Java (Selenium) | `com.deque.html.axe-core:selenium` | 4.14.1 (2026-11-24) | 4.13.0 (2026-08-11) | — | 8 (major 52) · ✅ · ✅ | Не залежить від раннера | Активний (реліз ~раз на 2 міс.) | MPL-2.0 · 🆓 | https://repo1.maven.org/maven2/com/deque/html/axe-core/selenium/maven-metadata.xml ; https://github.com/dequelabs/axe-core-maven-html | Модулі: `selenium` і `playwright`; окремого модуля для Selenide немає |
| Deque axe-core Java (Playwright) | `com.deque.html.axe-core:playwright` | 4.14.1 (2026-11-24) | 4.13.0 | — | 8 · ✅ · ✅ | Не залежить від раннера | Активний | MPL-2.0 · 🆓 | те саме | — |
| Applitools Eyes (Selenium) | `com.applitools:eyes-selenium-java5` | 5.90.1 (2026-12-03) | 5.89.x (листопад 2026) | — | 8 · ✅ · ✅ | Не залежить від раннера | Дуже активний (кілька релізів на тиждень) | «Applitools License» (пропрієтарна) · 💲 | https://applitools.com/pricing/ | Free-плану немає, лише free trial. Starter: $667/міс (річна оплата). Professional і Enterprise — ціна за запитом |
| Applitools Eyes (Playwright) | `com.applitools:eyes-playwright-java5` | 5.91.1 (2026-12-03) | 5.90.x | — | НЕ ПІДТВЕРДЖЕНО (не перевіряв) | Не залежить від раннера | Активний | Пропрієтарна · 💲 | те саме | — |
| Percy (Selenium) | `io.percy:percy-java-selenium` | 2.2.1 (2026-07-13) | 2.2.0 (2026-05-11) | 2.2.2-beta.1 (2026-11-18) | 8 · ✅ · ✅ | Не залежить від раннера | Активний | MIT (SDK) · **🆓💲** | https://www.browserstack.com/docs/percy/overview/plans-and-billing ; https://github.com/percy/percy-java-selenium | Free: **5 000 скриншотів/міс**, необмежено користувачів і проєктів. Потрібен `@percy/cli` (Node.js), запуск через `percy exec` |
| Percy (Playwright) | `io.percy:percy-playwright-java` | 1.2.1 (2026-07-13) | 1.1.0 (2026-05-11) | — | НЕ ПІДТВЕРДЖЕНО | Не залежить від раннера | Активний | MIT · 🆓💲 | те саме | — |
| Gatling (Java DSL) | `io.gatling.highcharts:gatling-charts-highcharts` (bundle), `io.gatling:gatling-core-java` | 3.16.1 (2026-11-16) | 3.15.1 (2026-05-25) | — | 11 · ✅ · ✅ (офіційно: OpenJDK LTS 11–25) | Власний раннер, не JUnit/TestNG | Активний | Ядро — Apache-2.0. ⚠ `gatling-charts-highcharts` — власна ліцензія «Gatling Highcharts»: використання безкоштовне, копіювати й модифікувати заборонено · 🆓 (Community) | https://docs.gatling.io/reference/deploy/install-local/ ; https://raw.githubusercontent.com/gatling/gatling-highcharts/master/LICENSE | Community Edition — лише локальний запуск |
| Gatling Maven plugin | `io.gatling:gatling-maven-plugin` | 4.22.4 (2026-11-30) | 4.21.12 (2026-09-07) | — | — | — | Активний | Apache-2.0 | metadata | — |
| Gatling Enterprise | SaaS / self-hosted | — | — | — | — | — | Активний | 💲 Basic €89/міс (річна оплата) або €99 помісячно; Team €356/міс; Enterprise — за запитом. Є free trial; безкоштовного Enterprise-тиру немає | https://gatling.io/pricing | — |
| JMeter DSL (Abstracta) | `us.abstracta.jmeter:jmeter-java-dsl` | **2.3 (2026-10-07)** | 2.2.1 (2026-08-07), 2.2 (2025-12-10) | — | 8 (major 52) · ✅ · ✅ | DSL не залежить від раннера (тести проєкту — JUnit 5.9) | Активний | Apache-2.0 · 🆓 | https://repo1.maven.org/maven2/us/abstracta/jmeter/jmeter-java-dsl/maven-metadata.xml | Гілка 2.x (з 2025-09). 1.29.x — застаріла |
| Apache JMeter | `org.apache.jmeter:ApacheJMeter_core` | 5.6.3 (2024-01-02) | 5.6.2 | — | 8 · ✅ · НЕ ПІДТВЕРДЖЕНО на 25 | — | ⚠ Нових релізів немає майже 3 роки | Apache-2.0 · 🆓 | https://jmeter.apache.org/download_jmeter.cgi | Сторінка: «5.6.3 (Requires Java 8+)» |
| jmeter-maven-plugin | `com.lazerycode.jmeter:jmeter-maven-plugin` | 3.8.0 (2023-07-12) | 3.7.0 (2022-12) | — | Потрібен Maven ≥ 3.9.0 | — | ⚠ Останній реліз 2023-07 (кандидат на G10) | Apache-2.0 · 🆓 | https://github.com/jmeter-maven-plugin/jmeter-maven-plugin | За замовчуванням використовує JMeter 5.6.2, а не 5.6.3 |
| ZAP Java API client | `org.zaproxy:zap-clientapi` | 1.17.0 (2025-12-15) | 1.16.0 (2025-02-03) | — | 11 (major 55) · ✅ · ✅ | — | Підтримується; релізи рідкі | Apache-2.0 · 🆓 | https://github.com/zaproxy/zap-api-java | Docker-образ `zaproxy/zap-stable:2.17.1` (2026-11-29) |
| OWASP Dependency-Check (Maven) | `org.owasp:dependency-check-maven` | **13.0.0 (2026-08-03)** | 12.2.2 (2026-05-03) | — | 11 (major 55) · ✅ · ✅ | — | Активний | Apache-2.0 · 🆓 | metadata ; LICENSE.txt у репозиторії | Мажорна версія 13 — breaking changes не перевіряв |
| Toxiproxy (Testcontainers) | **`org.testcontainers:testcontainers-toxiproxy`** (TC 2.x) | 2.0.5 (2026-04-20) | `org.testcontainers:toxiproxy` 1.21.4 (2025-12-16) | — | 8 (major 52) · ✅ · ✅ | Модуль TC не залежить від раннера | Активний | MIT · 🆓 | metadata | ⚠ У TC 2.x модуль перейменовано (додано префікс `testcontainers-`). Образ `shopify/toxiproxy` на Docker Hub не оновлювався з 2019 — актуальний образ на ghcr.io (тег НЕ ПІДТВЕРДЖЕНО) |
| **Крок 17 — CI і якість коду** |||||||||||
| Spotless Maven plugin | `com.diffplug.spotless:spotless-maven-plugin` | 3.12.0 (2026-11-21) | 3.11.0 (2026-11-02) | — | **17** (gradle jvm 17) · ✅ · ✅ | — | Активний | Apache-2.0 · 🆓 | metadata | — |
| maven-checkstyle-plugin | `org.apache.maven.plugins:maven-checkstyle-plugin` | 3.6.0 (2024-10-22) | 3.5.0 | — | — | — | Плагін оновлюється рідко | Apache-2.0 · 🆓 | metadata | Рушій `com.puppycrawl.tools:checkstyle` 14.5.0 (2026-11-29), LGPL-2.1+. Його версію варто явно перевизначити в плагіні |
| PMD | `org.apache.maven.plugins:maven-pmd-plugin` + `net.sourceforge.pmd:pmd-java` | Плагін 3.28.0 (2025-10-07); PMD 7.30.0 (2026-11-27) | 3.27.0 / 7.29.0 | — | — | — | Активний | BSD-style · 🆓 | metadata ; https://raw.githubusercontent.com/pmd/pmd/main/LICENSE | — |
| SpotBugs | `com.github.spotbugs:spotbugs-maven-plugin` | 4.10.5.0 (2026-10-12), рушій 4.10.5 | 4.10.4.1 | — | — | — | Активний | Плагін Apache-2.0; рушій LGPL-2.1 · 🆓 | metadata | — |
| SonarQube Server (Community Build) | Сканер `org.sonarsource.scanner.maven:sonar-maven-plugin` | Сканер 5.9.0.7382 (2026-11-16) | 5.8.0.7211 | — | — | — | Активний | Community Build — LGPL-3.0, 🆓. Developer, Enterprise і Data Center — 💲 (ціна за інстанс і LOC) | https://github.com/SonarSource/sonarqube ; https://www.sonarsource.com/plans-and-pricing/ | — |
| SonarQube Cloud (ex-SonarCloud) | SaaS | — | — | — | — | — | Активний | 🆓💲 Публічні OSS-репозиторії — безкоштовно; приватні — безкоштовно до 50k LOC; Team від $34/міс (100k LOC) | https://www.sonarsource.com/plans-and-pricing/sonarcloud/ | — |
| Dependabot | Вбудований у GitHub | — | — | — | — | — | Активний | 🆓 на GitHub | https://docs.github.com/en/code-security/dependabot/... ; https://learn.microsoft.com/en-us/azure/devops/release-notes/roadmap/2024/ghazdo/dependabot | **GitHub — так (Maven підтримується). Azure DevOps — лише Dependabot security updates у складі платного GitHub Advanced Security for Azure DevOps; є й неофіційне розширення tinglesoftware. GitLab і Bitbucket — офіційної підтримки немає** |
| Renovate | CLI / Mend Renovate App | — | — | — | — | — | Активний | AGPL-3.0 (НЕ ПІДТВЕРДЖЕНО — GitHub API rate limit); сервіс 🆓 | https://docs.renovatebot.com/modules/platform/ | Підтримує GitHub, GitLab, Bitbucket Cloud і Data Center, Azure DevOps, Gitea, Forgejo |
| GitHub Actions | — | — | — | — | — | — | — | 🆓💲 Публічні репозиторії: стандартні runners безкоштовно. Приватні: Free $12 (~2 000 хв Linux 2-core), Pro/Team $18 (~3 000 хв) на місяць | https://docs.github.com/en/billing/concepts/product-billing/github-actions | ⚠ Ліміт тепер у доларах, а не у хвилинах |
| GitLab CI | — | — | — | — | — | — | — | 🆓💲 Free: 400 compute-хв/міс, **до 5 користувачів** у top-level group, 10 GiB на проєкт. Premium $29/користувач/міс | https://about.gitlab.com/pricing/ | — |
| TeamCity | — | — | — | — | — | — | — | 🆓💲 On-Prem Professional безкоштовно: 3 агенти, 100 build configurations, 10 pipelines. Додатковий агент $359/рік | https://www.jetbrains.com/help/teamcity/licensing-policy.html | З 2026.1 сервер і агенти потребують Java 21+ |
| Azure Pipelines | — | — | — | — | — | — | — | 🆓💲 1 Microsoft-hosted паралельне завдання (1 800 хв/міс) + 1 self-hosted (без ліміту); Basic — перші 5 користувачів безкоштовно | https://azure.microsoft.com/en-us/pricing/details/devops/azure-devops-services/ | — |
| Bitbucket Pipelines | — | — | — | — | — | — | — | 🆓💲 Free: до 5 користувачів, **50 build-хв**. Standard $3.65/користувач/міс; +1 000 хв за $10 | https://www.atlassian.com/software/bitbucket/pricing | — |
| CircleCI | — | — | — | — | — | — | — | 🆓💲 Free: 30 000 кредитів/міс (~6 000 хв), 5 користувачів, 30 паралельних завдань. Performance від $15/міс | https://circleci.com/pricing/ | — |
| Jenkins | — | — | — | — | — | — | Активний | MIT · 🆓 (НЕ ПІДТВЕРДЖЕНО на першоджерелі цього разу) | — | — |
| **Крок 18 — інфраструктура** |||||||||||
| Selenium Grid 4 (docker-selenium) | `selenium/hub`, `selenium/node-*`, `selenium/standalone-*` | 4.54.0-20261124 | 4.53.0 (2026-11-20) | `nightly`, `beta`, `dev` | — | — | Активний | Apache-2.0 · 🆓 | https://hub.docker.com/r/selenium/hub/tags ; https://raw.githubusercontent.com/SeleniumHQ/docker-selenium/trunk/LICENSE.md | Приклад тегу: `selenium/standalone-chrome:158.0-chromedriver-158.0-grid-4.54.0-20261124` |
| Playwright Java + Docker | `com.microsoft.playwright:playwright`; образ `mcr.microsoft.com/playwright/java` | 1.65.2 (2026-12-01); образ `v1.65.2-noble` (також `-jammy`, `-resolute`) | 1.64.0 (2026-10-21) | — | НЕ ПІДТВЕРДЖЕНО (частина 1) | — | Активний | Apache-2.0 · 🆓 | https://playwright.dev/java/docs/docker ; https://mcr.microsoft.com/v2/playwright/java/tags/list | Remote: `playwright.chromium().connect("ws://...")` до `run-server` у **не-Java** образі `mcr.microsoft.com/playwright:vX-noble`. Major.minor клієнта й сервера мають збігатися. `connectOverCDP` працює лише з Chromium |
| Moon (Aerokube) | Kubernetes, Helm | НЕ ПІДТВЕРДЖЕНО | — | — | — | — | Активний | **🆓💲** Без ключа — до **4 паралельних сесій** безстроково; більше — платний ключ (ціни НЕ ПІДТВЕРДЖЕНО) | https://aerokube.com/moon/latest/ | — |
| BrowserStack | Selenium/Appium Remote; Java SDK | — | — | — | — | Обидва ✅ (НЕ ПІДТВЕРДЖЕНО окремо) | Активний | 🆓💲 Free trial (умови не вказано). Automate Desktop від $99/міс (річна оплата); Freelancer (Live) $12.50/міс | https://www.browserstack.com/pricing | — |
| Sauce Labs | Selenium/Appium Remote | — | — | — | — | — | Активний | 🆓💲 Free trial (умови не вказано). Live Testing від $39/міс (річна оплата) | https://saucelabs.com/pricing | OSS-плану на сторінці немає |
| TestMu AI (ex-LambdaTest) | Selenium/Appium Remote | — | — | — | — | — | Активний; `lambdatest.com/pricing` → 301 на `testmuai.com` | 🆓💲 Browser Cloud free: 100 хв одноразово, 2 паралельні сесії. Платні від $29/міс | https://www.testmuai.com/pricing/ | — |
| Azure Playwright Workspaces | `@azure/playwright` (npm), `Azure.Developer.Playwright.NUnit` | — | — | — | — | — | Активний | 🆓💲 Free trial, далі оплата за тестові хвилини | https://learn.microsoft.com/en-us/azure/app-testing/playwright-workspaces/quickstart-run-end-to-end-tests | **Java офіційно не підтримується**: quickstart має лише pivots Playwright Test (JS/TS) і NUnit (.NET). Залишаємо disabled (G9) |
| AWS Device Farm | Appium Java (JUnit, TestNG) — server-side і client-side | — | — | — | — | JUnit ✅ · TestNG ✅ (JUnit 6 НЕ ПІДТВЕРДЖЕНО) | Активний | 🆓💲 $0.17/device-хв; одноразово 1 000 безкоштовних хв (акція; стандартно 250); unmetered слот $250/міс | https://aws.amazon.com/device-farm/pricing/ ; https://docs.aws.amazon.com/devicefarm/latest/developerguide/test-types-appium.html | На хості `macos_tahoe` за замовчуванням Appium 3 |
| Firebase Test Lab | Espresso / instrumentation | — | — | — | — | — | Активний | 🆓💲 Spark: 10 запусків/день на віртуальних і 5 на фізичних пристроях. Blaze: щодня 60 хв (virtual) + 30 хв (physical) безкоштовно, далі $1/год і $5/год | https://firebase.google.com/docs/test-lab/usage-quotas-pricing | — |
| WireMock 3.x | `org.wiremock:wiremock` (`wiremock-standalone`) | **3.13.2 (2025-11-14)** | 3.12.1 (2025-03) | — | **11** (major 55) · ✅ · ✅ | JUnit 6: НЕ ПІДТВЕРДЖЕНО офіційно (документація: «JUnit 5+ Jupiter») | Підтримується, але останній 3.x — рік тому | Apache-2.0 · 🆓 | https://repo1.maven.org/maven2/org/wiremock/wiremock/maven-metadata.xml | `<release>` у metadata вказує на 4.0.0-beta.44 — не брати «latest» автоматично |
| WireMock 4.x | `org.wiremock:wiremock` | — (стабільного релізу немає) | — | **4.0.0-beta.44 (2026-11-17)** | **17** (major 61) · ✅ · ✅ | Залежність `junit-bom` 5.14.4 → JUnit 6 НЕ ПІДТВЕРДЖЕНО | Beta | Apache-2.0 · 🆓 | metadata, `.module` | — |
| MockServer | `org.mock-server:mockserver-netty` / `mockserver-client-java` | **9.4.1 (2026-12-01)** | 5.15.0 (2023-01-11; остання з Java 11) | — | **17** (major 61) · ✅ · ✅ | НЕ ПІДТВЕРДЖЕНО | Відроджений: 6.0.0 (2026-05) → 9.4.1; дуже часті мажорні релізи | Apache-2.0 · 🆓 | https://github.com/mock-server/mockserver-monorepo | 4 мажорні версії за 7 місяців — ризик нестабільного API |
| Keycloak Testcontainers | `com.github.dasniko:testcontainers-keycloak` | 4.4.1 (2026-11-21) | 4.3.1 (2026-07-17) | — | 11 (major 55) · ✅ · ✅ | Модуль не залежить від раннера (власні тести — JUnit Jupiter 6.1.3) | Активний | Apache-2.0 · 🆓 | metadata, POM | За замовчуванням Keycloak 26.8.2 (quay.io, 2026-11-19); admin-client 26.0.13; Testcontainers 2.0.5 (provided) |
| Okta | OIDC | — | — | — | — | — | — | 🆓💲 Integrator Free Plan: 10 активних користувачів, лише non-production; деактивація після 90 днів неактивності (docs; на сторінці pricing — 180) | https://developer.okta.com/docs/reference/org-defaults/ | Старий Developer Edition замінено |
| Auth0 | OIDC | — | — | — | — | — | — | 🆓💲 Free: до 25 000 MAU, 1 tenant, 1 custom domain (потрібна картка), лог 1 день | https://auth0.com/pricing | — |
| Microsoft Entra ID | OIDC | — | — | — | — | — | — | 🆓💲 Entra ID Free входить у підписку M365/Azure; External ID — перші 50 000 MAU безкоштовно; P1 $7, P2 $10 за користувача/міс | https://www.microsoft.com/en-us/security/business/microsoft-entra-pricing | — |
| Docker Desktop | — | — | — | — | — | — | — | 🆓💲 Безкоштовно, якщо організація має **< 250 працівників І < $10 млн річного доходу**, а також для non-commercial OSS. **Державні установи — тільки платно** | https://www.docker.com/pricing/faq/ | Docker Engine (Moby) — безкоштовний |
| Podman Desktop | — | — | — | — | — | — | Активний | Apache-2.0 · 🆓 | https://github.com/podman-desktop/podman-desktop | — |
| HashiCorp Vault — BetterCloud | `com.bettercloud:vault-java-driver` | 5.1.0 (2019-12-16) | — | — | 8 | — | ❌ **Не архівований, але релізів немає 7 років → приховати (G10)** | НЕ ПІДТВЕРДЖЕНО | https://github.com/BetterCloud/vault-java-driver | — |
| HashiCorp Vault — jopenlibs (форк) | `io.github.jopenlibs:vault-java-driver` | **7.0.0 (2026-11-04)** | 6.2.3 (2026-08-17) | — | 11 (major 55) · ✅ · ✅ | — | Активний | MIT · 🆓 | metadata, POM | Рекомендований легкий клієнт. 7.0.0 — мажорна версія (зміни API) |
| HashiCorp Vault — Spring Vault | `org.springframework.vault:spring-vault-core` | 4.1.2 (2026-11-19) | 4.0.5 (2026-11-19) | — | **17** · ✅ · ✅ | — | Активний | Apache-2.0 · 🆓 | metadata | Тягне Spring Framework — важко для тестового фреймворку без Spring |
| Azure Key Vault Secrets | `com.azure:azure-security-keyvault-secrets` | 4.13.1 (2026-11-02) | 4.12.0 (2026-10-28) | — | 8 · ✅ · ✅ | — | Активний | MIT (НЕ ПІДТВЕРДЖЕНО в POM) · 🆓 SDK | metadata | — |
| AWS Secrets Manager SDK v2 | `software.amazon.awssdk:secretsmanager` | 2.59.16 (2026-12-02) | 2.59.x (щоденні релізи) | — | 8 · ✅ · ✅ | — | Активний | Apache-2.0 (НЕ ПІДТВЕРДЖЕНО в POM) · 🆓 SDK | metadata | Версію брати через BOM `software.amazon.awssdk:bom` |
| **Крок 19 — доменні бібліотеки** |||||||||||
| HAPI FHIR | `ca.uhn.hapi.fhir:hapi-fhir-base`, `hapi-fhir-structures-r4`, `hapi-fhir-client` | **9.0.0 (2026-11-18)** | 8.12.1 (2026-09-15); 8.10.x — патчі до 2026-11 | — | **17** (major 61) · ✅ · ✅ | — | Активний | Apache-2.0 · 🆓 | metadata ; LICENSE.txt | 9.0 — мажорна версія |
| Synthea | `org.mitre.synthea:synthea` | 4.0.0 (2026-03-05) | 3.4.0 (2025-11-05) | — | **17** · ✅ · ✅ | — | Активний | Apache-2.0 · 🆓 | https://github.com/synthetichealth/synthea | README документує CLI (`./run_synthea -p 1000`). Є й на Maven Central, але офіційна інструкція для використання як бібліотеки НЕ ПІДТВЕРДЖЕНА. Рекомендація: генерувати дані CLI-етапом (FHIR JSON → `src/test/resources`) |
| dcm4che | `org.dcm4che:dcm4che-core` | 5.36.0 (2026-12-03) | 5.35.2 (2026-10-15) | — | 8 (`maven.compiler.target` 1.8) · ✅ · НЕ ПІДТВЕРДЖЕНО | — | Активний | Потрійна: MPL 1.1+ / GPL 2+ / LGPL 2.1+ · 🆓 | https://www.dcm4che.org/maven2/org/dcm4che/dcm4che-core/maven-metadata.xml | **Немає на Maven Central.** Потрібен `<repository>` `https://www.dcm4che.org/maven2/` |
| Prowide Core | `com.prowidesoftware:pw-swift-core` | SRU2025-10.3.20 (2026-10-07) | SRU2025-10.3.19 (2026-08-20) | SRU2026 на Central немає | 11 (major 55) · ✅ · ✅ | — | Активний | Apache-2.0 · 🆓. **Prowide Integrator** (валідація SWIFT, MT↔MX) — 💲 | https://www.prowidesoftware.com/products/open-source/core ; https://www.prowidesoftware.com/compare | Версіонування за SRU (SWIFT Standards Release) |
| jPOS | `org.jpos:jpos` | 3.0.2 (2026-09-30) | 2.1.10 (2025-03-09) | — | **3.0.2 → Java 24** (major 68); 3.0.0 → Java 22; **2.1.10 → Java 8** · 21: ❌ для 3.x / ✅ для 2.1.10 · 25 ✅ | — | Активний | ⚠ **AGPL-3.0** (є комерційна ліцензія — ціни НЕ ПІДТВЕРДЖЕНО) | https://jpos.org/license ; README репозиторію | Див. розбіжності |
| SNMP4J | `org.snmp4j:snmp4j` | 3.13.2 (2026-11-02) | 3.12.2 (2026-06-24) | — | 9 (major 53; сайт: «Java SE 8 or later») · ✅ · ✅ | — | Активний | Apache-2.0 · 🆓. SNMP4J-SMI-PRO ($795) і AgentX ($1649) — 💲 | https://www.snmp4j.org/ | — |

## Розбіжності з decisions.md

1. **jPOS — AGPL-3.0 і Java 24+.** У decisions.md (крок 19, Finance) jPOS не позначено.
   - Ліцензія AGPL-3.0 з мережевим копілефтом: якщо модифіковану версію використовують через мережу, вихідний код треба відкрити.
   - Гілка 3.x потребує Java 22 (3.0.0) або Java 24 (3.0.1, 3.0.2), тож **не працює на цільовій Java 21 (default) і 17**.
   - Пропозиція: позначити ⚠ AGPL. Для Java 17/21 пропонувати 2.1.10, для Java 25 — 3.0.2. Або зробити jPOS опт-ін із попередженням.
2. **Percy — freemium, а не 💲.** Free-план: 5 000 скриншотів/міс, необмежено користувачів. Перенести в 🆓💲. Також потрібен Node.js (`@percy/cli`) — додати до передумов.
3. **Moon — freemium, а не 💲.** До 4 паралельних сесій безкоштовно й безстроково. Перенести в 🆓💲.
4. **Gatling: ліцензія `gatling-charts-highcharts`.** Бандл, потрібний для звітів, має пропрієтарну ліцензію «Gatling Highcharts»: використання безкоштовне, копіювати й модифікувати заборонено. Ядро — Apache-2.0. Варто згадати в примітці (G12: «free, пропрієтарна ліцензія звітів»).
5. **Toxiproxy: нові координати.** У Testcontainers 2.x модуль називається `org.testcontainers:testcontainers-toxiproxy`; старий `toxiproxy` закінчується на 1.21.4. Образ `shopify/toxiproxy` на Docker Hub не оновлювався з 2019.
6. **JMeter + `jmeter-maven-plugin` — кандидати на G10.** JMeter 5.6.3 (січень 2024) — без релізів майже 3 роки. Плагін 3.8.0 (липень 2023) за замовчуванням використовує 5.6.2. Рекомендую показувати з позначкою «⚠ рідко оновлюється» або лишити JMeter DSL основною опцією JMeter-гілки.
7. **WireMock.** Стабільна — 3.13.2 (Java 11). 4.x досі beta (beta.44, Java 17). `<release>` у Maven metadata вказує на beta — генератор не повинен брати «latest». Підтримку JUnit 6 офіційно не заявлено.
8. **MockServer.** Після паузи 2023–2026 вийшли 6.0 → 9.4.1 за 7 місяців, мінімум — Java 17. Остання версія з Java 11 — 5.15.0. Для G11 «попередня масова» — це 5.15.0, а не 8.x.
9. **HashiCorp Vault.** BetterCloud `vault-java-driver` — останній реліз 5.1.0 (2019), тож приховати за G10. Використовувати `io.github.jopenlibs:vault-java-driver` 7.0.0 (MIT, Java 11) або Spring Vault 4.1.2 (Java 17, тягне Spring).
10. **dcm4che немає на Maven Central.** Генератор має додавати `<repository>` `https://www.dcm4che.org/maven2/`. Ліцензія потрійна (MPL/GPL/LGPL).
11. **Dependabot.** Повноцінно працює лише на GitHub. В Azure DevOps — тільки security updates у платному GHAzDO. На GitLab і Bitbucket офіційної підтримки немає. Для хостів, відмінних від GitHub, у 17.3 пропонувати Renovate (або вимикати Dependabot).
12. **Azure Playwright Workspaces.** Java офіційно не підтримується (лише Playwright Test JS/TS і .NET NUnit). Рішення «disabled» (G9) підтверджено.
13. **Spotless Maven plugin 3.x потребує Java 17.** Цілі 17/21/25 це не порушує, але Java 17 — жорсткий мінімум.
14. **Великі мажорні оновлення**, які варто врахувати для G11: Dependency-Check 13.0.0, HAPI FHIR 9.0.0, JMeter DSL 2.x, jopenlibs Vault 7.0.0, Synthea 4.0.0.
15. **Docker Desktop.** Пороги підтверджено (< 250 працівників **і** < $10 млн доходу). Варто додати: державним установам — лише платна підписка.
16. **GitHub Actions.** Безкоштовний ліміт для приватних репозиторіїв тепер у доларах ($12 для Free, $18 для Pro/Team), а не у хвилинах. Публічні репозиторії безкоштовні.
17. **TeamCity 2026.1+.** Сервер і агенти потребують Java 21+ (стосується CI-агента, не тестів).

## Не підтверджено

- **Ліцензії з GitHub:** GitHub API повернув rate limit. Ліцензії взято з POM і LICENSE-файлів; не перевірено ліцензії Renovate (AGPL-3.0?), Jenkins (MIT?), BetterCloud vault driver, Azure SDK і AWS SDK (за POM не дивився).
- **Moon:** ціни платних ключів (розділ Pricing не прочитано повністю).
- **Applitools:** тривалість і ліміти free trial.
- **BrowserStack і Sauce Labs:** ліміти free trial (на сторінках не вказано).
- **Applitools Playwright, Percy Playwright, Playwright Java:** мінімальна Java не перевірялась.
- **WireMock, MockServer, AWS Device Farm:** офіційна сумісність із JUnit 6 не заявлена. Технічно Jupiter API у JUnit 6 сумісний, але офіційного підтвердження немає.
- **Synthea:** офіційна інструкція для використання як Maven-бібліотеки (README описує лише CLI).
- **Toxiproxy:** точний актуальний тег образу на ghcr.io.
- **jPOS:** умови й ціна комерційної ліцензії.
- **Apache JMeter:** офіційна підтримка Java 25. **dcm4che 5.36.0:** робота на Java 25.
- **Dependency-Check 13.0.0:** перелік breaking changes.
