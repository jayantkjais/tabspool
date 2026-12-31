# Release checks

Use the commands in the [README](../README.md#build-and-test). Set `CHROME_BIN` to the Chrome executable if necessary. Chrome must support `Extensions.loadUnpacked` for the test harness. The harness runs with a temporary user profile that is removed after testing.

## Scope

The [unit suite](../tests/queue.test.mjs) covers input validation, HTML export parsing, Unicode addresses, group and range filters, deduplication, interrupted writes, tab creation errors, overlapping ranges and 50,000 rows. The [offline test](../tests/preview.mjs) disables the network and checks the standalone file and text export.

The [extension suite](../tests/browser.mjs) runs in two separate profiles. The first uses the regular manifest and opens test pages served on loopback. The second loads a temporary fixture with the tabs permission already granted to exercise open-window comparison and export. It never changes the shipping manifest. The fixture cannot assess the appearance of Chrome’s native permission dialog.

To check a release after extracting the ZIP, point `TABSPOOL_DIR` at the extracted extension directory and run the browser suite again. Pass the absolute path to the standalone file as the argument to `node tests/preview.mjs`.

## Manual checks

- Toggle the optional permission, decline it and verify imported lists still work. Grant access, compare windows, then turn it off. Confirm access is removed.
- Load the same list twice and reject replacement. Verify the selection is intact.
- Open a backup, filter by group and original row number, and inspect a duplicate before switching copies.
- Close the workbench before the batch completes. Check that no extra tabs open on return.
- Test a narrow window, larger text, keyboard-only navigation, reduced motion and dark mode. Check that each batch and comparison can be understood without relying on color.

Create screenshots with `node scripts/screens.mjs`. The assets use the practice list and [example files](../examples) only. Create the toolbar icons from the original SVG with `npm run icons`. The packaging script uses an explicit file list, checks the manifest and compares each extracted byte with the source.
