# <img src="extension/mark.svg" width="36" align="absmiddle" alt=""> Tabspool

You have an old list of 600 tabs. Chrome brought some back. **Which links are still missing?** Compare the list with your open windows or with a newer export. Review the difference, open a few links and keep your place.

**[Get the Chrome extension](https://github.com/jayantkjais/tabspool/releases/latest/download/tabspool-0.1.0.zip)** · [Download the offline comparison tool](https://github.com/jayantkjais/tabspool/releases/latest/download/tabspool.html) · [Try the example files](#find-the-ten-missing-links) · [Privacy](PRIVACY.md)

<picture>
  <source media="(max-width: 600px)" srcset="docs/narrow.jpg">
  <img src="docs/welcome.jpg" width="100%" alt="Tabspool’s orange spool and a space to paste a list or choose a file.">
</picture>

## Find the ten missing links

1. Open the standalone **tabspool.html** file in a browser or use the [extension](#install-in-desktop-chrome).
2. Choose [reading-list.txt](examples/reading-list.txt). There are 17 rows, with two repeated addresses.
3. Select **Compare lists** and choose [already-saved.txt](examples/already-saved.txt). Its five addresses match seven of the original rows.
4. Choose **Export** and save the ten ready links as text. The first three are the train routes, travel notes and illustrated editions.

The ZIP includes both example files. **Try an example list** opens a separate practice session. Choose **Try a second list** to see the comparison, then rehearse a batch. Practice leaves the websites closed.

![The result of comparing the two files, showing the ten links still missing and a preview of the first three.](docs/compare.jpg)

## Restore part of a session

Paste a OneTab export, a plain list or a browser bookmark export. Enter `41–70` in **Range**, filter by group or search for a title. Tab numbers stay tied to the original order. You can also enter several ranges, such as `12, 20–25, 83`.

- Select a title to inspect its address. Uncheck rows to leave them out. An identical link earlier in the file won’t block one you deliberately selected in a different range.
- **Skip tabs already open** checks regular Chrome windows with your permission. The extension checks again before opening the batch. If a link has since opened, you can review the updated selection.
- Choose 1, 3, 5 or 10 tabs per batch. Each batch starts with your click. Opened tabs stay in the background. **Stop after this tab** pauses the rest.
- Export your progress as JSON before restarting Chrome. If you close the extension in the middle of a batch, **Check first** helps resolve the one tab that may have opened.

<details>
<summary><strong>See the practice session and narrow-window layouts</strong></summary>

![Rehearsing a batch without visiting any of the example sites.](docs/sample.jpg)

<p>
  <img src="docs/narrow.jpg" width="31%" alt="Import at a width of 390 pixels">
  <img src="docs/queue.jpg" width="31%" alt="A three-tab batch with a file comparison active">
  <img src="docs/export.jpg" width="31%" alt="Save a JSON backup or export selected links as text">
</p>

These are Chrome desktop views at a width of 390 pixels. The extension requires desktop Chrome.
</details>

## Choose a version

| | Standalone HTML | Chrome extension |
| --- | :---: | :---: |
| Compare saved lists offline | Yes | Yes |
| Export text and JSON | Yes | Yes |
| Open batches in the background | — | Yes |
| Resume after closing the tab | Load a saved file | During the same Chrome session |
| Compare or back up open windows | — | Optional permission |

The standalone file includes its scripts, fonts and artwork. Open it directly, even while offline. The only way to keep your work after closing the page is to export it.

## Install in desktop Chrome

Download **tabspool-0.1.0.zip** from [Releases](https://github.com/jayantkjais/tabspool/releases/latest) and extract it. Keep the folder in a permanent location. In Chrome 116 or later, go to `chrome://extensions`, enable **Developer mode**, choose **Load unpacked** and select the **extension** folder containing `manifest.json`. Open Tabspool from the extensions menu. [Chrome’s installation guide](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked) covers the unpacked extension flow.

The unpacked build is for review. There is no Chrome Web Store installation or automatic update. Review links before opening them. The app never closes existing tabs.

## What a backup preserves

**Back up open tabs** writes regular web addresses and titles grouped by window. **Export → Save progress as JSON** also remembers which rows you’ve opened, excluded or matched. To resume, choose that JSON as your list.

Tabspool needs a saved list or an open window to work from. It cannot reconstruct lost browser data, logins, scroll positions or unsaved forms. It won’t read incognito windows, internal Chrome pages, local files referenced by a bookmark or addresses with embedded credentials.

The tool accepts up to 50,000 entries and 12 MiB of UTF-8 text. Chrome’s session storage limit can require a smaller file. A saved address includes the complete path, query and fragment after browser normalization. The app does not follow redirects or strip query parameters to guess whether two different addresses lead to the same content. See [formats and recovery](docs/format.md).

## Build and test

The extension runs directly from `extension/`. Development uses Node.js 22.18 or later, Python 3.9 or later and desktop Chrome with the development protocol for loading unpacked extensions.

```sh
npm ci --ignore-scripts --no-bin-links
npm test
npm run build
npm run test:preview
npm run test:browser
python3 -I -B scripts/package.py
```

The browser tests launch a disposable profile. A local web server counts real requests from the batch test. No personal Chrome profile is read. A separate test fixture grants tab access for the window comparison checks. The shipping manifest requests that permission only when you use the feature. See the [test guide](docs/testing.md).

Tabspool code and original artwork are [MIT licensed](LICENSE). [Bricolage Grotesque](extension/fonts/bricolage-OFL.txt), [Public Sans](extension/fonts/public-sans-OFL.txt) and [JetBrains Mono](extension/fonts/jetbrains-mono-OFL.txt) keep their SIL Open Font Licenses.
