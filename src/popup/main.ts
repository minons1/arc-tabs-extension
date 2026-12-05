import {
  TabRecord,
  DomainKeepList,
  ArcSettings,
  DEFAULT_SETTINGS,
  ACCENT_COLORS,
  AccentColorOption,
  ListDensity,
  OperatingMode,
  getDomain,
} from "../shared";

// ─── SVG icons ───────────────────────────────────────────────────────
const ICONS = {
  shield: `<img src="/art/keep.svg" alt="" />`,
  snooze: `<img src="/art/snooze.svg" alt="" />`,
  close: `<img src="/art/close.svg" alt="" />`,
  remove: `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M17 7 7 17M7 7l10 10"/></svg>`,
};

const CHECK_INTERVALS = [
  { label: "1 min", value: 1 },
  { label: "5 min", value: 5 },
  { label: "15 min", value: 15 },
  { label: "1 hour", value: 60 },
];

const SLEEPY_OPTIONS = [
  { label: "1 hour", value: 60 },
  { label: "6 hours", value: 360 },
  { label: "12 hours", value: 720 },
  { label: "1 day", value: 1440 },
];

const MIN_MINUTES = 1;
const MAX_MINUTES = 7 * 24 * 60;

const DENSITIES: { label: string; value: ListDensity }[] = [
  { label: "Comfy", value: "comfy" },
  { label: "Compact", value: "compact" },
  { label: "Tiny", value: "tiny" },
];

const AWAY_OPTIONS = [
  { label: "Never", value: 0 },
  { label: "30 min", value: 30 },
  { label: "1 hour", value: 60 },
  { label: "4 hours", value: 240 },
];


// ─── DOM refs ────────────────────────────────────────────────────────
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const viewMain = $<HTMLElement>("view-main");
const viewSettings = $<HTMLElement>("view-settings");
const viewTabs = $<HTMLElement>("view-tabs");
const viewProtected = $<HTMLElement>("view-protected");
const sectionInactive = $<HTMLElement>("section-inactive");
const sectionEmpty = $<HTMLElement>("section-empty");
const inactiveList = $<HTMLElement>("inactive-list");
const inactiveCount = $<HTMLElement>("inactive-count");
const keepCount = $<HTMLElement>("keep-count");
const keeplist = $<HTMLElement>("keeplist");
const pull = $<HTMLElement>("pull");
const btnCheck = $<HTMLButtonElement>("btn-check");
const inputDomain = $<HTMLInputElement>("input-domain");
const chipsInactivity = $<HTMLElement>("chips-inactivity");
const chipsInterval = $<HTMLElement>("chips-interval");
const chipsDensity = $<HTMLElement>("chips-density");
const chipsAway = $<HTMLElement>("chips-away");
const scrollFade = $<HTMLElement>("scroll-fade");
const accentPicker = $<HTMLElement>("accent-picker");
const emptyTitle = $<HTMLElement>("empty-title");
const emptyArt = $<HTMLImageElement>("empty-art");
const modeToggle = $<HTMLElement>("mode-toggle");
const modeSegments = modeToggle.querySelectorAll<HTMLButtonElement>(".mode-segment");
const bulkActions = $<HTMLElement>("bulk-actions");
let currentView: "tabs" | "protected" = "tabs";
let hasSleepy = false;
const navButtons = document.querySelectorAll<HTMLButtonElement>(".nav-btn");

// ─── State ───────────────────────────────────────────────────────────
let currentSettings: ArcSettings = { ...DEFAULT_SETTINGS };

type PendingClosures = Record<string, TabRecord[]>;

// ─── Helpers ─────────────────────────────────────────────────────────
function sendMessage<T = any>(message: object): Promise<T> {
  return chrome.runtime.sendMessage(message);
}

// ─── Refresh indicator (hopping card stack) ──────────────────────
let loadingSince = 0;
let busy = false;


