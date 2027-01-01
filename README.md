# <img src="extension/mark.svg" width="36" align="absmiddle" alt=""> Tabspool

**Bring back the links your new browser missed.** Compare a OneTab export, browser bookmarks or pasted URLs with what you already saved. Download the missing bookmarks or reopen them a few at a time in Chrome.

**[Open Tabspool](https://jayantkjais.github.io/tabspool/)** · [Download the offline app](https://github.com/jayantkjais/tabspool/releases/latest/download/tabspool.html) · [Get the Chrome extension](https://github.com/jayantkjais/tabspool/releases/download/v0.3.1/tabspool-0.3.1.zip) · [Privacy](PRIVACY.md)

<a href="https://jayantkjais.github.io/tabspool/"><picture>
  <source media="(max-width: 600px)" srcset="docs/phone.jpg">
  <img src="docs/web.jpg" width="100%" alt="Recover links from a 17-tab reading list by comparing it with five URLs pasted from the new browser.">
</picture></a>

## Find the ten missing links

[Try the example in your browser](https://jayantkjais.github.io/tabspool/). Choose **Try a comparison** (**Try sample** on a phone), then **Review A without B**. Tabspool compares two saved lists without visiting the links.

To reproduce the example yourself, open **Compare lists**.

1. In **A · Recover from**, choose [reading-list.txt](examples/reading-list.txt). This is the older list with 17 tabs.
2. In **B · Already saved**, paste the five addresses in [already-saved.txt](examples/already-saved.txt) or choose the file.
3. Click **Find missing links**, then **Review A without B**. Five addresses match seven rows because two appear twice. The other **10 links** are ready to save.
4. Choose **Save 10 bookmarks**. Import that HTML file through your browser’s bookmark manager. **Copy ready URLs** gives you one address per line instead.

After **Review A without B**, try `1–2` in **Range**. The **Filtered list** now has one link ready and one row skipped. The **Full list** still shows five shared links across seven rows because it covers all 17 tabs. Clear the filter to save all ten missing links.

Both inputs accept a file or pasted text. To compare two files in one step, drop both on the page. Check which one is A before you pick a direction. If you only need to remove duplicates, start in **One list**.

<picture>
  <source media="(max-width: 600px)" srcset="docs/mobile-recovery.jpg">
  <source media="(prefers-color-scheme: dark)" srcset="docs/web-recovery.jpg">
  <img src="docs/recovery.jpg" width="100%" alt="Ten ready links, seven skipped rows and a choice of saving bookmarks or copying URLs.">
</picture>

<details>
<summary><strong>Follow the same comparison on a phone</strong></summary>

<p>
  <img src="docs/phone.jpg" width="31%" alt="Comparing a file and pasted links on a phone">
  <img src="docs/pair.jpg" width="31%" alt="List A has ten extra addresses. All addresses in B are already in A.">
  <img src="docs/mobile-recovery.jpg" width="31%" alt="Saving ten bookmarks or copying the URLs on a narrow screen">
</p>
</details>

## Pick the right version

| Task | Web or offline HTML | Desktop Chrome extension |
| --- | :---: | :---: |
| Compare two exports without visiting their links | Yes | Yes |
| Copy URLs or export bookmarks, text and progress | Yes | Yes |
| Resume after closing the page | Load saved JSON | Within a Chrome session |
| Open small batches in the background | — | Yes |
| Check open windows or back them up | — | Optional permission |

The web build in `docs/index.html` and downloadable HTML have identical contents. The app includes the artwork, fonts and scripts and runs directly from a local file. Keep private exports and your clipboard safe. There are no accounts or analytics.

## Restore part of a session

In the extension, paste a OneTab export, choose browser bookmarks HTML or drop a saved list. **Try an example** lets you rehearse without visiting a single website.

![The desktop extension checks the same two files and shows three ready tabs in the next batch.](docs/compare.jpg)

- Enter `41–70` in **Range**, filter by group or search for a title. Tab numbers stay tied to the original order. Combine ranges with commas, such as `12, 20–25, 83`.
- Select a title to inspect its address. Uncheck rows to exclude them. A duplicate outside the chosen range won’t block a link inside it.
- **Skip tabs already open** checks regular Chrome windows with your permission. If the selection changes before you open the batch, Tabspool stops so you can review it again.
- Choose 1, 3, 5 or 10 tabs per batch. Each batch needs a click. **Stop after this tab** pauses the rest. If the app closes during a batch, **Check first** marks the tab that may have opened.
- Choose **Export** to save progress as JSON, download just the ready links as browser bookmarks or text, or copy ready URLs.

<details>
<summary><strong>See the extension’s practice list and compact layouts</strong></summary>

![Pasting a trip plan into the extension before review.](docs/welcome.jpg)

![Rehearsing a batch without visiting the example sites.](docs/sample.jpg)

<p>
  <img src="docs/narrow.jpg" width="31%" alt="The Chrome extension at a width of 390 pixels">
  <img src="docs/queue.jpg" width="31%" alt="Previewing a batch of three tabs">
  <img src="docs/export.jpg" width="31%" alt="The export menu includes JSON, text, bookmarks and clipboard">
</p>

These are narrow **desktop** views. The phone previews above show the web app.
</details>

## Install in desktop Chrome

Download **tabspool-0.3.1.zip** from [Releases](https://github.com/jayantkjais/tabspool/releases/latest), extract it and keep the folder. In desktop Chrome 116 or later, go to `chrome://extensions`, enable **Developer mode**, choose **Load unpacked** and select the **extension** folder containing `manifest.json`. Open Tabspool from the extensions menu. [Chrome’s installation guide](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked) covers the process.

The unpacked extension has no automatic updates or Chrome Web Store installation. Review links before opening them. Tabspool never closes your tabs.

## What a backup preserves

**Back up open tabs** saves regular web addresses and titles by Chrome window. **Export → Save progress as JSON** keeps the original list, exclusions, filters, matched row numbers and progress. Save a copy before restarting Chrome or updating the extension. Choose that JSON as your list to resume.

Tabspool needs a saved list or an open window. It cannot reconstruct lost session data, logins, scroll positions or unsaved forms. It ignores private windows, internal Chrome pages, local files referenced by a bookmark and addresses with embedded credentials.

Each file can contain up to 50,000 entries and 12 MiB of UTF-8 text. Chrome’s session storage limit can require a smaller list. A web address includes its path, query and fragment after browser normalization. Tabspool doesn’t visit a link to follow redirects or guess that two different URLs show the same content. See [formats and recovery](docs/format.md).

## Build and test

The extension runs directly from `extension/`. Development uses Node.js 22.18 or later, Python 3.9 or later and desktop Chrome with the development protocol for loading unpacked extensions. Set `CHROME_BIN` to the browser executable if needed.

```sh
npm ci --ignore-scripts --no-bin-links
npm test
npm run build
npm run test:preview
npm run pages
npm run test:pages
npm run test:browser
python3 -I -B scripts/package.py
```

The build creates `.artifacts/tabspool.html`. The Pages command writes the same standalone document as `docs/index.html`. Serve `docs/` as a static site. Rebuild both after editing the extension. Packaging produces the release ZIP, HTML and checksum file in `.artifacts/`.

Tests use disposable profiles. A local server counts requests from the batch test. A separate fixture grants tab access to check open windows. The shipping manifest requests that permission only when you use those features. See the [test guide](docs/testing.md).

Tabspool code and original artwork are [MIT licensed](LICENSE). [Bricolage Grotesque](extension/fonts/bricolage-OFL.txt), [Public Sans](extension/fonts/public-sans-OFL.txt) and [JetBrains Mono](extension/fonts/jetbrains-mono-OFL.txt) keep their SIL Open Font Licenses.
