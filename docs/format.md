# File formats and recovery

## Text

Use a full HTTP or HTTPS URL on each line. A space followed by a vertical bar or a tab separates an optional title. Separate groups with a blank line. An optional heading beginning with `# ` names the group.

```text
# Reference
https://example.org/guide | A guide
https://example.org/guide#part-2 | Part two

# Reading
https://example.org/library
```

Leading and trailing whitespace is trimmed. Blank lines and headings do not get row numbers. The two guide links above keep distinct addresses. Internally the browser normalizes host names, default ports and other URL syntax. Fragments, query parameters and their order are retained.

The text exporter uses this format. It omits unsupported input. Exporting the ready selection preserves the first eligible instance of each address in source order. Exporting all usable links includes duplicates and opened rows.

## Bookmarks

Choose a Netscape-style browser export with folder headings and links. Tabspool reads names and web addresses, skips favicons and never renders the file as a web page. It joins nested folder names with a slash. It does not import arbitrary tab-manager databases, browser profile directories, compressed archives or full web pages as sessions.

**Save bookmarks** writes a new Netscape-style HTML file from the ready links. Import that file through your browser’s bookmark manager. It contains no original markup, favicons, creation times or browser-specific data. The combined folder path becomes one folder label. A folder that recurs later can appear twice so the links stay in their original order. Importing the same file again may duplicate bookmarks.

**Copy ready URLs** copies just the web addresses, one per line. It skips titles and groups. The browser may require manual copying from the selected text.

## Compare saved lists

Open **Compare lists**. Put the list you want to recover in A and the links you already have in B. Each accepts a pasted list or one file. Removing an attachment reveals any text you pasted underneath. Switching to **One list** keeps B in memory until you start a review. Use **Find missing links** to check the counts. **Review A without B** keeps addresses unique to A. Choose **Review B without A** for the reverse.

You can also choose two files together in **One list**. With two files, A and B follow picker order. Check their names and counts before choosing the side to recover. A unique link is a normalized web address found only on that side. One address can occur in several groups. Pair counts ignore those repeats and unsupported addresses. Once you choose a side, the app honors that file’s filters and progress and replaces any earlier saved comparison.

The newest comparison can also come from pasting a list into **Compare lists**, selecting a file there or dropping a single file while reviewing a real list. A second file containing no supported links is rejected. Any previous comparison stays in place.

## Progress file

Tabspool reads and writes a UTF-8 JSON object with the schema identifier `tabspool/v1`. The name and rows are strings. The progress sets contain one-based row numbers. The optional comparison records only matching row numbers. It cannot reconstruct the second list. A short example follows.

```json
{
  "schema": "tabspool/v1",
  "name": "Reading",
  "tabs": [
    ["https://example.org/guide", "A guide", "Reference"],
    ["https://example.org/library", "Books", "Reading"]
  ],
  "progress": {
    "done": [1],
    "held": [],
    "excluded": [],
    "matched": null,
    "options": {"range": "", "search": "", "group": "", "batch": 3}
  }
}
```

The Chrome extension first records one pending row in **held**, requests a tab, then moves the row to **done** only after Chrome confirms creation. A failure at either step stops the batch. An interrupted confirmation is intentionally ambiguous. Check your tabs before choosing **Mark as opened** or **Return to queue**. Opening a tab does not prove that its page loaded.

## Limits

- 50,000 rows, 12 MiB per input and 8,192 characters per URL. Split unusually large exports. Titles are shortened to 300 characters and group names to 120.
- The group menu shows up to 500 names plus any preserved selection. Search includes titles, groups and addresses.
- A JSON backup preserves the original row positions. Invalid addresses become blank rows to avoid retaining unsafe or sensitive input.
- You can remove a file comparison without losing progress. If the compared list has changed, choose **Replace comparison** to load its current contents.
- The workbench retains one list per Chrome session. Replacing it prompts you to save before proceeding. Clearing the queue never removes downloads.
