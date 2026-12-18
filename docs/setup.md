# Setting up a machine

Hatch is developed in WSL2 (Ubuntu) on Windows, with the code on the Linux filesystem: files are fast and the dev server
picks up changes by itself. Any Linux or macOS machine with Node 24 works the same way from step 2.

1. **WSL with mirrored networking**, so tablets, the printer and the Cloudflare Tunnel reach the dev server. In
   `%UserProfile%\.wslconfig`:
   ```
   [wsl2]
   networkingMode=mirrored
   ```
   Then in PowerShell: `wsl --install -d Ubuntu` (skip if installed), and `wsl --shutdown` after editing the file. If a
   tablet can't connect, allow port 4380 through Windows Firewall.
2. **Tools, in Ubuntu:**
   ```
   sudo apt update && sudo apt install -y git unzip build-essential
   curl -fsSL https://fnm.vercel.app/install | bash   # then open a new terminal
   fnm install 24 && fnm default 24
   ```
   Install the GitHub CLI (`gh`) from cli.github.com's Linux steps, then `gh auth login`. Set Git's name and email.
3. **The code:**
   ```
   mkdir -p ~/code && cd ~/code
   git clone https://github.com/mrdarrengriffin/project-hatch.git && cd project-hatch
   ```
4. **Local files that aren't in git:** `.dev.vars` (secrets; the names are the `bindings.secret()` entries in
   `cloudflare.config.ts`: the Square ones, plus `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_AI_TOKEN` for AI menu photos,
   which otherwise say the photo service didn't respond), and if you have them, `.private/` (AI photo test material), `public/lab/` (design lab) and
   `.cloudflare/state/` (a local database to keep).
5. **Install and check:**
   ```
   npm ci && npm run generate-types
   npm run db:reset:local && npm test && npm run dev
   ```
   The app is at http://localhost:4380 (from then on, `npm run db:migrate:local` after pulling). For screenshots with
   Playwright: `npx playwright install --with-deps chromium`.

VS Code: install the WSL extension and run `code .` in `~/code/project-hatch`. Useful extensions: Astro, and Vitest
(tests in the Testing panel).