function showLoading(show: boolean) {
  if (show) {
    loadingSince = Date.now();
    pull.classList.add("refreshing");
    btnCheck.classList.add("spinning");
    return;
  }
  // keep the little hop visible long enough to be seen
  const wait = Math.max(0, 650 - (Date.now() - loadingSince));
  setTimeout(() => {
    pull.classList.remove("refreshing");
    btnCheck.classList.remove("spinning");
  }, wait);
}

async function checkNow() {
  if (busy) return;
  busy = true;
  showLoading(true);
  try {
    await sendMessage({ type: "TRIGGER_CHECK" });
    await refresh({ animate: true });
  } finally {
    showLoading(false);
    busy = false;
  }
}



// ─── Motion ───────────────────────────────────────────────────────────
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const EASE_OUT = "cubic-bezier(0.2, 0.9, 0.3, 1)";
const EASE_IN = "cubic-bezier(0.5, 0, 0.75, 0)";

function play(node: Element, frames: Keyframe[], opts: KeyframeAnimationOptions): Promise<void> {
  if (reduceMotion) return Promise.resolve();
  return node.animate(frames, { fill: "forwards", ...opts }).finished.then(() => undefined);
}

// Fold the empty space away after a card has gone, so the list closes up softly
async function collapse(node: HTMLElement, gap = 8): Promise<void> {
  const h = node.offsetHeight;
  node.style.overflow = "hidden";
  await play(node, [
    { height: `${h}px`, marginBottom: "0px", paddingTop: getComputedStyle(node).paddingTop, paddingBottom: getComputedStyle(node).paddingBottom },
    { height: "0px", marginBottom: `-${gap}px`, paddingTop: "0px", paddingBottom: "0px", borderWidth: "0px" },
  ], { duration: 220, easing: EASE_OUT });
}

function bumpCount(badge: HTMLElement, delta: number) {
  badge.textContent = String(Math.max(0, Number(badge.textContent || 0) + delta));
  play(badge, [
    { transform: "scale(1)" },
    { transform: "scale(1.45)", offset: 0.35 },
    { transform: "scale(0.9)", offset: 0.7 },
    { transform: "scale(1)" },
  ], { duration: 420, easing: "ease-out", fill: "none" });
}

// Close: the card slides off to the right with a little tilt
async function animateClose(node: HTMLElement) {
  await play(node, [
    { transform: "none", opacity: 1 },
    { transform: "translateX(-6px) rotate(-1deg)", opacity: 1, offset: 0.25 },
    { transform: "translateX(70px) rotate(4deg) scale(0.94)", opacity: 0 },
  ], { duration: 280, easing: EASE_IN });
  await collapse(node, node.classList.contains("tab-item") || node.classList.contains("keep-item") ? 0 : 8);
}

// Keep: genie the card into the Protected tab, then bump its count
async function animateKeep(card: HTMLElement) {
  const target = document.querySelector<HTMLElement>('.nav-btn[data-view="protected"]')!;
  const from = card.getBoundingClientRect();
  const to = target.getBoundingClientRect();
  const dx = to.left + to.width / 2 - (from.left + from.width / 2);
  const dy = to.top + to.height / 2 - (from.top + from.height / 2);
  card.style.position = "relative";
  card.style.zIndex = "11";
  card.style.transformOrigin = "50% 0%";
  card.classList.add("is-kept");
  await play(card, [
    { transform: "none", clipPath: "polygon(0 0, 100% 0, 100% 100%, 0 100%)", opacity: 1 },
    { transform: `translate(${dx * 0.15}px, ${dy * 0.1}px) scale(0.92, 0.85)`, clipPath: "polygon(12% 0, 88% 0, 100% 100%, 0 100%)", opacity: 1, offset: 0.35 },
    { transform: `translate(${dx * 0.7}px, ${dy * 0.75}px) scale(0.35, 0.3)`, clipPath: "polygon(40% 0, 60% 0, 85% 100%, 15% 100%)", opacity: 0.9, offset: 0.75 },
    { transform: `translate(${dx}px, ${dy}px) scale(0.06, 0.08)`, clipPath: "polygon(48% 0, 52% 0, 60% 100%, 40% 100%)", opacity: 0 },
  ], { duration: 520, easing: "cubic-bezier(0.55, 0, 0.35, 1)" });
  bumpCount(keepCount, 1);
  play(target, [{ color: "var(--keep)" }, { color: "" }], { duration: 600, fill: "none" });
  await collapse(card);
}

