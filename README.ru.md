# Dev Host MCP (`devhost-mcp`) — Русская документация

Локальный **MCP-сервер** для **экономии токенов**, **сжатия контекста**, умного **поиска по коду** и построения **карты репозитория (repo map)**. Он помогает ИИ-агентам (**Claude Code**, **Codex CLI**, **Gemini CLI**, **OpenCode**, **Cursor**, **GitHub Copilot**) быстро находить нужный код без чтения сотен файлов целиком.

[English](README.md) · [Deutsch](README.de.md) · **Русский**

Полные технические руководства доступны на [английском](README.md) и [немецком](README.de.md) языках. Ссылки ниже ведут к английскому оригиналу.

[Инструкция для людей](./docs/for-people.md) · [Инструкция для ИИ-агентов](./docs/for-agents.md) · [Настройка](./docs/configuration.md) · [Архитектура](./docs/architecture.md) · [Безопасность](./docs/security.md)

---

## Зачем это нужно (какую проблему решает)

Обычно ИИ-агенты тратят огромное количество токенов и времени на поиск: запускают широкий `grep`, читают файлы по 1000 строк через `cat` и каждый раз заново изучают структуру проекта.

**Dev Host MCP** ставит перед чтением файлов быстрый локальный индекс:

1. **Экономия токенов:** вместо чтения десятков файлов агент вызывает `repo_map` или `context_bundle` и получает сжатую карту символов и зависимостей под заданный бюджет токенов.
2. **Точный поиск и чтение по строкам:** `exact_search` ищет через `ripgrep` постранично и честно сообщает, все ли совпадения поместились в ответ. `read_range` читает только нужный диапазон строк.
3. **Быстрый локальный кэш:** неизменившиеся файлы `.ts/.tsx/.js/.jsx/.mjs/.cjs` не парсятся заново. Время проверки зависит от размера проекта и состояния индекса.
4. **Безопасность по умолчанию:** сервер работает локально через `stdio`, не открывает сетевых портов и не даёт агенту выполнять произвольные shell-команды. Запись файлов возможна только после вашего ручного подтверждения в терминале.

---

## Что умеет сейчас (реализовано в v0.5.0)

Все перечисленные функции уже работают в коде:

- **28 инструментов MCP** через стандартный поток `stdio`.
- **Инкрементальный Context Engine v1:** кэширует символы и импорты JS/TS в локальном файле `context-index-v1.json` (исходный текст файлов в индексе не хранится).
- **Карта репозитория (`repo_map`) и готовые пакеты контекста (`context_bundle`, `build_context_pack`):** ранжирует файлы по графу зависимостей (по аналогии с Aider) и сжимает выбранные файлы через Repomix.
- **Точный поиск с контролем полноты (`exact_search`):** поиск через `ripgrep` с пагинацией (`limit` 1–200, `offset` 0–500) и флагами `truncated`, `totalMatchesExact`, `perFileCapMaybeReached`.
- **Семантический поиск символов (`find_symbol`, `find_references`, `symbol_overview`, `file_diagnostics`):** `find_symbol` по умолчанию использует индекс; `precise: true` запрашивает Serena/LSP. Если индекс недоступен или выбранный бэкенд завершается ошибкой, результат помечается `lexical-fallback`.
- **Структурный AST-поиск (`structural_search`):** поиск по синтаксическому дереву через `ast-grep`.
- **Анализ изменений и тестов (`changed_symbols`, `impact_context`, `related_tests`):** показывает, какие функции изменились в `git diff`, от чего они зависят и какие тесты их проверяют.
- **Выбор проекта или ветки при запуске:** через переменные `OMOI_PROJECT_ROOT` (путь к папке) и `OMOI_PROJECT_BRANCH` (имя ветки из `git worktree list`).
- **Проверка свежести Git (`freshness`):** основные ответы о проекте, Git и контексте содержат `headSha`, `indexedSha`, `branch`, `worktree` и флаг `stale`.
- **Защищённая запись (`prepare_project_write` / `apply_project_write` / `rollback_project_write`):** агент может только подготовить патч. Применить его можно только после вашего подтверждения вне чата.

---

## Таблица инструментов (28 инструментов)

Все инструменты зарегистрированы в `tools/omoi-dev-host-mcp/server.mjs`:

