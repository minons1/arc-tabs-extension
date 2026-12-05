import {
  TabRecord,
  DomainKeepList,
  ArcSettings,
  DEFAULT_SETTINGS,
  STORAGE_KEY_TABS,
  STORAGE_KEY_KEEP,
  STORAGE_KEY_SETTINGS,
  ALARM_NAME,
  STORAGE_KEY_AWAY,
  STORAGE_KEY_LAST_TICK,
  IDLE_DETECTION_SECONDS,
  OperatingMode,
  getDomain,
  isChromeUrl,
} from "../shared";

// ─── Storage helpers ─────────────────────────────────────────────────
async function getTabRecords(): Promise<Record<number, TabRecord>> {
  const result = await chrome.storage.local.get(STORAGE_KEY_TABS);
  return (result[STORAGE_KEY_TABS] as Record<number, TabRecord>) || {};
}

async function saveTabRecords(records: Record<number, TabRecord>): Promise<void> {
  await chrome.storage.local.set({ [STORAGE_KEY_TABS]: records });
}

async function getKeepList(): Promise<DomainKeepList> {
  const result = await chrome.storage.local.get(STORAGE_KEY_KEEP);
  return (result[STORAGE_KEY_KEEP] as DomainKeepList) || {};
}

async function getSettings(): Promise<ArcSettings> {
  const result = await chrome.storage.local.get(STORAGE_KEY_SETTINGS);
  return (result[STORAGE_KEY_SETTINGS] as ArcSettings) || { ...DEFAULT_SETTINGS };
}

async function saveSettings(settings: ArcSettings): Promise<void> {
  await chrome.storage.local.set({ [STORAGE_KEY_SETTINGS]: settings });
}

// ─── Startup: cross-session inactivity tracking ───────────────────────
let startupUrlCache: Record<string, number> | null = null;
let startupGracePeriod = false;

async function buildStartupUrlCache(): Promise<void> {
  const records = await getTabRecords();
  startupUrlCache = {};
  for (const record of Object.values(records)) {
    if (!startupUrlCache[record.url] || record.lastActive > startupUrlCache[record.url]) {
      startupUrlCache[record.url] = record.lastActive;
    }
  }
}

// ─── Track tab activity ──────────────────────────────────────────────
async function upsertTab(tab: chrome.tabs.Tab): Promise<void> {
  if (!tab.id || !tab.url || isChromeUrl(tab.url) || tab.pinned) return;

  const settings = await getSettings();
  // Don't track if mode is off
  if (settings.mode === "off") return;

  const records = await getTabRecords();
  const domain = getDomain(tab.url);

  if (records[tab.id]) {
    records[tab.id].url = tab.url;
    records[tab.id].domain = domain;
    records[tab.id].title = tab.title || domain;
    records[tab.id].favIconUrl = tab.favIconUrl;
    if (!startupGracePeriod) {
      records[tab.id].lastActive = Date.now();
    }
  } else {
    const previousActive = startupUrlCache?.[tab.url];
    records[tab.id] = {
      tabId: tab.id,
      url: tab.url,
      domain,
      title: tab.title || domain,
      lastActive: previousActive || Date.now(),
      favIconUrl: tab.favIconUrl,
    };
  }

  await saveTabRecords(records);
}

chrome.tabs.onActivated.addListener(async (activeInfo) => {
  try {
    const tab = await chrome.tabs.get(activeInfo.tabId);
    await upsertTab(tab);
  } catch {
    // tab may have closed
  }
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.status === "complete" && tab.url) {
    await upsertTab(tab);
  }
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  const records = await getTabRecords();
  delete records[tabId];
  await saveTabRecords(records);
});

