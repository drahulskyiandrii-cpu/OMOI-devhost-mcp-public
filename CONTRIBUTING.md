# Contributing to Dev Host MCP (`CONTRIBUTING.md`)

[Deutsch](CONTRIBUTING.de.md)

Thank you for contributing to **Dev Host MCP (`devhost-mcp`)**!

---

## Development Setup

1. **Prerequisites:**
   - Node.js 24+ (`node --version`)
   - Git (`git --version`)
   - ripgrep (`rg --version`)
   - Optional: `repomix`, `@ast-grep/cli`, and `serena`
2. **Install dependencies:**
   ```powershell
   npm ci
   ```

---

## Running Tests

Dev Host uses Node's built-in test runner (`node --test`). Run tests before submitting any pull request:

```powershell
node --test tools/omoi-dev-host/test.mjs
node --test tools/omoi-dev-host/context-engine.test.mjs
node --test tools/omoi-dev-host/context-engine-config.test.mjs
node --test tools/omoi-dev-host/context-engine-freshness.test.mjs
node --test tools/omoi-dev-host/exact-search-completeness.test.mjs
node --test tools/omoi-dev-host-mcp/test.mjs
```

---

## Contribution Guidelines

1. **Preserve Backwards Compatibility:**
   - Do not break existing tool names or required input schema fields in `tools/omoi-dev-host-mcp/server.mjs`.
   - New parameters on existing tools must be optional.
   - Preserve the `freshness` metadata block on applicable core responses; specialized tools may have their own result shape.
2. **Security First:**
   - Every filesystem path must be validated as a relative path and checked with `fs.realpath` against the approved project root.
   - Never log raw file contents, query strings, or secrets in `audit.jsonl`.
   - Never bypass out-of-band owner approval for `PROJECT_WRITE` tools.
3. **No Personal Paths or Secrets in Docs/Tests:**
   - Use generic example paths like `C:\work\myproject` in documentation.
   - Use temporary directories (`os.tmpdir()` / `fs.mkdtemp`) in tests.
4. **Honest Documentation:**
   - Clearly separate implemented capabilities from `Planned` roadmap items.

## Documentation languages

English is the technical reference. Update the corresponding German documentation when behavior, parameters, security boundaries or setup change. Preserve configuration keys and code examples. Update the Russian README where applicable.