| Инструмент | Режим | Что делает |
| :--- | :--- | :--- |
| `list_targets` | Чтение | Показывает доступные рабочие деревья проекта. |
| `project_state` | Чтение | Показывает папку проекта, версию, текущую ветку Git, `HEAD`, статус изменений и свежесть индекса. |
| `project_doctor` | Чтение | Проверяет установленные программы (`node`, `npm`, `git`, `rg`, `repomix`, `ast-grep`, `serena`), память и состояние индекса. |
| `subsystem_context` | Чтение | Возвращает список файлов и компактную карту для выбранной подсистемы проекта. |
| `exact_search` | Чтение | Постраничный поиск точной строки через `ripgrep` с метаданными полноты выдачи. |
| `find_symbol` | Чтение | По умолчанию использует индекс; `precise: true` запрашивает Serena/LSP, а при сбое доступен `lexical-fallback`. |
| `find_references` | Чтение | Находит все места, где используется символ, через Serena/LSP. |
| `symbol_overview` | Чтение | Показывает дерево символов одного файла без чтения всего текста файла. |
| `file_diagnostics` | Чтение | Возвращает ошибки и предупреждения языкового сервера (LSP) для файла. |
| `context_index_status` | Чтение | Показывает состояние локального кэша Context Engine и свежесть Git. |
| `refresh_context_index` | Чтение | Обновляет индекс для изменённых JS/TS файлов (или полностью при `force: true`). |
| `repo_map` | Чтение | Строит ранжированную карту символов и импортов под заданный `tokenBudget`. |
| `changed_symbols` | Чтение | Сопоставляет строки `git diff` между двумя коммитами/ветками с изменёнными функциями и классами. |
| `impact_context` | Чтение | Показывает зависимости, зависимые модули и связанные тесты для файла или символа. |
| `related_tests` | Чтение | Находит тесты, связанные с файлом или символом, по импортам и именам. |
| `structural_search` | Чтение | Структурный поиск по AST-шаблону через `ast-grep` (`ts`, `tsx`, `js`, `jsx`). |
| `build_context_pack` | Чтение | Собирает сжатый пакет кода через Repomix из списка выбранных файлов (до 40 путей). |
| `context_bundle` | Чтение | Главный обзорный инструмент: объединяет `repo_map`, связанные тесты, `changed_symbols` и сжатый код. |
| `project_write_status` | Чтение | Показывает статус правил записи и список ожидающих предложений (`proposalId`). |
| `prepare_project_write` | Черновик | Создаёт черновик изменения UTF-8 файла и возвращает `diff`. Сам файл на диске не меняется. |
| `apply_project_write` | Запись | Применяет черновик **только** после ручного одобрения владельцем в терминале. |
| `rollback_project_write` | Запись | Откатывает ранее применённое изменение к исходному состоянию, если файл не менялся позже. |
| `read_range` | Чтение | Читает указанные строки файла (`start`..`end`, максимум 400 строк за вызов). |
| `read_ranges` | Чтение | Читает несколько диапазонов строк (до 8 файлов). |
| `git_status` | Чтение | Возвращает текущую ветку, коммит и список изменённых файлов в Git. |
| `git_diff` | Чтение | Возвращает постраничный `git diff` и краткую статистику изменений. |
| `verify_subsystem` | Чтение | Запускает разрешённый набор проверок подсистемы (произвольные команды запрещены). |
| `capability` | Чтение | Ищет или загружает навыки, правила и расширенные инструменты по запросу. |

---

Бюджеты токенов оцениваются локально; это не точный токенизатор модели и не гарантия лимита всего MCP-ответа.

## Быстрый старт

### Шаг 1. Что должно быть установлено

1. **Node.js 24** или новее (`node --version`)
2. **Git** (`git --version`)
3. **ripgrep (`rg`)** (`rg --version`)
4. *Необязательно, но полезно:*
   - `npm install -g repomix @ast-grep/cli` — для сжатия пакетов кода и AST-поиска.
   - `serena` — для LSP-анализа (без неё сервер будет искать через `ripgrep`).

### Шаг 2. Скачайте репозиторий и установите зависимости

Откройте PowerShell и выполните:

```powershell
git clone https://github.com/drahulskyiandrii-cpu/OMOI-devhost-mcp-public.git C:\work\devhost-mcp
cd C:\work\devhost-mcp
npm ci
```

### Шаг 3. Проверьте работу

Укажите путь к вашему проекту (например, `C:\work\myproject`) и запустите диагностику:

```powershell
$env:OMOI_PROJECT_ROOT = "C:\work\myproject"
node tools/omoi-dev-host/cli.mjs project_doctor
```

Если в ответе пришёл JSON со списком найденных инструментов (`node`, `git`, `rg`) — всё готово.

---

## Подключение к ИИ-агентам

