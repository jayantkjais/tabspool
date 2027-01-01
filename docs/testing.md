# Release checks

Use the commands in the [README](../README.md#build-and-test). Set `CHROME_BIN` to the Chrome executable if necessary. Chrome must support `Extensions.loadUnpacked` for the test harness. The harness runs with a temporary user profile that is removed after testing.

## Scope

The [unit suite](../tests/queue.test.mjs) covers input validation, HTML export parsing, Unicode addresses, group and range filters, deduplication, interrupted writes, tab creation errors, overlapping ranges and 50,000 rows. The [recovery tests](../tests/recovery.test.mjs) cover comparison order, escaped bookmarks, safe URLs, export size and round trips. The [web suite](../tests/preview.mjs) runs the standalone file with the network disabled. Then `npm run test:pages` serves `docs/index.html` under a local project path in a separate profile. Each run exercises two pasted lists, switching modes with the keyboard, recovery after a malformed attachment, a file paired with text, both directions of a two-file comparison, the keyboard, touch, dark mode, reduced motion, a simulated denied clipboard, downloads and the absence of unexpected web requests. Phone views use Chromium’s touch emulation. The clipboard success test substitutes a temporary in-page clipboard to keep the device’s real clipboard untouched.

The [extension suite](../tests/browser.mjs) runs in two separate profiles. The first uses the regular manifest and opens test pages served on loopback. The second loads a temporary fixture with the tabs permission already granted to exercise open-window comparison and export. It never changes the shipping manifest. The fixture cannot assess the appearance of Chrome’s native permission dialog.

To check a release after extracting the ZIP, point `TABSPOOL_DIR` at the extracted extension directory and run the browser suite again. Pass the absolute path to the standalone file as the argument to `node tests/preview.mjs`.

## Manual checks

- Import a downloaded bookmarks file into a disposable browser profile. Check folder labels, link counts and order. Native file dialogs and browser-specific import rules need a manual check.
- Toggle the optional permission, decline it and verify imported lists still work. Grant access, compare windows, then turn it off. Confirm access is removed.
- Load the same list twice and reject replacement. Verify the selection is intact.
- Compare the two example files and choose **Review A without B**. Filter to `1–2` and check that only one bookmark is ready to save, even though five links match across seven rows in the full list. Clear the filter to restore all ten ready links.
- Open a backup, filter by group and original row number, and inspect a duplicate before switching copies.
- Close the workbench before the batch completes. Check that no extra tabs open on return.
- Test a narrow window, larger text, keyboard-only navigation, reduced motion and dark mode. Check that each batch and comparison can be understood without relying on color.

Build Pages first, then create screenshots with `npm run screens`. The assets use the practice list and [example files](../examples) only. The 1200 × 630 link preview combines the actual restore panel, local fonts and artwork from the app. It is a separate composition, not a screenshot of the full screen. Create the toolbar icons from the original SVG with `npm run icons`. The packaging script uses an explicit file list, checks the manifest and compares each extracted byte with the source.