// ─── On install / startup: seed all existing tabs ────────────────────
async function seedExistingTabs(): Promise<void> {
  const settings = await getSettings();
  if (settings.mode === "off") return;

  const tabs = await chrome.tabs.query({});
  const records = await getTabRecords();
  const liveTabIds = new Set(tabs.filter((t) => t.id != null).map((t) => t.id!));

  for (const tab of tabs) {
    if (!tab.id || !tab.url || isChromeUrl(tab.url) || tab.pinned) continue;
    const domain = getDomain(tab.url);

    if (!records[tab.id]) {
      const previousActive = startupUrlCache?.[tab.url];
      records[tab.id] = {
        tabId: tab.id,
        url: tab.url,
        domain,
        title: tab.title || domain,
        lastActive: previousActive || Date.now(),
        favIconUrl: tab.favIconUrl,
      };
    }
  }

  for (const id of Object.keys(records)) {
    if (!liveTabIds.has(Number(id))) {
      delete records[Number(id)];
    }
  }

  await saveTabRecords(records);
}

// ─── Alarm: periodic check ───────────────────────────────────────────
async function setupAlarm(): Promise<void> {
  const settings = await getSettings();

  // Always clear existing alarm first
  chrome.alarms.clear(ALARM_NAME);

  if (settings.mode === "off") {
    // No alarm when off
    return;
  }

  chrome.alarms.create(ALARM_NAME, {
    delayInMinutes: settings.checkIntervalMinutes,
    periodInMinutes: settings.checkIntervalMinutes,
  });
}

// ─── Away detection (auto mode) ──────────────────────────────────────
// "Away" = no keyboard/mouse input, screen locked, or the computer asleep
// (lid closed). After being away for settings.awayMinutes, auto mode
// closes tabs that are past the inactivity threshold.
function awayMs(settings: ArcSettings): number {
  const minutes = settings.awayMinutes ?? DEFAULT_SETTINGS.awayMinutes ?? 0;
  return minutes * 60 * 1000;
}

async function getAwaySince(): Promise<number | null> {
  const result = await chrome.storage.local.get(STORAGE_KEY_AWAY);
  return (result[STORAGE_KEY_AWAY] as number) || null;
}

async function maybeCleanUpAfterAway(awaySince: number | null, reason: string): Promise<boolean> {
  const settings = await getSettings();
  const limit = awayMs(settings);
  if (settings.mode !== "auto" || !limit || !awaySince) return false;
  if (Date.now() - awaySince < limit) return false;
  console.log(`[Arc Tabs] away cleanup (${reason}), away since ${new Date(awaySince).toISOString()}`);
  await checkInactiveTabs(true);
  return true;
}

chrome.idle.setDetectionInterval(IDLE_DETECTION_SECONDS);

chrome.idle.onStateChanged.addListener(async (state) => {
  const now = Date.now();
  if (state === "active") {
    const awaySince = await getAwaySince();
    await chrome.storage.local.remove(STORAGE_KEY_AWAY);
    await maybeCleanUpAfterAway(awaySince, "back from idle");
    return;
  }
  // idle or locked: remember when the user left (keep the earliest time)
  if (!(await getAwaySince())) {
    const since = state === "idle" ? now - IDLE_DETECTION_SECONDS * 1000 : now;
    await chrome.storage.local.set({ [STORAGE_KEY_AWAY]: since });
  }
});

// Called on every alarm tick. A big gap since the last tick means the
// computer was asleep (alarms don't fire during sleep).
async function heartbeat(): Promise<void> {
  const now = Date.now();
  const result = await chrome.storage.local.get(STORAGE_KEY_LAST_TICK);
  const lastTick = (result[STORAGE_KEY_LAST_TICK] as number) || null;
  await chrome.storage.local.set({ [STORAGE_KEY_LAST_TICK]: now });

  // Still away (idle/locked) for long enough: clean up now
  if (await maybeCleanUpAfterAway(await getAwaySince(), "still away")) return;

  // Woke up from sleep after a long gap
  const settings = await getSettings();
  const gap = lastTick ? now - lastTick : 0;
  if (gap > settings.checkIntervalMinutes * 60 * 1000 * 2) {
    await maybeCleanUpAfterAway(lastTick, "woke from sleep");
  }
}

// ─── Lifecycle ───────────────────────────────────────────────────────
chrome.runtime.onInstalled.addListener(async () => {
  await seedExistingTabs();
  await setupAlarm();
  await checkInactiveTabs();
});

