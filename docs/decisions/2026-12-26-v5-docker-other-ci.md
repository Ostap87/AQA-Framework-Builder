# План v5: Docker-перевірки в GitLab CI, Azure Pipelines, Jenkins, TeamCity, CircleCI і Bitbucket (Java, TypeScript, Python)

- ✅ **Рішення R-J660:** (замінює follow-up із R-T475) інші CI-системи отримують ті самі Docker-перевірки, що й завдання `docker` у GitHub Actions: `docker compose config -q` і `docker build` завжди, тести з міткою `docker` — лише коли `RUN_DOCKER_TESTS` має значення `true`, `1` або `yes`. Запуски pull request їх не виконують. Проєкти без Docker-опцій не змінюються. Ціна помилки: низька.
- ✅ **Рішення R-T783:** GitLab CI використовує Docker-in-Docker (`docker:29.10.2-cli` і `docker:29.10.2-dind`). Збірка образу йде через TLS; тести звертаються до рушія без TLS, бо він доступний лише в мережі цього завдання, а Testcontainers не потребує тоді сертифікатів. Потрібен runner у привілейованому режимі, як в instance runners GitLab.com; README це каже. Ціна помилки: завдання не стартує на власному runner без цього режиму.
- ✅ **Рішення R-T784:** у CircleCI перевірки виконує віртуальна машина (`machine`), бо Docker executor не має рушія для Testcontainers. Тести йдуть у контейнері того самого образу, що й решта завдань, із сокетом Docker і мережею машини, тож версії Java, Node.js і Python не залежать від образу машини. Завдання є лише в нічному workflow. Ціна помилки: низька.
- ✅ **Рішення R-P880:** Bitbucket Pipelines отримує тільки `docker compose config` і `docker build` (custom pipeline `docker`). Тести з міткою `docker` там не запускаються: Bitbucket забороняє привілейовані контейнери та вимагає вимкнути Ryuk, а чинне рішення лишає Ryuk увімкненим. README радить запускати їх на машині з Docker. Ціна помилки: низька.
- ✅ **Рішення R-P881:** Python-завдання Azure Pipelines, Jenkins і TeamCity задають `REQUIRE_DOCKER=1`, а Java в Azure Pipelines спершу виконує `docker info`: без Docker запуск падає, а не пропускає тести мовчки. Ціна помилки: низька.
- ✅ **Рішення R-J661:** `selenium/standalone-chromium` не додаємо: у Docker Hub образи Selenium 4.54.0-20261124 для Chrome, Firefox і hub тепер мають варіанти amd64 і arm64 (перевірено `docker buildx imagetools inspect` 2026-12-26), лише Edge — тільки amd64. README і тексти каталогу Java виправлено. Запуск на ARM не перевірявся. Ціна помилки: низька.

## Відкладені відомі обмеження (план v5, пункт 4)

- Справжні сервери CI не запускалися. Команди GitLab і CircleCI виконано локально в Docker-in-Docker; Azure Pipelines, Jenkins, TeamCity і Bitbucket перевірено лише за текстом і розбором YAML.
- C# не змінено: його Docker-завдання для інших CI — після етапів v1, v2 і h3.