// Snooze: the clock rings, little z's float up, the card dozes off and folds away
async function animateSnooze(card: HTMLElement, button: HTMLElement) {
  const icon = button.querySelector("img") ?? button;
  play(icon, [
    { transform: "rotate(0)" }, { transform: "rotate(-18deg)" }, { transform: "rotate(16deg)" },
    { transform: "rotate(-12deg)" }, { transform: "rotate(8deg)" }, { transform: "rotate(0)" },
  ], { duration: 420, easing: "ease-in-out" });

  if (!reduceMotion) {
    const b = button.getBoundingClientRect();
    const c = card.getBoundingClientRect();
    card.style.position = "relative";
    ["z", "z", "Z"].forEach((ch, i) => {
      const z = el("span", "zzz", ch);
      z.style.left = `${b.left - c.left + b.width / 2 - 4 + i * 6}px`;
      z.style.top = `${b.top - c.top - 2}px`;
      card.appendChild(z);
      z.animate([
        { transform: "translate(0, 0) scale(0.6)", opacity: 0 },
        { opacity: 1, offset: 0.25 },
        { transform: `translate(${8 + i * 7}px, ${-22 - i * 8}px) scale(${1 + i * 0.25})`, opacity: 0 },
      ], { duration: 700, delay: 120 + i * 140, easing: "ease-out", fill: "both" });
    });
  }

  await play(card, [
    { transform: "none", opacity: 1, filter: "none" },
    { transform: "translateY(2px) scale(0.99)", opacity: 0.85, filter: "saturate(0.6)", offset: 0.45 },
    { transform: "translateY(10px) scale(0.96)", opacity: 0, filter: "saturate(0) blur(1.5px)" },
  ], { duration: 650, delay: 250, easing: "ease-in" });
  await collapse(card);
}

function idleFor(timestamp: number): string {
  const minutes = Math.floor((Date.now() - timestamp) / 60000);
  if (minutes < 60) return `${Math.max(minutes, 1)}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

function tileClass(domain: string): string {
  let hash = 0;
  for (const ch of domain) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return `tile tile-${hash % 6}`;
}

function makeTile(domain: string, favIconUrl?: string): HTMLElement {
  const tile = document.createElement("span");
  tile.className = tileClass(domain);
  tile.textContent = domain.charAt(0);
  if (favIconUrl) {
    const img = document.createElement("img");
    img.src = favIconUrl;
    img.alt = "";
    img.addEventListener("load", () => tile.replaceChildren(img));
  }
  return tile;
}

// Favicon from the browser's own cache (needs the "favicon" permission).
// Chrome hands back a grey globe when it has no icon, so we compare against
// that and keep the letter tile instead.
function faviconUrl(domain: string): string {
  const u = new URL(chrome.runtime.getURL("/_favicon/"));
  u.searchParams.set("pageUrl", `https://${domain}`);
  u.searchParams.set("size", "32");
  return u.toString();
}

function pixels(img: HTMLImageElement): string {
  const c = document.createElement("canvas");
  c.width = c.height = 16;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(img, 0, 0, 16, 16);
  return c.toDataURL();
}

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

let globe: Promise<string> | null = null;
function defaultFavicon(): Promise<string> {
  globe ??= Promise.resolve()
    .then(() => loadImg(faviconUrl("arc-tabs-no-icon.invalid")))
    .then(pixels)
    .catch(() => "");
  return globe;
}

