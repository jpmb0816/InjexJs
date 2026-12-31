# InjexJs release history

## [v1.4.0](https://github.com/jpmb0816/InjexJs/releases/tag/v1.4.0) · December 31, 2026

- Choose **Deny once** to hide an update until the next check, or **Always deny** to skip every update of a script until you remove the rule. This replaces **Ignore future GitHub updates**, and scripts that used it keep their setting.
- See on each script whether it is denied once or always, by color, icon and text.
- Offer **Turn on** for the current page or an import only when all of its scripts are off, not after you switch one off.
- Undo denials from the script, or manage them all from the new **Denied** list in the popup and library.

### Upgrade

Run the new **InjexJs-Setup.exe** in place, or replace the files in your existing extension folder with those from **InjexJs.zip**. Click **Reload** on the InjexJs card in `chrome://extensions`, then reload open website tabs. Keep the same folder to retain your library and keys. Reloading locks the key vault.

- Updates denied in v1.3.0 count as **Denied once**, so the next check offers them again. Choose **Always deny** to keep skipping them.

For a first installation, follow the [guide for this version](https://github.com/jpmb0816/InjexJs/blob/v1.4.0/README.md).

### Limits

Only top-level HTTP and HTTPS pages are targeted. `@exclude`, `@require`, `@grant GM_...` and `@reload-on-disable` are not supported. The library is local to the Chrome profile. There is no scheduled update task. The Windows installer is unsigned. SHA256SUMS.txt lists the hashes of both downloads.

## [v1.3.0](https://github.com/jpmb0816/InjexJs/releases/tag/v1.3.0) · December 31, 2026

- Accept or deny each update, or all updates in a group. Updates stay marked on their scripts, even after closing the popup, until you decide.
- Point at an update mark to see versions, changes, release date, new sites and whether you edited the script. The toolbar icon counts waiting updates.
- Spot InjexJs by its new syringe icon.
- Follow the new **Get started** checklist from setup to the first running script.
- Import from GitHub in two guided steps. Create or unlock the key for a private repository right there.
- See in the popup which scripts run on the current page, turn them on or add one for that site.
- Test a page address while editing a script or group.
- Search Help with questions, header lines, error messages or misspelled words. Filter by topic or start a task directly.
- Tell groups and their scripts apart by color, icon and indentation.
- Confirm before **Check & update** installs anything. See old and new versions, spot scripts you edited and choose which to update.
- Check for updates only when you ask. Opening the popup no longer starts a check.
- Show or hide the details of every script in a group with one button.
- Fit more on screen with a more compact popup, library and dialogs.
- Read script details at full width in the popup, with the switch and buttons beside the name.

### Upgrade

Run the new **InjexJs-Setup.exe** in place, or replace the files in your existing extension folder with those from **InjexJs.zip**. Click **Reload** on the InjexJs card in `chrome://extensions`, then reload open website tabs. Keep the same folder to retain your library and keys. Reloading locks the key vault.

- **Check on open** is gone. Updates are checked only when you select a check button.
- Scripts you write yourself now start switched on. Imported repositories still start off.
- A group's switch shows off when none of its scripts are on.

For a first installation, follow the [guide for this version](https://github.com/jpmb0816/InjexJs/blob/v1.3.0/README.md).

### Limits

Only top-level HTTP and HTTPS pages are targeted. `@exclude`, `@require`, `@grant GM_...` and `@reload-on-disable` are not supported. The library is local to the Chrome profile. There is no scheduled update task. The Windows installer is unsigned. SHA256SUMS.txt lists the hashes of both downloads.

## [v1.2.0](https://github.com/jpmb0816/InjexJs/releases/tag/v1.2.0) · December 31, 2026

- Use every `@match` line of a script, including regular expressions. Repository imports no longer replace them with the group's patterns.
- Follow `@run-at` and `@inject-into`, or override them per script.
- Switch off group URL patterns to run every script in a group on its own sites.
- Collapse groups and script details in the popup and library.
- Turn all scripts in a group on or off with the group switch. Check, reload tabs, reorder, move or delete from the new group menu.
- Read the full offline guide from the ? button.
- Skip bulk updates that change where a script runs until you review them.
- See which header lines InjexJs does not use.

### Upgrade

Run the new **InjexJs-Setup.exe** in place, or replace the files in your existing extension folder with those from **InjexJs.zip**. Click **Reload** on the InjexJs card in `chrome://extensions`, then reload open website tabs. Keep the same folder to retain your library and keys. Reloading locks the key vault.

- Scripts already in your library keep their current URL patterns. To use `@match` instead, clear **Use group URL patterns** in the group, or choose **Use @match from code** in a script.
- Scripts that already contain `@run-at` or `@inject-into` now follow those lines. Set **Run at** or **Inject into** in the editor to override them.
- The group switch now changes every script in the group. Deleting a group also deletes its scripts and backups, after a confirmation.

For a first installation, follow the [guide for this version](https://github.com/jpmb0816/InjexJs/blob/v1.2.0/README.md).

### Limits

Only top-level HTTP and HTTPS pages are targeted. `@exclude`, `@require`, `@grant GM_...` and `@reload-on-disable` are not supported. The library is local to the Chrome profile. There is no scheduled update task. The Windows installer is unsigned. SHA256SUMS.txt lists the hashes of both downloads.

## [v1.1.0](https://github.com/jpmb0816/InjexJs/releases/tag/v1.1.0) · December 31, 2026

- Import JavaScript files from a public or private GitHub repository. Choose files, link matching local scripts and rescan for additions.
- Check one script, or update an imported repository in one click with automatic backups.
- Let trusted scripts keep local data per website with `@storage local`.
- Choose a system, light or dark theme from the popup, library or Settings. The code editor follows it.
- Use a redesigned popup, library, settings page and dialogs with Lucide icons.
- Search the library by script, group or site.
- Save switches immediately without reloading the page.
- See errors inside the dialog where they happen, and confirm destructive actions in clearer dialogs.
- Open extension details directly when Allow User Scripts is off.
- Show editor suggestions above the script dialog.

### Upgrade

Run the new **InjexJs-Setup.exe** in place, or replace the files in your existing extension folder with those from **InjexJs.zip**. Click **Reload** on the InjexJs card in `chrome://extensions`, then reload open website tabs. Keep the same folder to retain your library and keys. Reloading locks the key vault.

For a first installation, follow the [guide for this version](https://github.com/jpmb0816/InjexJs/blob/v1.1.0/README.md).

### Limits

Only top-level HTTP and HTTPS pages are targeted. Scripts execute at document idle. The library is local to the Chrome profile. There is no scheduled update task. The Windows installer is unsigned. SHA256SUMS.txt lists the hashes of both downloads.

## [v1.0.0](https://github.com/jpmb0816/InjexJs/releases/tag/v1.0.0) · December 30, 2026

This replacement v1.0.0 supersedes the original download. Install the new files and reload InjexJs in Chrome, even if the existing copy already says 1.0.0.

- Back up code automatically before edits, GitHub updates and restores. Confirm before overwriting customized code. Name, inspect, download, restore and delete local versions.
- Arrange groups and scripts, identify shared patterns and preview the enabled injection sequence for a URL. Custom URLs work independently of group URLs.
- Track progress and cancel pending checks, imports or update previews.
- Organize JavaScript into groups with descriptions and switches. Inherit group URL patterns or choose different targets per script.
- Write scripts in the bundled Ace editor with syntax highlighting, indentation and autocomplete. Import local files, direct HTTPS links and GitHub files.
- Check GitHub versions on popup open or manually. Review updates before installation, flag customized copies and ignore updates per script.
- Store reusable GitHub tokens in a local passphrase-protected vault.
- Install from an offline Windows installer or a portable ZIP.

### Installation

Download **InjexJs-Setup.exe** for Windows or extract **InjexJs.zip** into a permanent folder. In Chrome, open `chrome://extensions`, enable Developer mode, select **Load unpacked** and choose the **extension** folder. Enable **Allow User Scripts** in Details if available. The [guide for this version](https://github.com/jpmb0816/InjexJs/blob/v1.0.0/README.md) includes a test script and troubleshooting.

### Limits

Only top-level HTTP and HTTPS pages are targeted. Scripts execute at document idle. The library is local to the Chrome profile. A new unpacked folder can create a separate library. There is no scheduled update task. The Windows installer is unsigned. SHA256SUMS.txt lists the hashes of both downloads.
