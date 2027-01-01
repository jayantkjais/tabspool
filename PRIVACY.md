# What Tabspool stores

Tabspool reads a list that you paste, choose or drop. It parses the text on your computer. It never requests a listed website, favicon or tracker to build the review screen. Opening a batch in the extension contacts the sites you chose, just like opening those addresses yourself. A created tab counts as opened even if the site fails to load.

## Regular use

The Chrome extension asks for **storage**. It stores one compressed list and progress in `chrome.storage.session`. Closing the workbench tab keeps this state for the current session. Disabling, reloading or updating the extension or restarting Chrome clears it. See [Chrome’s storage documentation](https://developer.chrome.com/docs/extensions/reference/api/storage#property-session). Save a JSON copy before doing any of those things.

The web page and standalone HTML keep lists in page memory. Closing or reloading ends the session. Your browser may keep a page in its back/forward cache. Use **Clear list** when you’re done. The site host receives a normal page request when you visit. After loading, the page needs no network access to compare files or generate exports. The download link opens GitHub only if you follow it. All editions can remember your color theme. None uses accounts, a sync service or analytics.

## Optional access to open tabs

**Compare lists** needs no access to open tabs. A pasted draft stays in page memory while you switch import modes or temporarily cover it with a file. Starting a new review clears the drafts. The comparison saves the row numbers that match the second list. It does not keep that second file in your backup.

**Skip tabs already open** and **Back up open tabs** need Chrome’s optional `tabs` permission. This allows access to tab URLs and titles. Tabspool reads regular windows and ignores incognito tabs and unsupported addresses. Its manifest grants no access to page contents and includes no content scripts. See [Chrome’s tabs API](https://developer.chrome.com/docs/extensions/reference/api/tabs#permissions).

Turn the checkbox off to remove this permission. A one-time window backup releases the permission after reading the windows unless you already have live comparison enabled. If the page is interrupted during the grant, check the extension’s permissions in Chrome.

## Your files

Use **Clear list** to remove the current queue and its progress. This leaves existing tabs, your clipboard and downloaded backups alone. The JSON, bookmarks HTML and text files you download are unencrypted. They can include private page titles, search terms and links that grant access to accounts or documents. Review them before sharing. A JSON backup preserves the list and decisions, without cookies, passwords from browser storage, history, form fields or page contents.

**Copy ready URLs** places the selected web addresses on your system clipboard. Clipboard history and synchronization may retain them. **Paste** reads the clipboard only on request. If copying is blocked, Tabspool shows selected text for manual copying.

If you report a bug, please use an example list with safe addresses. Never attach your personal session or a private URL to an issue.