const faviconCache = new Map<string, Promise<string | null>>();
function siteFavicon(domain: string): Promise<string | null> {
  let hit = faviconCache.get(domain);
  if (!hit) {
    hit = Promise.resolve()
      .then(() => Promise.all([faviconUrl(domain), loadImg(faviconUrl(domain)), defaultFavicon()]))
      .then(([src, img, globePx]) => (pixels(img) === globePx ? null : src))
      .catch(() => null);
    faviconCache.set(domain, hit);
  }
  return hit;
}

function keepTile(domain: string): HTMLElement {
  const tile = makeTile(domain);
  siteFavicon(domain).then((src) => {
    if (!src) return;
    const img = document.createElement("img");
    img.src = src;
    img.alt = "";
    tile.replaceChildren(img);
    tile.classList.add("has-icon");
  });
  return tile;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function iconButton(className: string, icon: string, label: string, onClick: (btn: HTMLButtonElement) => void) {
  const btn = el("button", className);
  btn.innerHTML = icon;
  btn.title = label;
  btn.setAttribute("aria-label", label);
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    btn.classList.remove("tapped");
    void btn.offsetWidth;
    btn.classList.add("tapped");
    onClick(btn);
  });
  return btn;
}

function findAccent(value: string): AccentColorOption {
  return (
    ACCENT_COLORS.find((c) => c.value === value || c.legacy === value) ?? ACCENT_COLORS[0]
  );
}

function applyAccentColor(color: AccentColorOption) {
  document.documentElement.style.setProperty("--accent", color.value);
  document.documentElement.style.setProperty("--accent-soft", color.soft);
}

function applyDensity(density: ListDensity) {
  document.body.classList.remove("density-comfy", "density-compact", "density-tiny");
  document.body.classList.add(`density-${density}`);
  updateFade();
}

// ─── Scroll fade: hint that there's more below ───────────────────────
function updateFade() {
  // Measure where the visible content ends relative to the popup window.
  // Works whichever element is doing the scrolling (body or the page).
  const view = viewSettings.classList.contains("hidden") ? viewMain : viewSettings;
  const paddingBottom = parseFloat(getComputedStyle(view).paddingBottom) || 0;
  const contentBottom = view.getBoundingClientRect().bottom - paddingBottom;
  scrollFade.classList.toggle("visible", contentBottom > window.innerHeight + 4);
}

window.addEventListener("scroll", updateFade, { passive: true });
document.body.addEventListener("scroll", updateFade, { passive: true });
window.addEventListener("resize", updateFade);

async function saveSettings() {
  await sendMessage({ type: "SAVE_SETTINGS", settings: currentSettings });
}

// ─── Views ───────────────────────────────────────────────────────────
function updateBulkActions() {
  bulkActions.classList.toggle("hidden", currentView !== "tabs" || !hasSleepy);
}

function switchView(view: "tabs" | "protected") {
  currentView = view;
  updateBulkActions();
  viewTabs.classList.toggle("hidden", view !== "tabs");
  viewProtected.classList.toggle("hidden", view !== "protected");
  navButtons.forEach((btn) => btn.classList.toggle("active", btn.dataset.view === view));
  updateFade();
}

navButtons.forEach((btn) => {
  btn.addEventListener("click", () => switchView(btn.dataset.view as "tabs" | "protected"));
});

function showSettings(show: boolean) {
  viewSettings.classList.toggle("hidden", !show);
  viewMain.classList.toggle("hidden", show);
  updateFade();
}

$("btn-open-settings").addEventListener("click", () => showSettings(true));
$("btn-close-settings").addEventListener("click", () => showSettings(false));

// ─── Mode toggle ─────────────────────────────────────────────────────
function renderModeToggle(mode: OperatingMode) {
  modeSegments.forEach((seg) => {
    const active = seg.dataset.mode === mode;
    seg.classList.toggle("active", active);
    seg.setAttribute("aria-pressed", String(active));
  });
}

