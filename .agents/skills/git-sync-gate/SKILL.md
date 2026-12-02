---
name: git-sync-gate
description: >-
  Mandatory end-of-stage gate that updates `.agents/PROJECT_MAP.md`, runs
  anti-cheat/test/build checks, commits with Conventional Commits, pushes to
  origin, and verifies 1:1 HEAD/upstream sync. Use when finishing any stage.
---

# Git Sync Gate

Complete every step in order. NEVER commit or push a failing state.

## Steps

1. **Update `.agents/PROJECT_MAP.md`**:
   - Add 2–4 concise lines under `## Stage Log` (and update directory entries if files were added/removed/resized past 35 KB) covering new files, exported APIs, and commit intent. Keep `PROJECT_MAP.md` concise (`<= 100` lines).
2. **Run Applicable Verification Gates** (check `package.json` scripts first):
   - If `"verify:ac"` exists: run `npm run verify:ac`.
   - If `"test"` exists (and `tests/` has test files): run `npm test`.
   - If code, UI, assets, or C# native files changed: run `npm run build`.
   - If any check fails, diagnose and fix the root cause (up to 3 fix cycles). Never weaken assertions, CSP, or guards to pass.
3. **Inspect Working Tree**:
   ```powershell
   git status --short
   git diff --stat
   ```
   Confirm no untracked temp files, logs, or unwanted `release/` artifacts are present.
4. **Commit & Push** (Conventional Commit format, e.g. `feat(security): ...`, `fix(ui): ...`, `chore(...): ...`):
   ```powershell
   git add -A
   git commit -m "<type>(<scope>): <concise summary>"
   git push origin HEAD
   ```
5. **Prove 1:1 Sync** (print exact outputs):
   ```powershell
   git rev-parse HEAD
   git rev-parse '@{u}'
   git status --porcelain
   ```
   `HEAD` and `@{u}` MUST be identical, and `git status --porcelain` MUST be empty.
