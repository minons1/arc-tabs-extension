<p align="center">
  <img src="publish-assets/promo-marquee-1400x560.png" alt="Arc Tabs: tabs that tidy themselves" width="100%" />
</p>

<p align="center">
  <b>Tabs that tidy themselves.</b><br />
  Arc Tabs spots the tabs you've stopped using and helps you keep, snooze or close them in one click.
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/arc-tabs/eocncikkgmebembbbjndnohgckjeinbb"><img src="https://img.shields.io/badge/Chrome_Web_Store-Download_now-6b57d6?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Download on the Chrome Web Store" /></a>
</p>

<p align="center">
  <a href="https://github.com/minons1/arc-tabs-extension/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/minons1/arc-tabs-extension/ci.yml?branch=main&label=CI" alt="CI status" /></a>
  <a href="https://chromewebstore.google.com/detail/arc-tabs/eocncikkgmebembbbjndnohgckjeinbb"><img src="https://img.shields.io/chrome-web-store/v/eocncikkgmebembbbjndnohgckjeinbb?label=Chrome%20Web%20Store&color=6b57d6" alt="Chrome Web Store version" /></a>
  <a href="CHANGELOG.md"><img src="https://img.shields.io/github/package-json/v/minons1/arc-tabs-extension?label=version&color=a8521c" alt="Version" /></a>
  <a href="#license"><img src="https://img.shields.io/badge/license-MIT-7a5600" alt="MIT license" /></a>
</p>

---

## Why Arc Tabs

You open a tab, then another, and by Friday there are forty of them. Arc Tabs quietly keeps track of which ones you actually use. Anything you haven't touched in a while becomes **sleepy**, and you decide what happens to it. You can also let Arc Tabs clean up on its own.

It works in Chrome, Brave, Edge, Vivaldi and any other Chromium browser. Everything stays on your device.

## What it does

<table>
  <tr>
    <td width="50%"><img src="publish-assets/screenshot-tabs-1280x800.png" alt="Sleepy tabs grouped by site" /></td>
    <td width="50%"><img src="publish-assets/screenshot-protected-1280x800.png" alt="Protected sites" /></td>
  </tr>
  <tr>
    <td><b>Sleepy tabs, sorted by site.</b> See which tabs went quiet and how long ago, grouped by domain. Expand a site to jump to a tab or close just one.</td>
    <td><b>Protect what matters.</b> Lock a site so its tabs are never flagged or closed, like your inbox, docs or calendar.</td>
  </tr>
  <tr>
    <td width="50%"><img src="publish-assets/screenshot-settings-1280x800.png" alt="Settings" /></td>
    <td width="50%"><img src="publish-assets/screenshot-empty-1280x800.png" alt="All fresh" /></td>
  </tr>
  <tr>
    <td><b>Make it yours.</b> Pick when a tab counts as sleepy (30 min to 48 h), how often to check, the list size (Comfy, Compact or Tiny) and an accent colour.</td>
    <td><b>All fresh.</b> Once everything is tidy, you get a calm empty state instead of a wall of tabs.</td>
  </tr>
</table>

### One click per site

| | Action | What happens |
|---|---|---|
| <img src="public/art/keep.svg" width="28" /> | **Protect** | The site is added to your protected list and its tabs are never closed |
| <img src="public/art/snooze.svg" width="28" /> | **Snooze** | Resets the timer, so the tabs stay and get another full window |
| <img src="public/art/close.svg" width="28" /> | **Close** | Closes every sleepy tab from that site |

There are also **Snooze all** and **Close all** buttons for when you just want a clean slate.

### Three modes

| Mode | What Arc Tabs does |
|---|---|
| **Off** | Nothing. No tracking and no badge. |
| **Manual** | Flags sleepy tabs and shows a count on the icon. You decide what to close. |
| **Auto** | Same as Manual, plus it tidies up for you: stale tabs are closed when the browser starts, and after you've been away for a while (1 hour by default, adjustable or off). |

Pinned tabs, protected sites and the tab you're looking at are always left alone.

## Install

**Chrome Web Store (recommended):** [Download Arc Tabs](https://chromewebstore.google.com/detail/arc-tabs/eocncikkgmebembbbjndnohgckjeinbb)

**From source:**

1. `pnpm install && pnpm build`
2. Open `chrome://extensions` (or `brave://extensions`, `edge://extensions` and so on)
3. Turn on **Developer mode**
4. Click **Load unpacked** and pick the `dist/` folder

## Privacy

Arc Tabs has no servers, analytics or accounts. Tab activity, settings and your protected list are kept in `chrome.storage.local` on your device and never leave it.

## How it works

<details>
<summary>Under the hood</summary>

- **Tracking.** The background service worker records when each tab was last focused or navigated. An alarm (every 5 minutes by default) flags tabs idle past your threshold (12 hours by default) and groups them by domain.
- **Restarts.** Restored tabs inherit their real last-active time from the previous session (matched by URL), so a tab that was already stale stays stale. A check runs a few seconds after startup.
- **Away cleanup.** In Auto mode, the `idle` API notices when you step away, lock the screen or close the lid. If you're gone longer than the away setting, stale tabs are closed.

```
src/
├── shared.ts          # Types, constants, helpers
├── background/main.ts # Service worker: tracking, alarms, idle, messages
└── popup/             # Popup UI (index.html, main.ts, style.css)
public/
├── manifest.json      # Manifest V3
├── art/               # Illustrations and action icons
└── icons/             # Extension icons
```

</details>

## Develop

```bash
pnpm install
pnpm dev     # rebuild on change
pnpm build   # production build into dist/
```

See [AGENTS.md](AGENTS.md) for architecture notes and [CHANGELOG.md](CHANGELOG.md) for what's new.

## License

MIT