modeSegments.forEach((seg) => {
  seg.addEventListener("click", async () => {
    const mode = seg.dataset.mode as OperatingMode;
    if (mode === currentSettings.mode) return;
    currentSettings.mode = mode;
    renderModeToggle(mode);
    await saveSettings();
    await refresh();
  });
});

// ─── Render sleepy tabs ──────────────────────────────────────────────
// Remember which sites are open so a refresh doesn't fold them back up
const openDomains = new Set<string>();
let firstRender = true;

async function renderInactiveTabs(data: PendingClosures) {
  const domains = Object.keys(data).sort((a, b) => data[b].length - data[a].length);
  const before = new Map<string, HTMLElement>();
  inactiveList.querySelectorAll<HTMLElement>(".domain-card").forEach((c) => before.set(c.dataset.domain!, c));

  // Sites that went away fade out together before the list updates
  const gone = [...before.entries()].filter(([d]) => !data[d]).map(([, c]) => c);
  if (gone.length && !firstRender) {
    await Promise.all(gone.map((c) => play(c, [{ opacity: 1 }, { opacity: 0, transform: "scale(0.97)" }], { duration: 180, easing: EASE_IN })));
  }

  const fresh: HTMLElement[] = [];

  for (const domain of domains) {
    const tabs = data[domain];
    const tabIds = tabs.map((t) => t.tabId);
    const oldest = Math.min(...tabs.map((t) => t.lastActive));

    const card = el("div", "card domain-card");
    card.dataset.domain = domain;
    card.style.setProperty("--i", String(firstRender ? fresh.length : 0));
    const row = el("div", "domain-row");

    const info = el("div", "domain-info");
    info.append(
      el("span", "domain-name", domain),
      el("span", "domain-meta", `${tabs.length} tab${tabs.length > 1 ? "s" : ""} · ${idleFor(oldest)}`),
    );

    const actions = el("div", "domain-actions");
    actions.append(
      iconButton("action-btn action-keep", ICONS.shield, `Keep ${domain}`, async () => {
        await animateKeep(card);
        bumpCount(inactiveCount, -tabIds.length);
        await sendMessage({ type: "KEEP_DOMAIN", domain });
        await refresh();
      }),
      iconButton("action-btn action-snooze", ICONS.snooze, "Snooze", async (btn) => {
        await animateSnooze(card, btn);
        bumpCount(inactiveCount, -tabIds.length);
        await sendMessage({ type: "SNOOZE_TABS", tabIds });
        await refresh();
      }),
      iconButton("action-btn action-close", ICONS.close, "Close", async () => {
        await animateClose(card);
        bumpCount(inactiveCount, -tabIds.length);
        await sendMessage({ type: "CLOSE_TABS", tabIds });
        await refresh();
      }),
    );

    row.append(makeTile(domain, tabs[0].favIconUrl), info, actions);

    const tabList = el("div", openDomains.has(domain) ? "tab-list" : "tab-list collapsed");
    for (const tab of tabs) {
      const item = el("div", "tab-item");
      const title = el("button", "tab-title", tab.title || tab.url);
      title.title = `Go to: ${tab.title || tab.url}`;

      const tabActions = el("div", "tab-actions");
      tabActions.append(
        iconButton("tab-action action-close", ICONS.close, "Close this tab", async () => {
          await animateClose(item);
          await sendMessage({ type: "CLOSE_TABS", tabIds: [tab.tabId] });
          await refresh();
        }),
      );

      item.append(title, el("span", "tab-time", idleFor(tab.lastActive)), tabActions);
      item.addEventListener("click", () => goToTab(tab.tabId));
      tabList.appendChild(item);
    }

    row.addEventListener("click", () => {
      const open = tabList.classList.toggle("collapsed") === false;
      if (open) openDomains.add(domain);
      else openDomains.delete(domain);
    });
    tabList.addEventListener("transitionend", updateFade);
    card.append(row, tabList);
    // Only sites that newly appear after opening get the pop-in
    if (!firstRender && !before.has(domain)) card.classList.add("is-new");
    fresh.push(card);
  }

  inactiveList.replaceChildren(...fresh);
  firstRender = false;
}