chrome.runtime.onStartup.addListener(async () => {
  const settings = await getSettings();
  if (settings.mode === "off") {
    await setupAlarm(); // no-op, just ensures alarm is cleared
    return;
  }

  await buildStartupUrlCache();
  await chrome.storage.local.remove(STORAGE_KEY_AWAY);
  await chrome.storage.local.set({ [STORAGE_KEY_LAST_TICK]: Date.now() });
  startupGracePeriod = true;
  await setupAlarm();

  setTimeout(async () => {
    await seedExistingTabs();
    await checkInactiveTabs(true);
    startupGracePeriod = false;
    startupUrlCache = null;
  }, 5000);
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== ALARM_NAME) return;
  await heartbeat();
  await checkInactiveTabs();
});

// ─── Core logic: find inactive tabs ──────────────────────────────────
// autoClose = true on browser startup and after being away (auto mode only)
async function checkInactiveTabs(isStartup = false): Promise<void> {
  const settings = await getSettings();
  if (settings.mode === "off") {
    // Clear any stale badge / pending data
    chrome.action.setBadgeText({ text: "" });
    await chrome.storage.local.remove("arc_pending_closures");
    return;
  }

  const inactivityMs = settings.inactivityMinutes * 60 * 1000;
  const now = Date.now();
  const records = await getTabRecords();
  const keepList = await getKeepList();

  const liveTabs = await chrome.tabs.query({});
  const liveTabIds = new Set(liveTabs.map((t) => t.id));
  const pinnedTabIds = new Set(liveTabs.filter((t) => t.pinned).map((t) => t.id));
  // The tab showing in each window is never auto-closed
  const visibleTabIds = new Set(liveTabs.filter((t) => t.active).map((t) => t.id));

  const inactiveByDomain: Record<string, TabRecord[]> = {};
  const toRemoveIds: number[] = [];

  for (const [id, record] of Object.entries(records)) {
    const tabId = Number(id);

    if (!liveTabIds.has(tabId)) {
      toRemoveIds.push(tabId);
      continue;
    }

    if (pinnedTabIds.has(tabId)) {
      record.lastActive = now;
      continue;
    }

    if (keepList[record.domain]) {
      record.lastActive = now;
      continue;
    }

    const inactiveFor = now - record.lastActive;
    if (inactiveFor >= inactivityMs) {
      if (!inactiveByDomain[record.domain]) {
        inactiveByDomain[record.domain] = [];
      }
      inactiveByDomain[record.domain].push(record);
    }
  }

  for (const id of toRemoveIds) {
    delete records[id];
  }
  await saveTabRecords(records);

  const totalInactive = Object.values(inactiveByDomain).flat().length;

  // ── Auto mode: close inactive tabs automatically — only on startup ──
  if (settings.mode === "auto" && isStartup && totalInactive > 0) {
    const tabIdsToClose = Object.values(inactiveByDomain)
      .flat()
      .map((t) => t.tabId)
      .filter((id) => !visibleTabIds.has(id));

    for (const tabId of tabIdsToClose) {
      try {
        await chrome.tabs.remove(tabId);
      } catch {
        // already closed
      }
    }

    // Clean up records for closed tabs
    const updatedRecords = await getTabRecords();
    for (const tabId of tabIdsToClose) {
      delete updatedRecords[tabId];
    }
    await saveTabRecords(updatedRecords);

    // Anything left (visible tabs) stays flagged for review
    const leftover: Record<string, TabRecord[]> = {};
    for (const [domain, recs] of Object.entries(inactiveByDomain)) {
      const keep = recs.filter((r) => visibleTabIds.has(r.tabId));
      if (keep.length) leftover[domain] = keep;
    }
    const leftCount = Object.values(leftover).flat().length;
    if (leftCount > 0) {
      await chrome.storage.local.set({ arc_pending_closures: leftover });
      chrome.action.setBadgeText({ text: String(leftCount) });
      chrome.action.setBadgeBackgroundColor({ color: "#A63434" });
    } else {
      chrome.action.setBadgeText({ text: "" });
      await chrome.storage.local.remove("arc_pending_closures");
    }
    return;
  }

  // ── Manual mode: store for popup review ────────────────────────────
  if (totalInactive > 0) {
    await chrome.storage.local.set({ arc_pending_closures: inactiveByDomain });
    chrome.action.setBadgeText({ text: String(totalInactive) });
    chrome.action.setBadgeBackgroundColor({ color: "#A63434" });
  } else {
    chrome.action.setBadgeText({ text: "" });
    await chrome.storage.local.remove("arc_pending_closures");
  }
}

