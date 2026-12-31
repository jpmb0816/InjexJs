# InjexJs

**Version 1.0.0** · Released December 30, 2026 · Chrome 120+

InjexJs runs your JavaScript on websites you choose. Group scripts by site, edit them locally, review individual updates or update an imported GitHub repository in one click. The extension runs without a remote service or a scheduled updater.

[Download v1.0.0](https://github.com/jpmb0816/InjexJs/releases/tag/v1.0.0) · [Release history](CHANGELOG.md) · [Developer guide](DEVELOPMENT.md)

| Choose | Download | Next step |
| --- | --- | --- |
| Windows setup | [InjexJs-Setup.exe](https://github.com/jpmb0816/InjexJs/releases/download/v1.0.0/InjexJs-Setup.exe) | Run setup, then finish in Chrome |
| Manual install | [InjexJs.zip](https://github.com/jpmb0816/InjexJs/releases/download/v1.0.0/InjexJs.zip) | Extract the archive and load the extension folder |
| Edit the extension | [Source code](https://github.com/jpmb0816/InjexJs/tree/v1.0.0) | Follow the developer guide |

The Windows installer is unsigned. Compare the SHA-256 of your download with [SHA256SUMS.txt](https://github.com/jpmb0816/InjexJs/releases/download/v1.0.0/SHA256SUMS.txt). In PowerShell run `Get-FileHash .\InjexJs-Setup.exe -Algorithm SHA256` from your downloads folder. Substitute InjexJs.zip for the manual package.

Your previous Script Injector library is separate. Disable duplicate scripts if you use both.

## Windows installer

Run **InjexJs-Setup.exe**. Setup installs this version offline for the current Windows user. After installation, open chrome://extensions in Chrome, enable **Developer mode**, click **Load unpacked** and paste the folder shown in Setup. Under **Details**, enable **Allow User Scripts**. Upgrades keep the existing installation folder and Chrome library. For a new installation the folder is %LOCALAPPDATA%\InjexJs\extension.

If you loaded the extension from another folder before, Chrome treats the new path as a separate extension. Keep your original copy until you have recreated your library and keys. Avoid enabling duplicate scripts. To keep your existing development library, continue using your original folder.

For future installer updates, run the newer installer in place and click **Reload** on the installed InjexJs card in Chrome. Run the same installer to repair missing files. Setup creates no scheduled tasks. The Start menu contains the folder, guide and uninstaller. To uninstall, use Windows Installed apps, then remove the corresponding Chrome card only if you are ready to delete that library and vault.

To rebuild from the project root, install Inno Setup 6 and run the following PowerShell command.

    powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\installer\build.ps1

## Manual ZIP installation

1. If using the ZIP, extract it into a permanent folder.
2. Open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**, and select the **extension** folder (the folder containing manifest.json).
3. In the extension's **Details**, enable **Allow User Scripts** if shown. Keep Developer mode enabled on older Chrome versions.
4. Open the extension and follow the steps below to try it on example.com.

## Run and edit your first script

1. Open **Library → New group**. Name the group **Examples**, enter `example.com` as its URL pattern and click **Save group**.
2. Click **Add script** beside Examples. Name the script, keep the generated header and replace the sample console message with `document.title = "OK " + document.title`.
3. Review the code, leave **Use group URL patterns** checked, enable **Run on matching pages** and click **Save script**. Visit [example.com](https://example.com/) in a new tab. Its title should start with OK.
4. Choose **Edit** beside the script. Keep the commented header and replace the last line with the following JavaScript.

```js
document.title = '[Demo] ' + document.title
```

5. Save and reload the website. The title now begins with **[Demo]**. The library shows **Customized**. Saving edits changes only the local copy. It does not change your local source file or push code to GitHub.
6. Switch off the script or its group and reload to restore the original title.

To start from scratch, skip **Open file**, edit the template and fill in the name. For a self-contained script, use standard browser APIs. The extension wraps each script in a function. Code runs in the same JavaScript environment as the page and can read or change content there. Review imported code and narrow the target URLs before enabling it.

## Appearance and search

Choose **System**, **Light** or **Dark** with the theme buttons at the top of the popup and library, or under **Settings → Appearance**. System follows your device and is the default. The choice applies to every InjexJs page, including the code editor, and stays in this Chrome profile.

Use the search box in **Library** to filter by script, group or site. Switches save immediately. Reload the website to apply them.

## Choose the injection sequence

Open **Library → Injection order**. Move groups and scripts with the arrows. **Save order** commits all moves together. **Cancel** discards them. Reload the website to run the new sequence.

- Each script uses either the group list or its own patterns. A custom list replaces the group list and can match an entirely different site. Pausing the group still pauses every member.
- A shared badge counts scripts in the same group with an identical normalized pattern, including paused scripts. Paste a complete page URL in the preview to see the enabled sequence, including different patterns that overlap.
- For example, let **Core** inherit the group's `example.com` rule, give **Cart** the pattern `https://example.com/cart/*` and give **Tools** the pattern `tools.example.net`. Put Core above Cart. On `https://example.com/cart/1`, Core starts first and Cart starts second. Only Tools runs on `https://tools.example.net/`.
- A script starts once even if two of its patterns match. The sequence controls start order. If a dependency loads asynchronously, later scripts must wait for its own readiness signal.

## Local script data

Add `// @storage local` inside a userscript header to enable `injector.storage`. The promise-based methods are `get(key)`, `getAll()`, `getAll(keys)`, `set(key, value)`, `setMany(records)` and `remove(key)`. Store JSON values. Use `onChange(key => ...)` or `onChanges(keys => ...)` to follow writes from other tabs.

Records stay in this Chrome profile under the installed script ID and website origin. Updating the same library entry preserves data. Deleting and reimporting a script creates a different ID. Code backups exclude script data. Uninstalling InjexJs deletes extension storage. The unlimitedStorage permission allows large ticket histories beyond Chrome's normal local storage quota.

Scripts run in the page. The matching site can observe and interact with storage messages. Only enable this feature on trusted sites and keep passwords, tokens and other secrets out of script records.

## Back up and restore code

1. In **Library**, select **Versions** beside a script. The number counts saved backups. **View** shows source and **Download** saves an individual JavaScript file.
2. Enter an optional label, click **Back up current** and then **Apply changes**. Automatic copies are made before saved code changes, updates and restores. Older code from before this feature cannot be recovered automatically.
3. Choose **Restore**, confirm, and check the proposed active version. **Apply changes** saves it and keeps the displaced code as a backup. The current group, URL selection, key, description, switches and list order stay in place.
4. **Delete** removes an individual backup after confirmation and **Apply changes**. **Cancel** discards pending changes. Deleting the script deletes its history too. Download important versions before removing a script or uninstalling.

Backups use local Chrome storage. If space runs low, download and delete older copies. The GitHub version is the installed upstream version even if a local edit changes the header.

## Managing scripts

- Create groups with a name, description and one site pattern per line. Use `example.com` for both HTTP and HTTPS, `*.example.com` for the domain and subdomains, or `https://example.com/orders/*` for a path prefix. A trailing slash alone matches that exact path. Use `*://*/*` only if you intend to run on every HTTP and HTTPS site.
- Scripts inherit group targets by default. Uncheck **Use group URL patterns** to replace them with the script's own list. Imported @match lines prefill this list. Review the effective targets before enabling. Regex patterns from the original injector need conversion.
- Paste or write code, load a local file, or use **Load URL** with a GitHub file link or a direct HTTPS link without redirects. Only install code you trust. Scripts run in the page's main JavaScript world at document idle on top-level page loads. Reload existing tabs after changes. Turning a script off stops future injections. It does not undo previous page changes.
- New scripts start disabled. Group switches pause all members without changing individual choices. Move scripts through **Edit → Group** before deleting a group.
- The offline Ace editor supports highlighting, indentation and basic suggestions with Ctrl+Space. Changing existing code marks it **Customized**. Editing only descriptions or targets leaves this badge unchanged. Name and description fields are local labels initialized from the header.
- Library data lives in local Chrome extension storage. Uninstalling removes it. There is no cloud sync, dependency manager, GM API, CSS injector or automatic migration.

## GitHub repository imports

1. In **Library**, choose **Import repository**. Enter `owner/repository` or the repository's GitHub URL. Leave the branch blank to use the default branch. For private repositories, choose an unlocked key with Contents read access.
2. Select a group or enter URL patterns for a new one. **Scan repository** lists all regular `.js` files recursively, including `.user.js`. Deselect build tools, libraries or other files you don't want to run.
3. Click **Import selected**. New scripts start paused unless you check **Run new scripts**. They inherit the group's URL patterns. Selected dependencies identified by `@depends` and `@id` load before their dependents among new files. Check **Injection order** when combining them with existing entries.
4. Use **Check** beside one script to review its update. **Check & update** beside the repository installs eligible updates immediately across groups on this PC, including paused scripts. It backs up customized code before replacement. Use **Ignore future GitHub updates** to exclude an entry. Reload matching tabs to run the new code.
5. **Add files** rescans the branch for additions. Removed or renamed files stay installed. Failed checks leave that script unchanged. Use **Versions** to restore an earlier copy.

Keep **Link matching local @id entries** selected to preserve the code, IDs and stored data of matching local scripts in the destination group. The bulk updater skips upstream releases that drop `@storage local`. Review those manually.

## GitHub releases

Use the commented header generated by **New script**. Publish the whole file to a public or private GitHub repository. Use a branch link such as `https://github.com/OWNER/REPO/blob/main/example.user.js` or its raw equivalent. Links pinned to a commit cannot track later branch changes.

For private files, create a [fine-grained personal access token](https://github.com/settings/personal-access-tokens/new) for the repository owner, select only that repository, and grant **Contents** read access. Leave the key selector on **Public / no saved key** for public files.

### Reusable keys

1. Open **Settings** from the popup or library and create a vault with a unique passphrase of at least 12 characters. Keep the passphrase in a password manager.
2. Enter a descriptive key name and paste your token into the password field. Click **Save key**. Never use a secret as a key name.
3. Paste a GitHub file link into **New script**, select the saved key and click **Load URL**. Choose that same key for any other script it can access. Use **Edit** to change a script's selection. Selecting the public option unlinks just that script.
4. **Replace** rotates a key for every linked script. **Delete** removes it locally and unlinks its scripts. Revoke old tokens on GitHub separately.
5. Choose **Lock now** to stop future use until you unlock with the passphrase. Restarting Chrome or reloading the extension clears the unlock session. While locked, public checks and installed scripts continue to work. Unlock in Settings and click **Check updates** for private files.

**Enter a new token** in the script editor saves a named key if unlocked. Otherwise it permits a one-time import only. If you forget your passphrase, **Remove all saved keys** resets the vault without deleting your scripts. Create a new vault and relink the scripts.

**Migrating from a development build with plaintext tokens** — Open Settings to encrypt existing plaintext tokens or remove them before saving other edits. Identical tokens share one imported key. Older copies may remain in backups or browser storage history. Rotate previously unencrypted tokens on GitHub for extra protection.

The vault stores encrypted tokens in local extension storage using AES-256-GCM with a random IV per write and PBKDF2-SHA-256 with 600,000 iterations and a random salt. The derived key is held in Chrome session storage while unlocked. Key names, script data and links remain visible. This protects saved tokens at rest but cannot secure a compromised browser or machine. Revoke compromised or unused tokens on GitHub. Never put a token in the script header or URL. Authenticated downloads use the GitHub Contents API. Use a simple branch name like main or encode slashes in the branch name as %2F.

Increment @version with each release. Integers and dotted numbers such as 1.10.0 are supported. Update @released and @changelog too. Single GitHub file imports require a numeric @version. Repository imports track content changes for files without numeric versions. Once a numeric version is installed, only higher versions qualify. The header must precede the code. The editor shows author, homepage, date, license and changelog when supplied.

The popup checks eligible GitHub files on open by default. Disable **Check on open** for manual checks only. **Check updates** works in both views. No timer runs. The progress bar tracks completed checks. **Cancel check** stops outstanding requests and keeps completed results. You can also cancel a pending import or update review. A check downloads the file to read its header. **Review** loads the latest code again. **Install update** replaces the code, after backing up the previous version, with an extra confirmation for customized copies. Group, URL rules and enabled state stay intact. Editing the local @version does not change the installed GitHub version used for comparison. Select **Ignore future GitHub updates** in Edit to skip a script until you clear that option. Local files and other HTTPS imports are one-time copies.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Nothing runs | Enable Allow User Scripts, the group and the script. Confirm Chrome grants site access and reload the target page. Browser settings pages are outside the supported URL rules. |
| A script runs on the wrong page | Check group inheritance. Turning it off replaces the group's patterns with the script's list. A bare domain applies to all paths. |
| A private file fails to load | Unlock the vault, verify the linked key, repository, branch and file path, and check token expiry and Contents permission. Use a file link, not a folder link. |
| No update appears | Check for a higher numeric @version near the start of the file. Check that the script came from GitHub, tracks a branch and has updates enabled. |
| An update would overwrite edits | Copy local changes somewhere safe before installing. Automatic backups are available in Versions. There is no automatic merge. |
| Library appears empty | Check the Chrome profile and the folder loaded in Chrome. Avoid removing an existing copy until you have saved any scripts you need. |
| A page changes without a full reload | Single-page navigation does not automatically trigger a new document injection. Reload the page to test. |

## Development

No build is needed. The extension includes the Ace editor and [Lucide](https://lucide.dev) icons with their licenses. From this directory run `node --test dev/core.test.mjs dev/vault.test.mjs` for parser and vault tests with recent Node.js. For the browser test run `npm ci --prefix dev`, install Playwright's matching Chromium via `node dev/node_modules/playwright-core/cli.js install chromium`, then run `node dev/smoke.cjs` and `node dev/ui-smoke.cjs`. The tests use a disposable browser profile and mocked network responses. See the [developer guide](DEVELOPMENT.md) for the full list.