// Switch the browser to a tab (and bring its window to the front)
async function goToTab(tabId: number) {
  try {
    const tab = await chrome.tabs.update(tabId, { active: true });
    if (tab?.windowId != null) await chrome.windows.update(tab.windowId, { focused: true });
    window.close();
  } catch {
    await refresh(); // tab no longer exists
  }
}

// ─── Render keep list ────────────────────────────────────────────────
let shownKeep: Set<string> | null = null;

function shake(node: Element) {
  play(node, [
    { transform: "translateX(0)" }, { transform: "translateX(-5px)" }, { transform: "translateX(5px)" },
    { transform: "translateX(-3px)" }, { transform: "translateX(2px)" }, { transform: "translateX(0)" },
  ], { duration: 320, easing: "ease-out", fill: "none" });
}

function renderKeepList(data: DomainKeepList) {
  const domains = Object.keys(data).sort();
  const before = shownKeep;
  shownKeep = new Set(domains);
  keepCount.textContent = String(domains.length);
  keeplist.replaceChildren();
  keeplist.classList.toggle("card", domains.length > 0);

  if (domains.length === 0) {
    const empty = el("div", "empty-keep");
    const art = el("img", "empty-keep-art") as HTMLImageElement;
    art.src = "/art/keep.svg";
    art.alt = "";
    empty.append(art, el("span", "", "Nothing protected yet"));
    keeplist.appendChild(empty);
    keeplist.classList.remove("keeplist");
    return;
  }
  keeplist.classList.add("keeplist");

  for (const domain of domains) {
    const item = el("div", "keep-item");
    item.dataset.domain = domain;
    if (before && !before.has(domain)) {
      // play once: drop the marker when it's done, or switching tabs replays it
      item.classList.add("is-new");
      item.addEventListener("animationend", (e) => {
        if (e.animationName === "tile-pop") item.classList.remove("is-new");
      });
    }
    item.append(
      keepTile(domain),
      el("span", "keep-domain", domain),
      iconButton("btn-remove", ICONS.remove, `Remove ${domain}`, async () => {
        item.style.pointerEvents = "none";
        const done = sendMessage({ type: "REMOVE_KEEP_DOMAIN", domain });
        await animateClose(item);
        bumpCount(keepCount, -1);
        shownKeep?.delete(domain);
        await done;
        await refresh();
      }),
    );
    keeplist.appendChild(item);
  }
}

// ─── Render settings ─────────────────────────────────────────────────
function renderChips<T>(
  container: HTMLElement,
  options: { label: string; value: T }[],
  selected: T,
  onPick: (value: T) => void,
) {
  container.replaceChildren();
  for (const opt of options) {
    const chip = el("button", "chip", opt.label);
    const active = opt.value === selected;
    chip.classList.toggle("active", active);
    chip.setAttribute("role", "radio");
    chip.setAttribute("aria-checked", String(active));
    chip.addEventListener("click", () => onPick(opt.value));
    container.appendChild(chip);
  }
}

function formatMinutes(min: number): string {
  if (min < 60) return `${min} min`;
  const trim = (n: number) => String(Math.round(n * 10) / 10);
  if (min < 1440) return `${trim(min / 60)} h`;
  return `${trim(min / 1440)} d`;
}

const UNITS = [
  { label: "min", value: 1 },
  { label: "hours", value: 60 },
  { label: "days", value: 1440 },
];

// 4 preset chips + a "Custom" chip that opens a tiny number + unit input
const openCustom = new Set<HTMLElement>();

