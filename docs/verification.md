# Release verification

[Deutsch](verification.de.md)

The standalone release is tested on Windows and Ubuntu in GitHub Actions. The test suite creates disposable repositories and isolated state directories. The CI additionally runs a dependency audit, a checksum-pinned Gitleaks scan of Git history and tracked files, a direct stdio MCP smoke test, and an offline benchmark.

## Reproduce locally

    npm ci
    npm audit --omit=dev
    npm test
    npm run smoke
    npm run benchmark

## Client compatibility checks

The following local client checks were performed on 2026-12-07 using a disposable Git fixture and separate configuration and state directories:

| Client | Version | Check |
| --- | --- | --- |
| Claude Code | 2.1.322 | Local stdio server health check: connected |
| Codex CLI | 0.167.0-alpha.3.2 | App-server MCP inventory discovery: all 28 tools |
| OpenCode | 1.19.5 | MCP server list: connected |

These are connection/discovery checks, not end-to-end LLM task or token benchmarks. The direct MCP smoke test independently validates the inventory and calls project_doctor, exact_search, and project_state. Other client guides are configuration references, not a certification of every client/version. Antigravity was not separately connected to the public candidate. ChatGPT web is not a direct local stdio client; no public network bridge is shipped.

The Windows file-symlink test may be skipped if the OS does not grant symlink creation privileges. A separate directory-junction containment test exercises the corresponding directory escape boundary without requiring those privileges. macOS was not independently runtime-tested. Neither this test suite nor automated scanners are a complete security audit.
