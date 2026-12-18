# How we work: the lead, lanes and agents

Several Claude Code sessions build Hatch at once without stepping on each other. Agreed 2026-12-18.

## Who does what

- **You (the owner)** decide what gets built and how it should look and behave. You talk to each session directly.
- **The lead session** works in the main checkout on `main`. It merges finished lanes, generates migrations on `main`
  when needed, keeps `docs/decisions.md`, `docs/roadmap.md` and `docs/features.md` in order, sets up new lanes, and is
  where cross-cutting questions go ("the Console needs X from the admin"). It also does small jobs directly.
- **A lane** is a session on one issue (e.g. `ai-photos` for #11), in its own worktree (a separate checkout), on branch
  `lane/<name>`, with its own dev server port and its own local database. It never touches `main` or another lane.
- **Subagents** are helpers any session can start for a contained job: research, a review, a self-contained fix.
  They report back to the session that started them, never to you.

Split lanes **by feature (issue), not by area**: a feature that touches the Console and the admin belongs to one lane.
Two or three lanes at once is the sweet spot; beyond that, reviewing and answering them becomes the bottleneck.

## A lane's life

1. **Start** (lead or you, from the main checkout): `npm run lane -- ai-photos 11`. It makes
   `../project-hatch-lanes/ai-photos` on `lane/ai-photos` from the latest `main`, copies `.dev.vars`, installs packages,
   seeds a fresh local database and picks a port (4401, 4402…, saved in `.lane.json`).
2. **Open its session** with the command it prints, which carries the brief as the first prompt:
   `cd ../project-hatch-lanes/ai-photos && claude "You're the ai-photos lane: work on #11. Read docs/working.md."`
3. **Work:** commit on the lane branch as often as you like (by path). Push the branch (`git push -u origin HEAD`)
   to get the checks run and to have a backup. Schema changes: edit `schema.ts` and run `npm run lane:sync`, which
   makes a local migration and rebuilds the lane's database; don't commit migration files until hand-off.
4. **Keep up with main** whenever the lead says main has moved (or before anything big): `npm run lane:sync`. It
   rebases onto `origin/main`, installs packages if they changed, regenerates the lane's migration on top of main's and
   rebuilds the local database from the demo seed (a lane's local data is throwaway).
5. **Hand off:** `npm run lane:sync`, then commit the migration it reports (if any), give any new decision the next
   free number in `docs/decisions.md` (written as "D?" until now), run `npm test` and `npx tsc --noEmit`, push the
   branch, and tell the owner "ready to merge" with a short summary: what changed, how it was checked, anything left.
6. **Merge** (lead, when the owner says so):
   ```
   git pull --rebase
   git merge --ff-only lane/ai-photos     # refuses if main moved: the lane runs lane:sync again
   npm test && npx tsc --noEmit
   git push
   npm run db:migrate:local
   ```
   Then tell any other lanes that main moved. `npm run lane -- remove ai-photos` when the lane is finished (it keeps an
   unmerged branch and refuses if there's uncommitted work). `npm run lane -- list` shows every lane, its port and how
   far ahead or behind main it is.

## Shared things and how clashes are avoided

| Shared | Rule |
|---|---|
| Migrations (`migrations/`) | Generated on top of the latest `main` only: `lane:sync` in a lane, `db:generate` on main. The lead merges one lane at a time with `--ff-only`, so numbers can't collide. CI checks the sequence (`scripts/check-migrations.ts`). Avoid renaming columns in a lane: drizzle-kit asks about renames interactively; leave renames to the lead. |
| Decisions (`docs/decisions.md`) | Written as "D?" while working; numbered at hand-off, after syncing. |
| Roadmap, features, CLAUDE.md | Lanes update their own feature's lines only; the lead tidies the rest. Conflicts show up in `lane:sync` and are small. |
| Local database, dev server | Each lane has its own (`.cloudflare/state` in its folder, port in `.lane.json`). The main checkout's server is on 4380, which the tunnel, tablets and printer point at. |
| Secrets (`.dev.vars`) | Copied into each lane when it's made; change them in the main checkout and copy again. |
| Real devices (Square card machine, printer, kiosk tablets) | They talk to the main checkout's server (4380). Test hardware from the lead, or after merging. |

## Seeing and steering sessions

- **One terminal tab per session** (Windows Terminal, WSL profile), named after the lane. You read each one and answer
  its questions there, so two lanes asking things at once never pile up in one place.
- Sessions don't message each other. When one needs something from another, it tells you, and you (or the lead) pass it
  on. When a lane is ready, it says so in its own tab; you tell the lead "merge ai-photos".
- The checks run on every pushed branch (GitHub → Actions), so you can see a lane's state without asking it.

## Machine setup (WSL, done once)

The project lives on the Linux filesystem in WSL2. Files there are fast, the dev server sees changes by itself (no
restarts), and worktrees are cheap. (The old setup, a dev container on a Windows folder, had no file watching, so the
server needed a restart after every change; `.devcontainer/` still works if ever needed.)

1. **WSL with mirrored networking**, so tablets, the printer and the Cloudflare Tunnel reach the dev server as before. In
   `%UserProfile%\.wslconfig` (create it):
   ```
   [wsl2]
   networkingMode=mirrored
   ```
   Then in PowerShell: `wsl --install -d Ubuntu` (skip if installed), and `wsl --shutdown` after editing the file. If a
   tablet can't connect later, allow port 4380 through Windows Firewall.
2. **Tools, in Ubuntu:**
   ```
   sudo apt update && sudo apt install -y git unzip build-essential
   curl -fsSL https://fnm.vercel.app/install | bash   # then open a new terminal
   fnm install 24 && fnm default 24
   curl -fsSL https://claude.ai/install.sh | bash     # Claude Code
   ```
   Install the GitHub CLI (`gh`) by following cli.github.com's Linux steps, then `gh auth login`. Set Git's
   name and email to the ones you use on Windows (`git config --global user.name …`, `user.email …`).
3. **The code:**
   ```
   mkdir -p ~/code && cd ~/code
   git clone https://github.com/mrdarrengriffin/project-hatch.git && cd project-hatch
   ```
4. **Your local files that aren't in git**, copied from the Windows copy (`/mnt/c/Users/<you>/code/project-hatch`):
   `.dev.vars`, `.private/` (AI photo lab), `public/lab/` (design lab), `.cloudflare/state/` (your local database: keeps
   the Square connections and paired devices) and `dev-login.txt` if you use it:
   ```
   W=/mnt/c/Users/<you>/code/project-hatch
   cp $W/.dev.vars .
   cp -r $W/.private .
   cp -r $W/public/lab public/
   mkdir -p .cloudflare && cp -r $W/.cloudflare/state .cloudflare/
   ```
5. **Install and check:**
   ```
   npm ci && npx playwright install --with-deps chromium && npm run generate-types
   npm run db:migrate:local && npm test && npm run dev
   ```
   The app is at http://localhost:4380 as before.
6. **Claude Code's memory** for this project is kept per folder. Copy it across so the new folder starts with it:
   from `C:\Users\<you>\.claude\projects\C--Users-<you>-code-project-hatch\memory` to the matching folder under
   `~/.claude/projects/` in WSL (it appears after the first `claude` run in `~/code/project-hatch`).
7. Keep the Windows copy until everything works, then archive it.

VS Code: install the WSL extension and run `code .` in `~/code/project-hatch`. Recommended extensions: Astro and
Vitest (tests in the Testing panel).
