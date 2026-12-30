// ==UserScript==
// @name         Example page title
// @version      1.0.0
// @released     2026-12-30
// @author       Your name
// @homepageURL  https://github.com/your-name
// @description  Add a check mark to the example page title.
// @license      MIT
// @changelog    First release
// @match        https://example.com/*
// ==/UserScript==

document.title = '✓ ' + document.title
