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

- 50,000 rows, 12 MiB input and 8,192 characters per URL. Split unusually large exports. Titles are shortened to 300 characters and group names to 120.
- The group menu shows up to 500 names plus any preserved selection. Search includes titles, groups and addresses.
- A JSON backup preserves the original row positions. Invalid addresses become blank rows to avoid retaining unsafe or sensitive input.
- You can remove a file comparison without losing progress. If the compared list has changed, choose **Replace comparison** to load its current contents.
- The workbench retains one list per Chrome session. Replacing it prompts you to save before proceeding. Clearing the queue never removes downloads.