function renderTimeSetting(
  container: HTMLElement,
  presets: { label: string; value: number }[],
  selected: number,
  onPick: (value: number) => void,
) {
  const isPreset = presets.some((p) => p.value === selected);
  renderChips(container, presets, isPreset ? selected : NaN, onPick);

  const custom = el("button", "chip chip-custom", isPreset ? "Custom" : formatMinutes(selected));
  custom.title = "Custom: 1 min to 7 days";
  container.classList.add("time-chips");
  custom.classList.toggle("active", !isPreset);
  container.appendChild(custom);

  const row = el("div", "custom-row");
  const input = el("input", "input custom-input") as HTMLInputElement;
  input.type = "number";
  input.min = "1";
  input.setAttribute("aria-label", "Custom amount");
  const unit = el("select", "input custom-unit") as HTMLSelectElement;
  unit.setAttribute("aria-label", "Unit");
  for (const u of UNITS) {
    const opt = document.createElement("option");
    opt.value = String(u.value);
    opt.textContent = u.label;
    unit.appendChild(opt);
  }
  // prefill with the current value in the largest whole unit
  const start = selected > 0 ? selected : 30;
  const best = [...UNITS].reverse().find((u) => start % u.value === 0) ?? UNITS[0];
  input.value = String(start / best.value);
  unit.value = String(best.value);

  const set = el("button", "btn-add custom-set", "Set");
  const hint = el("span", "custom-hint", "1 min – 7 days");
  const apply = () => {
    const raw = Number(input.value) * Number(unit.value);
    if (!Number.isFinite(raw) || raw <= 0) {
      input.focus();
      return;
    }
    const minutes = Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, Math.round(raw)));
    openCustom.delete(container);
    onPick(minutes);
  };
  set.addEventListener("click", apply);
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") apply(); });
  row.append(input, unit, set, hint);
  row.classList.toggle("hidden", !openCustom.has(container));
  container.appendChild(row);

  custom.addEventListener("click", () => {
    const show = row.classList.contains("hidden");
    row.classList.toggle("hidden", !show);
    if (show) {
      openCustom.add(container);
      input.focus();
      input.select();
    } else {
      openCustom.delete(container);
    }
  });
}

function renderSettings(settings: ArcSettings) {
  currentSettings = settings;
  renderModeToggle(settings.mode);

  renderTimeSetting(chipsInactivity, SLEEPY_OPTIONS, settings.inactivityMinutes, async (value) => {
    currentSettings.inactivityMinutes = value;
    await saveSettings();
    await refresh();
  });

  renderTimeSetting(chipsInterval, CHECK_INTERVALS, settings.checkIntervalMinutes, async (value) => {
    currentSettings.checkIntervalMinutes = value;
    await saveSettings();
    await refresh();
  });

  renderTimeSetting(chipsAway, AWAY_OPTIONS, settings.awayMinutes ?? DEFAULT_SETTINGS.awayMinutes ?? 60, async (value) => {
    currentSettings.awayMinutes = value;
    await saveSettings();
    renderSettings(currentSettings);
  });

  const density = settings.density ?? "comfy";
  applyDensity(density);
  renderChips(chipsDensity, DENSITIES, density, async (value) => {
    currentSettings.density = value;
    applyDensity(value);
    await saveSettings();
    renderSettings(currentSettings);
  });

  const accent = findAccent(settings.accentColor);
  applyAccentColor(accent);

  accentPicker.replaceChildren();
  for (const color of ACCENT_COLORS) {
    const btn = el("button", "accent-swatch");
    btn.title = color.name;
    btn.setAttribute("aria-label", color.name);
    btn.setAttribute("aria-pressed", String(color === accent));
    btn.classList.toggle("active", color === accent);

    const dot = el("span", "swatch-dot");
    dot.style.background = color.value;
    dot.style.boxShadow = `inset 0 0 0 6px ${color.soft}`;
    btn.append(dot, el("span", "swatch-name", color.name));

    btn.addEventListener("click", async () => {
      currentSettings.accentColor = color.value;
      await saveSettings();
      renderSettings(currentSettings);
    });
    accentPicker.appendChild(btn);
  }
}