// ─── Update pending closures after removing some tabs ────────────────
async function removeTabsFromPending(tabIds: number[]): Promise<void> {
  const result = await chrome.storage.local.get("arc_pending_closures");
  const pending = (result.arc_pending_closures || {}) as Record<string, TabRecord[]>;
  const tabIdSet = new Set(tabIds);

  for (const domain of Object.keys(pending)) {
    pending[domain] = pending[domain].filter((t) => !tabIdSet.has(t.tabId));
    if (pending[domain].length === 0) {
      delete pending[domain];
    }
  }

  const total = Object.values(pending).flat().length;
  if (total > 0) {
    await chrome.storage.local.set({ arc_pending_closures: pending });
    chrome.action.setBadgeText({ text: String(total) });
  } else {
    await chrome.storage.local.remove("arc_pending_closures");
    chrome.action.setBadgeText({ text: "" });
  }
}

// ─── Message handler (popup communication) ───────────────────────────
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  (async () => {
    if (message.type === "GET_PENDING_CLOSURES") {
      const result = await chrome.storage.local.get("arc_pending_closures");
      sendResponse({ data: result.arc_pending_closures || {} });
    } else if (message.type === "GET_SETTINGS") {
      const settings = await getSettings();
      sendResponse({ data: settings });
    } else if (message.type === "SAVE_SETTINGS") {
      const newSettings: ArcSettings = message.settings;
      await saveSettings(newSettings);
      await setupAlarm();
      await checkInactiveTabs();
      sendResponse({ ok: true });
    } else if (message.type === "KEEP_DOMAIN") {
      const keepList = await getKeepList();
      keepList[message.domain] = true;
      await chrome.storage.local.set({ [STORAGE_KEY_KEEP]: keepList });

      const records = await getTabRecords();
      const now = Date.now();
      const keptTabIds: number[] = [];
      for (const [id, record] of Object.entries(records)) {
        if (record.domain === message.domain) {
          record.lastActive = now;
          keptTabIds.push(Number(id));
        }
      }
      await saveTabRecords(records);
      await removeTabsFromPending(keptTabIds);
      sendResponse({ ok: true });
    } else if (message.type === "REMOVE_KEEP_DOMAIN") {
      const keepList = await getKeepList();
      delete keepList[message.domain];
      await chrome.storage.local.set({ [STORAGE_KEY_KEEP]: keepList });
      sendResponse({ ok: true });
    } else if (message.type === "CLOSE_TABS") {
      const tabIds: number[] = message.tabIds;
      for (const tabId of tabIds) {
        try {
          await chrome.tabs.remove(tabId);
        } catch {
          // already closed
        }
      }
      const records = await getTabRecords();
      for (const tabId of tabIds) {
        delete records[tabId];
      }
      await saveTabRecords(records);
      await removeTabsFromPending(tabIds);
      sendResponse({ ok: true });
    } else if (message.type === "SNOOZE_TABS") {
      const tabIds: number[] = message.tabIds;
      const records = await getTabRecords();
      const now = Date.now();
      for (const tabId of tabIds) {
        if (records[tabId]) {
          records[tabId].lastActive = now;
        }
      }
      await saveTabRecords(records);
      await removeTabsFromPending(tabIds);
      sendResponse({ ok: true });
    } else if (message.type === "GET_KEEP_LIST") {
      const keepList = await getKeepList();
      sendResponse({ data: keepList });
    } else if (message.type === "GET_ALL_TABS") {
      const records = await getTabRecords();
      sendResponse({ data: records });
    } else if (message.type === "TRIGGER_CHECK") {
      await checkInactiveTabs();
      sendResponse({ ok: true });
    }
  })();

  return true;
});
