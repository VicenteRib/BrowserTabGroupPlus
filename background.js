const windowHistory = [];
const WINDOW_ID_NONE = browser.windows.WINDOW_ID_NONE;

function rememberWindow(windowId) {
  if (windowId === WINDOW_ID_NONE || windowId == null) return;

  const idx = windowHistory.indexOf(windowId);
  if (idx !== -1) {
    windowHistory.splice(idx, 1);
  }

  windowHistory.unshift(windowId);

  if (windowHistory.length > 20) {
    windowHistory.length = 20;
  }
}

browser.windows.onFocusChanged.addListener((windowId) => {
  if (windowId !== WINDOW_ID_NONE) {
    rememberWindow(windowId);
  }
});

async function getPreviousWindowId(currentWindowId) {
  const allWindows = await browser.windows.getAll();
  const validIds = new Set(allWindows.map((w) => w.id));

  for (const winId of windowHistory) {
    if (winId !== currentWindowId && validIds.has(winId)) {
      return winId;
    }
  }

  const other = allWindows.find((w) => w.id !== currentWindowId);
  return other ? other.id : null;
}

async function closeCurrentGroupAndJumpBack() {
  const [activeTab] = await browser.tabs.query({
    active: true,
    currentWindow: true
  });

  if (!activeTab || activeTab.groupId === browser.tabGroups.TAB_GROUP_ID_NONE) {
    return;
  }

  const currentWindowId = activeTab.windowId;
  const currentGroupId = activeTab.groupId;
  const previousWindowId = await getPreviousWindowId(currentWindowId);

  if (previousWindowId != null) {
    await browser.windows.update(previousWindowId, { focused: true });

    const tabsInPrev = await browser.tabs.query({ windowId: previousWindowId });
    if (tabsInPrev.length === 0) {
      await browser.tabs.create({ windowId: previousWindowId, active: true });
    } else {
      const target = tabsInPrev.find((t) => t.active) || tabsInPrev[0];
      await browser.tabs.update(target.id, { active: true });
    }
  } else {
    const candidates = await browser.tabs.query({ windowId: currentWindowId });
    const outsideGroup = candidates.find((t) => t.groupId !== currentGroupId);

    if (outsideGroup) {
      await browser.tabs.update(outsideGroup.id, { active: true });
    } else {
      await browser.tabs.create({ windowId: currentWindowId, active: true });
    }
  }

  await browser.tabGroups.update(currentGroupId, { collapsed: true });
}

browser.commands.onCommand.addListener(async (command) => {
  if (command !== "close-group-and-jump-back") {
    return;
  }

  try {
    await closeCurrentGroupAndJumpBack();
  } catch (err) {
    console.error("close-group-and-jump-back failed:", err);
  }
});

(async () => {
  try {
    const current = await browser.windows.getLastFocused();
    if (current?.id != null) {
      rememberWindow(current.id);
    }
  } catch (err) {
    console.error("Failed to initialize window history:", err);
  }
})();