// ─── Refresh data ────────────────────────────────────────────────────
async function refresh(_opts: { animate?: boolean } = {}) {

  try {
    const [pendingResult, keepResult, settingsResult] = await Promise.all([
      sendMessage<{ data: PendingClosures }>({ type: "GET_PENDING_CLOSURES" }),
      sendMessage<{ data: DomainKeepList }>({ type: "GET_KEEP_LIST" }),
      sendMessage<{ data: ArcSettings }>({ type: "GET_SETTINGS" }),
    ]);

    const settings = settingsResult.data || { ...DEFAULT_SETTINGS };
    renderSettings(settings);
    renderKeepList(keepResult.data || {});

    const pendingData = settings.mode === "off" ? {} : pendingResult.data || {};
    const totalInactive = Object.values(pendingData).flat().length;
    inactiveCount.textContent = String(totalInactive);

    hasSleepy = totalInactive > 0;
    updateBulkActions();
    sectionInactive.classList.toggle("hidden", totalInactive === 0);
    sectionEmpty.classList.toggle("hidden", totalInactive > 0);
    sectionEmpty.classList.toggle("is-off", settings.mode === "off");

    if (totalInactive > 0) {
      await renderInactiveTabs(pendingData);
    } else {
      const paused = settings.mode === "off";
      emptyTitle.textContent = paused ? "Paused" : "All fresh";
      emptyArt.src = paused ? "/art/paused.svg" : "/art/fresh.svg";
    }
  } catch (err) {
    console.error("Failed to load data:", err);
  } finally {
    requestAnimationFrame(updateFade);
  }
}

// ─── Event listeners ─────────────────────────────────────────────────
async function allPendingTabIds(): Promise<number[]> {
  const result = await sendMessage<{ data: PendingClosures }>({ type: "GET_PENDING_CLOSURES" });
  return Object.values(result.data || {}).flat().map((t) => t.tabId);
}

btnCheck.addEventListener("click", () => checkNow());

$("btn-close-all").addEventListener("click", async () => {
  const tabIds = await allPendingTabIds();
  if (tabIds.length === 0) return;
  if (confirm(`Close ${tabIds.length} sleepy tabs?`)) {
    await sendMessage({ type: "CLOSE_TABS", tabIds });
    await refresh();
  }
});

$("btn-snooze-all").addEventListener("click", async () => {
  const tabIds = await allPendingTabIds();
  if (tabIds.length === 0) return;
  await sendMessage({ type: "SNOOZE_TABS", tabIds });
  await refresh();
});

$("btn-add-domain").addEventListener("click", async () => {
  let domain = inputDomain.value.trim();
  if (!domain) return;
  domain = getDomain("https://" + domain.replace(/^https?:\/\//, ""));
  if (!domain) return shake(inputDomain);
  const existing = keeplist.querySelector<HTMLElement>(`.keep-item[data-domain="${CSS.escape(domain)}"]`);
  if (existing) {
    inputDomain.value = "";
    shake(existing);
    return;
  }
  await sendMessage({ type: "KEEP_DOMAIN", domain });
  inputDomain.value = "";
  play($("btn-add-domain"), [{ transform: "scale(1)" }, { transform: "scale(0.9)" }, { transform: "scale(1.06)" }, { transform: "scale(1)" }], { duration: 300, easing: "ease-out", fill: "none" });
  await refresh();
  bumpCount(keepCount, 0);
});

inputDomain.addEventListener("keydown", (e) => {
  if (e.key === "Enter") $("btn-add-domain").click();
});

// ─── Init ────────────────────────────────────────────────────────────
// Opening the popup just shows the current list: the background already
// keeps it fresh, so no loading animation here.
document.addEventListener("DOMContentLoaded", () => refresh());
