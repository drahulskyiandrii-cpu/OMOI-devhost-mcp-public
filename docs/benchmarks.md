# Performance and reproducibility

[Deutsch](benchmarks.de.md)

Dev Host is designed to reduce the amount of repository context returned to a coding agent. Savings depend on the task, tool selection, repository, model, and cache state; there is no universal token-saving percentage.

## Reproduce the functional checks

From the checkout run:

    npm ci
    npm test
    npm run smoke

The tests use disposable Git repositories and cover bounded reads, exact-search completeness, the incremental context index, worktree isolation, concurrent requests, and approval-gated writes.

## Measure your own workload

Use the same Git commit, model, instructions and task for baseline (ordinary search/read tools) and Dev Host runs. Alternate run order and record cold and warm runs separately. Record task correctness, actual provider input/output and cached token counts, wall-clock time, tool calls, errors, and response size. Repeat each case and report the median and range, along with client/model versions and repository revision. Do not equate response characters divided by four with actual provider token usage.

The local audit summary can be generated with:

    node tools/omoi-dev-host/report.mjs --file /absolute/path/to/audit.jsonl --json

Use a dedicated state directory. Review and anonymize results before sharing; do not publish raw audit logs, private repository data, source excerpts, or credentials. Historical private workload measurements are not a benchmark of this standalone build.

## Historical field measurements

The [anonymized historical audit summary](../benchmarks/historical-audit-summary.json) includes 61518 recorded calls across mixed internal versions and workloads between 2026-09-26 and 2026-12-07. Counts include errors and rejected operations; timing percentiles are for successful calls only. These observations are not an A/B token comparison or a guarantee of standalone performance.

## Historical Codex comparison on React

Two retained, sanitized parser fixture pairs contain the following provider usage counts. These are historical fixture observations, not a representative average or a new release qualification.

| Case | Baseline input tokens | Dev Host input tokens | Input reduction | Baseline uncached input | Dev Host uncached input |
| --- | ---: | ---: | ---: | ---: | ---: |
| H07 | 67,351 | 50,233 | 25.42% | 1,943 | 20,665 |
| L01 | 50,129 | 20,467 | 59.17% | 849 | 7,539 |

Both Dev Host observations have lower total input but higher uncached input. L01 also contains an error event on each side. The fixtures do not independently establish answer correctness, comparable cache states, model version, latency or cost; no cost-saving claim is made. See [retained numeric observations](../benchmarks/historical-codex-react.json).

## Offline bounded-read benchmark

Run:

    npm ci
    npm run benchmark

A deterministic 2,000-line Git fixture is generated in a disposable directory. The benchmark checks the exact 11-line range against an independent file read on every call, then reports byte counts for a full-file read, a conventional bounded read, and the complete MCP result JSON, plus first and warm MCP call timings. No LLM, account, API key or private project is needed. It intentionally does not report model tokens or claim that MCP beats a well-scoped conventional read.
