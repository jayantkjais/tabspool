// Keep a single workbench, even when the toolbar action is clicked twice.
let opening;
chrome.action.onClicked.addListener(() => {
  opening ??= workbench().finally(() => { opening = undefined; });
});

async function workbench() {
  const url = chrome.runtime.getURL('index.html');
  // Access to the extension's own URL does not need host permissions.
  const clients = await chrome.runtime.getContexts({
    contextTypes: ['TAB'], documentUrls: [url]
  });
  for (const client of clients) {
    if (client.tabId < 0) continue;
    try {
      await chrome.tabs.update(client.tabId, { active: true });
      await chrome.windows.update(client.windowId, { focused: true });
      return;
    } catch {
      // The tab may have closed between the lookup and activation.
    }
  }
  await chrome.tabs.create({ url });
}
