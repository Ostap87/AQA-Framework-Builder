# План v5: Qase і Allure TestOps без результатів pull request (Java, TypeScript)

- ✅ **Рішення R-T780:** запуск, який почав pull request, не надсилає результатів до Qase і Allure TestOps у згенерованих проєктах Java і TypeScript (рішення власника, 2026-12-26). У GitHub Actions режим Qase, `allurectl` і обидва токени доступні лише нічним і ручним запускам: та сама умова, що в Python. Ціна помилки: низька.
- ✅ **Рішення R-T781:** в інших CI-системах Qase вмикає сама змінна `QASE_MODE` проєкту, тож конфігурація явно ставить `QASE_MODE=off`, коли бачить pull request: GitLab (`CI_PIPELINE_SOURCE`), Bitbucket (`BITBUCKET_PR_ID`), Azure Pipelines (`BUILD_REASON`), Jenkins (`CHANGE_ID`; кожен крок `sh`, що запускає тести, має власну оболонку, тож умова стоїть у кожному, зокрема в стадії Non-functional). Ціна помилки: низька.
- ✅ **Рішення R-T782:** CircleCI і TeamCity запускають збірку на кожен push і не мають надійної ознаки pull request, тому там Qase вимкнено для кожного push. Нічна збірка надсилає результати; ручна — якщо вибрати `qase` = `on` (CircleCI) або `env.QASE_MODE` = `testops` (TeamCity). Відхилено: `pipeline.trigger_source` у CircleCI, бо документація позначає його застарілим; `pipeline.event.name` і `CIRCLE_PULL_REQUEST`, бо документація не називає їх для проєктів GitLab. Ціна помилки: низька.

## Відкладені відомі обмеження (план v5, PR 1)

- **Allure TestOps поза GitHub Actions:** згенеровані конфігурації не запускають `allurectl`; README просить запускати його лише в нічних і ручних збірках.
- **ReportPortal і Azure Test Plans у TypeScript (GitHub Actions):** досі отримують результати й токени також у запусках pull request (у Python ReportPortal — ні). Рішення власника їх не називає; потрібне окреме рішення.
- **Python поза GitHub Actions:** `QASE_MODE=testops` у змінних CI-системи діє й для pull request. Рішення власника стосується Java і TypeScript.
