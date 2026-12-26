# План v5: ліцензія сервера MongoDB і посилання на документацію

- ✅ **Рішення R-J669:** MongoDB у Java, TypeScript і Python позначено `restrictive`, як у C# (R-C263): драйвер — Apache-2.0,
  але сервер і образ `mongo:8.0` — під SSPL-1.0, яку OSI не схвалила. Примітка є в майстрі й у README. Тож опція
  ніколи не обирається автоматично. Код проєктів не змінюється.
- ✅ **Рішення R-T792:** посилання на документацію замінено там, де сторінка відповідала 404: `azure-playwright` (TypeScript),
  `prowide-swift` і `websocket-okhttp` (Java), `auth-client` і `axe-playwright` (Python). Кожну нову адресу перевірено
  запитом 2026-12-26 (200). OkHttp переїхав до `lysine-dev/okhttp`: туди переспрямовує GitHub `square/okhttp`.
