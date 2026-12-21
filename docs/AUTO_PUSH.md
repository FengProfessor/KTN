# Auto-Push Setup (Local Windows)

This repository uses an event-driven Git `post-commit` hook on Windows:

- **Hook:** `.git/hooks/post-commit` (local, not tracked by Git).
- **Script:** `D:\Vibe\auto-push\push-ktn.ps1` (runs hidden in background immediately after `git commit`).
- **Behavior:**
  1. Does **not** auto-commit (explicit staging only).
  2. Runs `npm run check:worker`
  3. Runs `npm run check:security`
  4. Runs `git push -u origin <current-branch>` if both checks pass.
- **Logs:** `D:\Vibe\auto-push\logs\ktn.log` (Desktop shortcut: `Mo Log AutoPush.lnk`).

## Guidelines for AI Assistants
- Do **not** ask the user to manually click `Push KTN.lnk` or run `push-ktn.bat`.
- Once a `git commit` finishes, assume the background check & push pipeline has been triggered automatically.
- Only ask the user to check `ktn.log` if a check or push appears to have failed.
