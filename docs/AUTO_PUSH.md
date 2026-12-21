# Auto-Push Setup (Local Windows)

This repository uses an event-driven Git `post-commit` hook on Windows:

- **Hook:** `.git/hooks/post-commit` (local, not tracked by Git) + **Commit Watcher:** `D:\Vibe\auto-push\watch-commits.ps1` (monitors `.git/logs/HEAD` every 3s outside sandbox so commits made by Gemini Desktop also trigger auto-push).
- **Script:** `D:\Vibe\auto-push\auto-push.ps1 -Repo ktn` (runs hidden in background).
- **Behavior:**
  1. Does **not** auto-commit (explicit staging only).
  2. Runs `npm run check:worker`
  3. Runs `npm run check:security`
  4. Runs `git push -u origin <current-branch>` if both checks pass.
- **Logs:** `D:\Vibe\auto-push\logs\ktn.log` (Desktop shortcut: `Mo Log AutoPush.lnk`).

## Guidelines for AI Assistants
- Do **not** ask the user to manually click `Push KTN.lnk` or run `push-ktn.bat`.
- After `git commit` finishes, **do not end your turn immediately**: wait **15 seconds**, then read `D:\Vibe\auto-push\logs\ktn.log` to verify `[OK]` or `[LOI]` (if not finished yet, wait another 15s, up to 45s max).
- Once `[OK]` appears, proceed to check `D:\Vibe\auto-push\logs\ktn-live-status.txt` (do **not** run `curl` or `check-ktn-live.ps1`).
- Only ask the user to intervene if `ktn.log` shows `[LOI]` or no `[OK]` after 45s.
