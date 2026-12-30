# InjexJs release history

## [v1.0.0](https://github.com/jpmb0816/InjexJs/releases/tag/v1.0.0) · December 30, 2026

First release of InjexJs for Chrome 120 and later.

- Organize JavaScript into groups with descriptions and switches. Inherit group URL patterns or choose different targets per script.
- Write scripts in the bundled Ace editor with syntax highlighting, indentation and autocomplete. Import local files, direct HTTPS links and GitHub files.
- Check GitHub versions on popup open or manually. Review updates before installation, flag customized copies and ignore updates per script.
- Store reusable GitHub tokens in a local passphrase-protected vault.
- Install from an offline Windows installer or a portable ZIP.

### Installation

Download **InjexJs-Setup.exe** for Windows or extract **InjexJs.zip** into a permanent folder. In Chrome, open `chrome://extensions`, enable Developer mode, select **Load unpacked** and choose the **extension** folder. Enable **Allow User Scripts** in Details if available. The [guide for this version](https://github.com/jpmb0816/InjexJs/blob/v1.0.0/README.md) includes a test script and troubleshooting.

### Limits

Only top-level HTTP and HTTPS pages are targeted. Scripts execute at document idle. The library is local to the Chrome profile. A new unpacked folder can create a separate library. There is no scheduled update task. The Windows installer is unsigned. SHA256SUMS.txt lists the hashes of both downloads.
