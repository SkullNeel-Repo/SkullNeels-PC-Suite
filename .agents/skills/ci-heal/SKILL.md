---
name: ci-heal
description: >-
  Universal GitHub Actions CI self-healing workflow. Discovers failed runs
  across branches, tags, and manual dispatches, extracts logs/annotations
  resiliently, classifies failures (external blocker, transient flake, workflow
  YAML, or code/audit/test), applies root-cause fixes, runs local gates, syncs
  via /git-sync-gate, and verifies a green CI pass.
---

# Universal CI Self-Healing (`/ci-heal`)

Execute all 5 phases in order. Never weaken `verify:ac`, `audit:all`, CSP, `sandbox: true`, or skip/delete tests (`continue-on-error: true` hacks are strictly forbidden).

## Phase 1: Discover Any Failed Run (Branch, Tag, or Manual Dispatch)

1. Query recent runs without hardcoding `--branch main` so failed `v*` tags and `workflow_dispatch` runs are caught:
   ```powershell
   gh run list --limit 10 --json databaseId,workflowName,headBranch,event,status,conclusion,createdAt,url,headSha
   ```
2. Select the most recent run where `conclusion` is `failure` or `startup_failure`.
3. If none failed and the latest run is `success`, report the green run URL and exit cleanly. If a run is still `in_progress` or `queued`, watch it with `gh run watch <runId>` first.

## Phase 2: Resilient Log & Annotation Extraction

1. Try failed-step logs first:
   ```powershell
   gh run view <runId> --log-failed
   ```
2. If output is empty, truncated, or errors (e.g., `startup_failure`, YAML syntax error, or log archive error), fall back in order:
   - Inspect jobs to get failed `jobId`s:
     ```powershell
     gh run view <runId> --json jobs,status,conclusion,url
     ```
   - Fetch check-run annotations (catches YAML/workflow startup errors):
     ```powershell
     gh api repos/{owner}/{repo}/check-runs/<jobId>/annotations
     ```
   - Fetch raw job logs:
     ```powershell
     gh api repos/{owner}/{repo}/actions/jobs/<jobId>/logs
     ```
3. Always locate the **first** root-cause error line, not just the trailing `Process completed with exit code 1`.

## Phase 3: Classify Failure Before Acting (4 Branches)

- **Branch A — External / Account Blocker (STOP & REPORT):**
  - Missing repository secrets, `Resource not accessible by integration` / repo-level Actions permission lock (when workflow `permissions:` is already properly configured), or GitHub Actions billing/quota limit.
  - Do NOT edit code or retry blindly. Stop immediately and print the exact GitHub Settings path and manual fix required.
- **Branch B — Transient Infra / Network Flake:**
  - GitHub runner drop, npm/GitHub 5xx, or download timeout with zero code/config errors.
  - Rerun failed jobs and watch:
    ```powershell
    gh run rerun <runId> --failed
    gh run watch <runId>
    ```
  - Only move to Branch C or D if the rerun fails with a reproducible error.
- **Branch C — Workflow YAML / Runner Config Error:**
  - Invalid YAML, shallow clone missing tags (`fetch-depth: 0`), PowerShell quoting, missing `permissions: contents: write` in `.github/workflows/*.yml`, or wrong Node/action version.
  - Fix `.github/workflows/*.yml` cleanly and validate YAML locally.
- **Branch D — Code, Lockfile, Native Hash, Audit, or Test Error:**
  - Reproduce locally (`npm ci` check if lockfile/install failed, `npm run verify:ac`, `npm run audit:all`, `npm test`, `npm run build`).
  - Fix the root cause cleanly and add a permanent regression test in `tests/`.

## Phase 4: Local Gate & Push (Branches C & D)

1. Run all applicable local verification gates (every check MUST exit `0`):
   ```powershell
   npm run verify:ac
   npm run audit:all
   npm test
   npm run build
   ```
2. Sync via `/git-sync-gate` (update `.agents/PROJECT_MAP.md`, check `git status`/`git diff --stat`, commit with `fix(ci): <concise root-cause description>`, push to `origin HEAD`, and verify `HEAD === @{u}` and clean working tree).
3. **Version Tag Note:** If the failed run was a **version tag** (`vX.Y.Z`), report the fix on `main` and explicitly note whether the tag needs re-cutting rather than force-rewriting published tags silently.

## Phase 5: Verify Green CI (Max 3 Cycles)

1. Identify and watch the newly triggered workflow run:
   ```powershell
   gh run list --limit 3 --json databaseId,workflowName,headBranch,event,status,conclusion,url,headSha
   gh run watch <newRunId>
   ```
2. If a secondary error surfaces, repeat Phases 2–5 up to **3 cycles** maximum.
3. If still failing after 3 cycles, stop and output full diagnostics (run URL, failing step, first error line, and local gate status).