В примерах ниже:
- `C:/work/devhost-mcp` — папка, куда вы скачали этот сервер.
- `C:/work/myproject` — папка вашего проекта, с которым работает агент.

### Claude Code

Через команду в терминале:

```powershell
claude mcp add devhost-mcp -e OMOI_PROJECT_ROOT=C:\work\myproject -- node C:\work\devhost-mcp\tools\omoi-dev-host-mcp\server.mjs
```

Или добавьте в файл `.mcp.json` в корне вашего проекта `C:\work\myproject`:

```json
{
  "mcpServers": {
    "devhost-mcp": {
      "command": "node",
      "args": ["C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"],
      "env": {
        "OMOI_PROJECT_ROOT": "C:/work/myproject"
      }
    }
  }
}
```

Подробнее: [docs/clients/claude-code.md](./docs/clients/claude-code.md).

### Codex CLI (`~/.codex/config.toml`)

```toml
[mcp_servers.devhost-mcp]
command = "node"
args = ["C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"]

[mcp_servers.devhost-mcp.env]
OMOI_PROJECT_ROOT = "C:/work/myproject"
```

Подробнее: [docs/clients/codex.md](./docs/clients/codex.md).

### Gemini CLI (`~/.gemini/settings.json`)

```json
{
  "mcpServers": {
    "devhost-mcp": {
      "command": "node",
      "args": ["C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"],
      "env": {
        "OMOI_PROJECT_ROOT": "C:/work/myproject"
      }
    }
  }
}
```

Подробнее: [docs/clients/gemini-cli.md](./docs/clients/gemini-cli.md).

