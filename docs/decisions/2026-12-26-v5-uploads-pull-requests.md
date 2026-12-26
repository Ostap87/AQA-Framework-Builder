# План v5: ReportPortal, Azure Test Plans і Qase (Python) без результатів pull request

Рішення координатора (2026-12-26), не власника; продовжує R-T780–R-T782.

- ✅ **Рішення R-T789:** у TypeScript на GitHub Actions ReportPortal і Azure Test Plans надсилають результати й отримують токен лише в нічних і ручних запусках: та сама умова, що в ReportPortal у Python. В інших CI-системах для pull request діють `RP_ENABLE=false` і `AZURE_TEST_PLAN_ID=none` за правилами R-T781 і R-T782: у CircleCI є параметри `reportportal` і `test_plans`, у TeamCity — `env.RP_ENABLE` і `env.AZURE_TEST_PLAN_ID`. Відхилено порожнє значення: з node-config і convict воно означає «не задано», і план береться з файлу `config/<env>.json`; у `.env.example` ця змінна теж порожня. Ціна помилки: низька.
- ✅ **Рішення R-P883:** у Python поза GitHub Actions Qase і ReportPortal вимкнено для pull request за тими самими правилами. Умова є в кожному кроці, що запускає pytest у власній оболонці, зокрема для property-тестів і стадії Non-functional у Jenkins. Ціна помилки: низька.
- ✅ **Рішення R-J665:** у Java поза GitHub Actions ReportPortal вимкнено для pull request за тими самими правилами. Workflow GitHub Actions у Java змінних `RP_*` не передає, тож ReportPortal там не вмикається взагалі; цього не змінено. Azure Test Plans у Java і Python — окреме завдання Azure Pipelines, яке запускається лише вручну й ніколи для pull request. Ціна помилки: низька.
- ✅ Docker-тести (R-T785) тепер вимикають і ReportPortal та Azure Test Plans, а не лише Qase.

## Відкладені відомі обмеження

- Справжні ReportPortal, Azure Test Plans і Qase не викликалися: перевірено текст, розбір YAML і shell-умови.
- C# не змінено: його черга після етапів v1, v2 і h3.
- **План Azure Test Plans у файлі `config/<env>.json` (node-config, convict; TypeScript).** В Azure Pipelines параметр `testPlan` = `none` залишає змінну незаданою, тож для запусків, крім pull request, діє план із файлу. Завдання без токена (Docker-тести й окремі запуски за тегами в GitHub Actions, `docker-tests` у CircleCI) з таким планом зупиняються з повідомленням про незаданий токен. Обхід: задавати план змінною `AZURE_TEST_PLAN_ID`, а не у файлі. Так було й до цієї зміни.
- **TeamCity:** нічні збірки й `Non-functional checks` завжди беруть змінні проєкту. Якщо запустити їх вручну на гілці pull request, результати буде надіслано; README просить запускати їх лише на типовій гілці.
