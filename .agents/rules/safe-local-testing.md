---
trigger: always_on
description: Keep all local testing strictly isolated from personal machine settings, data, and running apps.
---

# Safe Local Testing (No Machine Mutations)

When testing this app or running scripts locally on the user's machine:

1. **Never modify, edit, or delete machine settings or personal data.**
   - Do NOT alter Windows Registry keys, services, scheduled tasks, power schemes, DNS/DoH, network adapters, firewall rules, startup items, browser profiles, ETW sessions owned by other processes, or user files/caches/Recycle Bin.
   - Do NOT run destructive cleaner, optimizer, debloater, uninstaller, Winget upgrade, or revert actions against the real host OS.
2. **Isolate all app tests to temporary directories and mocks.**
   - Use isolated temp `userData` / `LOCALAPPDATA` / `ProgramData` directories (e.g. `os.tmpdir()` cleaned up afterward) for runtime/smoke tests (`npm run test:smoke`).
   - Use mocked/stubbed runners and fixture directories in unit/integration tests (`tests/*.test.js`).
   - Only run read-only OS inspection commands (e.g. `logman query -ets`, `Get-Process`) when verifying cleanliness, and never terminate the user's already-running installed `SkullNeel's PC Suite.exe` or its ETW trace session.
3. **If a check genuinely requires modifying real machine state**, stop and ask the user explicitly before running it.