### OpenCode (`opencode.json`)

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "devhost-mcp": {
      "type": "local",
      "command": ["node", "C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"],
      "environment": {
        "OMOI_PROJECT_ROOT": "C:/work/myproject"
      },
      "enabled": true
    }
  }
}
```

Подробнее: [docs/clients/opencode.md](./docs/clients/opencode.md).

### Cursor (`.cursor/mcp.json`)

```json
{
  "mcpServers": {
    "devhost-mcp": {
      "command": "node",
      "args": ["C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"],
      "env": {
        "OMOI_PROJECT_ROOT": "C:/work/myproject"
      }
    }
  }
}
```

Подробнее: [docs/clients/cursor.md](./docs/clients/cursor.md).

### GitHub Copilot (Copilot CLI `mcp-config.json` / VS Code `.vscode/mcp.json`)

Copilot CLI (`~/.copilot/mcp-config.json`, Windows `%USERPROFILE%\.copilot\mcp-config.json`):

```json
{
  "mcpServers": {
    "devhost-mcp": {
      "type": "local",
      "tools": ["*"],
      "command": "node",
      "args": ["C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"],
      "env": { "OMOI_PROJECT_ROOT": "C:/work/myproject" }
    }
  }
}
```

Copilot в VS Code (`.vscode/mcp.json` или пользовательский `mcp.json`):

```json
{
  "servers": {
    "devhost-mcp": {
      "type": "stdio",
      "command": "node",
      "args": ["C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"],
      "env": { "OMOI_PROJECT_ROOT": "C:/work/myproject" }
    }
  }
}
```

Подробнее: [docs/clients/copilot.md](./docs/clients/copilot.md).

### Другие поддерживаемые клиенты

| Клиент | Инструкция | Файл конфигурации |
| :--- | :--- | :--- |
| Windsurf | [Windsurf](./docs/clients/windsurf.md) | `%USERPROFILE%\.codeium\windsurf\mcp_config.json` |
| Cline | [Cline](./docs/clients/cline.md) | `%APPDATA%\Code\User\globalStorage\saoudrizwan.claude-dev\settings\cline_mcp_settings.json` |
| Roo Code | [Roo Code](./docs/clients/roo-code.md) | `%APPDATA%\Code\User\globalStorage\rooveterinaryinc.roo-cline\settings\mcp_settings.json` |
| Kilo Code | [Kilo Code](./docs/clients/kilo-code.md) | `%USERPROFILE%\.config\kilo\kilo.jsonc` |
| Continue | [Continue](./docs/clients/continue.md) | `%USERPROFILE%\.continue\config.yaml` |
| Zed | [Zed](./docs/clients/zed.md) | `%APPDATA%\Zed\settings.json` |
| Claude Desktop | [Claude Desktop](./docs/clients/claude-desktop.md) | `%APPDATA%\Claude\claude_desktop_config.json` |
| JetBrains | [JetBrains](./docs/clients/jetbrains.md) | `%USERPROFILE%\.junie\mcp\mcp.json or IDE settings` |
| Goose | [Goose](./docs/clients/goose.md) | `%APPDATA%\Block\goose\config\config.yaml` |
| Amp | [Amp](./docs/clients/amp.md) | `%APPDATA%\amp\settings.json` |
| Kiro | [Kiro](./docs/clients/kiro.md) | `%USERPROFILE%\.kiro\settings\mcp.json` |
| Qwen Code | [Qwen Code](./docs/clients/qwen-code.md) | `%USERPROFILE%\.qwen\settings.json` |
| Crush | [Crush](./docs/clients/crush.md) | `%USERPROFILE%\.config\crush\crush.json` |
| Warp | [Warp](./docs/clients/warp.md) | `%USERPROFILE%\.warp\.mcp.json` |
| Augment Code | [Augment Code](./docs/clients/augment.md) | `%USERPROFILE%\.augment\settings.json` |
| Trae | [Trae](./docs/clients/trae.md) | `<project>/.trae/mcp.json` |
| Visual Studio | [Visual Studio](./docs/clients/visual-studio.md) | `%USERPROFILE%\.mcp.json or <SOLUTIONDIR>\.mcp.json` |
| Antigravity IDE | [Antigravity IDE](./docs/clients/antigravity.md) | `%USERPROFILE%\.gemini\config\mcp_config.json` |

Aider: нативный MCP-клиент не проверялся.

---

## Чем отличается от аналогов

- **Serena:** даёт отличный LSP-поиск, но без бюджетных карт репозитория и пакетов контекста. Dev Host использует Serena только для чтения (через жёсткий список из 4 разрешённых команд), страхует её через `ripgrep` и добавляет `repo_map` + `context_bundle`.
- **Aider repo-map:** карта символов встроена внутрь самого Aider. Dev Host делает такую карту доступной любому MCP-клиенту (Claude Code, Codex, Gemini CLI, OpenCode, Cursor, GitHub Copilot).
- **Repomix:** обычно упаковывает весь репозиторий целиком. Dev Host вызывает Repomix точечно — только для нескольких файлов, выбранных по графу зависимостей, чтобы не переполнять контекст.
- **ast-grep:** Dev Host оборачивает `ast-grep` в безопасный MCP-инструмент `structural_search` с проверкой путей и свежести Git.
- **Sourcegraph / Zoekt:** рассчитаны на облачный поиск по сотням репозиториев. Dev Host работает локально без настройки серверов и проверяет изменения в рабочем дереве.

---

## Безопасность простыми словами

- **По умолчанию только чтение:** агент может искать и читать код, но не имеет инструмента произвольного запуска команд. Разрешённые проверки могут запускать скрипты проекта: работайте только с доверенными репозиториями.
- **Защита от выхода за пределы папки:** сервер проверяет реальные пути (`realpath`) и не пускает агента выше папки `OMOI_PROJECT_ROOT`.
- **Защита секретов:** файлы `.env*`, ключи `*.pem`, `*.key`, `id_rsa*`, `secrets*`, `.git` и `node_modules` заблокированы для записи.
- **Запись только с вашего разрешения:** если агент вызовет `prepare_project_write`, вы увидите черновик и сможете сами решить в терминале — одобрить его (`APPROVE`) или отклонить.

---

## Профили и рабочие деревья

По умолчанию выбран профиль инструментов advanced со всеми 28 MCP-инструментами. Профиль default открывает 10 инструментов: project_state, exact_search, read_ranges, read_range, capability, find_symbol, related_tests, git_diff, impact_context и list_targets. Задайте OMOI_DEV_HOST_PROFILE=default для выбора профиля default.

JSON-профиль задаёт проекты и правила выбора рабочих деревьев. OMOI_PROJECT_ROOT выбирает корень проекта, а OMOI_PROJECT_BRANCH — ветку, уже подключённую как Git worktree. Маршрутизатор также принимает настроенные цели. См. [справочник настройки](./docs/configuration.md).

Профиль принимает параметры autoSync, но фоновая синхронизация Git не реализована. Инструменты document_search и read_document_section не зарегистрированы.

## Частые вопросы (FAQ)

**Отправляет ли сервер мой код в интернет?**
Сам MCP-транспорт локален (`stdio`) и не открывает сетевых портов. Клиент, внешние инструменты и скрипты проверки могут обращаться к сети.

**Что делать, если я переключил ветку в Git?**
Ничего перезапускать не нужно. Основные операции с проектом, Git и контекстом возвращают метаданные свежести; при необходимости индекс обновляется.

---

## Лицензия

Лицензия MIT — см. [LICENSE](./LICENSE).
