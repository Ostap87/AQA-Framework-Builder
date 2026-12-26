# C# для новачка: від майстра до першого власного тесту

[In English](csharp-beginner.md)

Цей посібник проведе вас від порожньої теки до зеленого прогону й власного тесту. Потрібно трохи знати C#; досвід автоматизації
тестування не потрібен. Якщо на першому кроці обрати посібник, проєкт матиме власний, докладніший.

## 0. Що встановити

- **.NET 10 SDK**: <https://dotnet.microsoft.com/download>. Перевірте командою `dotnet --list-sdks`: один рядок починається з `10.0.`.
- **Microsoft Edge або Google Chrome**, або **PowerShell 7** (`pwsh`), щоб завантажити браузери Playwright. Проєкту без
  вебтестів не потрібне ні те, ні інше.
- Редактор для .NET 10: Visual Studio 2026 (18.0 чи новіша), Rider 2025.3 чи новіший або VS Code із C# Dev Kit. Visual Studio
  2022 не підтримує .NET 10 як цільову версію.
- **Docker** — лише коли обираєте варіанти, що запускають контейнери. Звичайний
  `dotnet test` завжди пропускає ці тести; запускайте їх командою `dotnet test --filter Category=Docker`.

## 1. Зберіть проєкт у майстрі

1. Виберіть у шапці **C#**.
2. На першому кроці виберіть посібник українською: проєкт отримає `TUTORIAL.md` саме про ваші інструменти, із вправами й
   розв'язками.
3. Візьміть готовий набір, щоб не відповідати на кожен крок:

   | Що хочете тестувати | Набір |
   |---|---|
   | Вебсторінку та її API | Web UI + API (типовий) |
   | Лише API, без браузера | Лише API |
   | Якнайменше, щоб роздивитися | Мінімальний |
   | Зі сценаріями звичайною мовою | BDD із Reqnroll |

4. Або увімкніть **Простий режим** над списком кроків: у ньому лишиться десять ключових кроків.
5. На останньому кроці дайте проєкту назву й завантажте ZIP.

## 2. Перший запуск

Розпакуйте ZIP і відкрийте термінал у теці з файлом `.slnx`.

```powershell
dotnet build
```

Перше збирання завантажує пакети NuGet, тому триває довше. Для вебтестів візьміть встановлений браузер, нічого завантажувати не
треба:

```powershell
$env:PW_CHANNEL = 'msedge'
```

(У bash: `export PW_CHANNEL=msedge`; для Google Chrome значення `chrome`.) Тепер швидкі тести, а потім усі:

```powershell
dotnet test --filter Category=Smoke
```

```powershell
dotnet test
```

З MSTest фільтр — `TestCategory=Smoke`. Зелений прогін закінчується словом `Passed!` і кількістю тестів. Вебтести й тести API
відкривають невеликий демозастосунок, який прогін запускає сам, тож поки що не залежать ні від інтернету, ні від вашого
продукту. Мінімальний набір такого застосунку не має: його тести перевіряють лише конфігурацію й тестові дані.

## 3. Куди дивитися спершу

| Що | Де |
|---|---|
| Версії всіх пакетів | `Directory.Packages.props` |
| Адреси й налаштування для кожного середовища | `appsettings.json`, `appsettings.<ENV>.json` |
| Тести | `Tests/` тестового проєкту |
| Page objects: локатори й дії однієї сторінки (вебтести) | `Pages/` |
| Клієнти API (тести API) | `Api/` |
| Сценарії та їхні кроки (BDD із Reqnroll) | `Features/`, `StepDefinitions/`, `Hooks/` |
| Звіти останнього прогону | `TestResults/` |

У рішенні з кількох проєктів спільний код лежить у `src/<Name>.Framework`, а тести — в одному чи кількох проєктах у теці `tests/`.

## 4. Ваш перший тест

Додайте `MyFirstTests.cs` у теку `Tests/` тестового проєкту (NUnit, типовий засіб запуску). Замість `MyProject` впишіть назву
свого рішення:

```csharp
using MyProject.Config;

namespace MyProject.Tests;

public sealed class MyFirstTests
{
    [Test]
    public void EnvironmentHasAName() =>
        Assert.That(TestSettings.Current.EnvironmentName, Is.Not.Empty);
}
```

Запустіть лише його:

```powershell
dotnet test --filter "FullyQualifiedName~MyFirstTests"
```

## 5. Спрямуйте тести на свій застосунок

Цей крок — для проєкту з вебтестами або тестами API; у мінімальному наборі `BaseUrl` немає.

Задайте `BaseUrl` у `appsettings.<ENV>.json` або, для одного прогону, змінну `TEST_BASEURL`. Потім замініть демонстраційні page
objects і тести своїми: один тест на одну історію користувача. Ніколи не пишіть у ці файли паролів: беріть змінні середовища. З
опцією DotNetEnv їх можна тримати й у файлі `.env`, який Git ігнорує; перелік назв — у `.env.example`.

## 6. Коли щось не працює

| Повідомлення | Що робити |
|---|---|
| `A compatible .NET SDK was not found` | Встановіть версію SDK, названу в `global.json` |
| `Executable doesn't exist` від Playwright | Задайте `PW_CHANNEL` або виконайте `playwright.ps1 install`, як описано в README проєкту |
| `Unsupported firefox channel` | `PW_CHANNEL` працює лише з Chromium: додайте `-- Playwright.BrowserName=chromium` до `dotnet test` |
| Впав тест у браузері | Відкрийте його трасу в PowerShell 7, дивіться нижче |

Траса показує кожен крок тесту, що впав. Вона лежить у `playwright-traces/` серед результатів збирання тестів:

```powershell
pwsh tests/MyProject.Tests/bin/Debug/net10.0/playwright.ps1 show-trace <шлях до .zip>
```

У наборі «Web UI + API» тека — `tests/MyProject.Web.Tests`.

## 7. Далі

- `README.md` проєкту описує кожну команду й налаштування.
- Коли в каталозі з'являться новіші версії, `fb upgrade` оновить проєкт і збереже ваші зміни: розділ «Upgrading a generated
  project» у [README конструктора](../../README.md).
