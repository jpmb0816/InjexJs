# Developing InjexJs

The extension runs directly from the **extension** directory. Chrome loads its HTML, CSS and JavaScript without a build server. The checked-in Ace bundle and Lucide icons include their licenses. Node.js is needed for the tests. Windows, PowerShell and Inno Setup 6 are needed to build the installer.

## Run a development copy

Use a Chrome profile reserved for testing. A separate profile keeps experiments out of your main script library. For a private repository, use an account with access.

```powershell
git clone https://github.com/jpmb0816/InjexJs.git
Set-Location InjexJs
git switch -c my-change
```

1. Open the project folder in your editor. In Chrome 120 or later, open `chrome://extensions`, turn on **Developer mode**, select **Load unpacked** and choose the cloned **extension** folder.
2. In Details, enable **Allow User Scripts** if available. Pin InjexJs, open **Library** and follow the first-script walkthrough in [README.md](README.md).
3. Edit the source files below. For a first change, adjust the new-script template in `extension/core.js`. Save, click **Reload** on the extension card and reopen the library. Click **New script** to inspect the new template. Existing saved scripts keep their own code.
4. Reload matching website tabs after changes to injected code. Reloading the extension also locks the vault. Keep the same checkout path to retain local extension data.

## Source map

| File under extension/ | Responsibility |
| --- | --- |
| manifest.json | Extension version, permissions, minimum Chrome version and entry points |
| popup.html, library.html, app.js | Popup, library, switches and update checks |
| manage.js | Injection order preview, reordering and backup management |
| dialogs.js | Group and script forms, import, Ace editor, update review |
| core.js | UserScript headers, version comparison, URL rules, downloads and registration definitions |
| worker.js | Serialized writes, revision checks and Chrome user script registration |
| settings.html, settings.js, vault.js | Key management, passphrase handling and local encryption |
| updates.js | Saved updates waiting to be accepted or denied, and their details |
| guide.html, guide.js | Offline Help opened by the ? button, with its search. Add a topic as a `details.topic` with search words in `data-keys` |
| theme.js | System, light and dark theme choice, loaded before the first paint |
| ui.js, icons.js | Shared buttons, theme picker, confirmations, inline errors and Lucide icons |
| style.css, icons/ | Theme colors, presentation, extension artwork and the icon license |
| ace/ | Vendored editor and license |

The UI reads the local library and sends edits to the worker. The worker rejects stale revisions and reconciles enabled registrations with the Chrome userScripts API. If a save fails, it attempts to restore the previous registrations. Enabled scripts form one ordered registration for each combination of @run-at stage and world, with a union of target patterns. Regex rules register the site they start with, or every site if it cannot be determined. Each source checks its own effective URL rules before running. Never embed credentials in script source. The library uses the same rule compiler for the sequence preview. Version snapshots contain code, version, customization state, label, ID and time. They are stored together with the library. Keep tokens and extension data out of script code. Changes to the vault authentication prefix or key derivation need a migration that can read existing records.

## Debug

- Right-click the popup and choose **Inspect** to keep it open while debugging checks. Use the library tab's DevTools for dialogs and the editor.
- Open the extension card's **service worker** link for registration failures. Use the website's console for errors thrown by a user script.
- If two library tabs edit the same revision, copy unsaved edits somewhere safe before reloading the stale tab.
- Inspect network status codes without sharing Authorization headers, private URLs, screenshots of secrets or storage dumps.

## Tests

Run from the repository root with a recent Node.js release (tested with Node 26). The unit tests use Node's built-in test runner.

```powershell
node --test dev/core.test.mjs dev/headers.test.mjs dev/repositories.test.mjs dev/vault.test.mjs
npm ci --prefix dev
node dev/node_modules/playwright-core/cli.js install chromium
node dev/smoke.cjs
node dev/repo-smoke.cjs
node dev/storage-smoke.cjs
node dev/ui-smoke.cjs
node dev/run-smoke.cjs
```

The browser test uses the pinned Playwright Chromium, a disposable profile, fake tokens and mocked GitHub and website responses. It checks import, injection, URL overrides, customization, review, ignored updates, lock and unlock, key replacement, unlinking, version restore, cancellation, overlapping rules and execution order. It does not exercise a live private repository. To test one manually, use a dedicated example file and a limited read-only token. Change the remote header version and confirm the local copy changes only after approval.

`dev/run-smoke.cjs` covers regex matches, @run-at, @inject-into, group switches and @match imports. `dev/ui-smoke.cjs` covers themes, switches, search, the editor and confirmations. Set the `SHOTS` environment variable to an existing folder to save screenshots of each screen in both themes. The browser tests use separate profiles and can run at the same time.

Colors are CSS variables at the top of `extension/style.css`, with dark values under `:root[data-theme=dark]`. Use those variables for new styles. To add an icon, copy the inner SVG markup of a [Lucide](https://lucide.dev) icon into `extension/icons.js`. Use it with `icon(name)` in scripts or `data-icon` in HTML.

The app icon is drawn by `dev/make-icons.cjs`. Edit the shapes there and run `node dev/make-icons.cjs` to write every size. The installer icon is built from the same files.

The Ace version is pinned in dev/package-lock.json. After upgrading it, copy ace.js, mode-javascript.js, ext-language_tools.js, theme-github_light_default.js and theme-tomorrow_night.js from dev/node_modules/ace-builds/src-min-noconflict into extension/ace, refresh the license and rerun the tests.

## Build and release

1. Update the version in `extension/manifest.json`, dates and download links in README.md and the top entry in CHANGELOG.md. The example's @version belongs to the example script. It is independent of the extension version.
2. Run the tests above. On Windows install Inno Setup 6, then run the following from the repository root.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\installer\release.ps1
```

The script creates **dist/InjexJs-Setup.exe**, **dist/InjexJs.zip** and **dist/SHA256SUMS.txt**. The installer reads the manifest version, embeds the runtime files, guide and example, and retains the Windows application ID for upgrades. The ZIP also includes the developer guide and release history. Keep dist, development dependencies and credentials out of Git.

3. Inspect the changes with `git status` and `git diff`. Verify the ZIP in a clean profile and the installer in a disposable Windows account. Check installation, in-place repair and uninstall. Release builds are unsigned unless a maintainer signs them separately. If signed, regenerate the checksums after signing.
4. Commit reviewed changes to main, push and create an annotated tag matching the manifest. Publish a GitHub release from the tag with the new changelog entry and all three assets. Verify the tag commit and compare downloaded SHA-256 hashes to the build. Use a new version for subsequent releases.

```powershell
$version = (Get-Content -Raw extension/manifest.json | ConvertFrom-Json).version
git tag -a "v$version" -m "InjexJs v$version"
git push origin main "v$version"
gh release create "v$version" dist/InjexJs-Setup.exe dist/InjexJs.zip dist/SHA256SUMS.txt --verify-tag --title "InjexJs v$version" --generate-notes
```

Edit the generated notes to include the release date, changes, installation steps and known limitations.
