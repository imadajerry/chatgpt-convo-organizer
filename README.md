# ChatGPT Project Organizer

Chrome MV3 extension prototype that classifies ChatGPT conversations and moves them into native ChatGPT Projects.

## MVP scope

- Runs only on `https://chatgpt.com/*`.
- Detects stable conversations with `MutationObserver` plus inactivity debounce.
- Classifies conversations with configurable keyword rules, with an optional title-only mode.
- Uses confidence routing:
  - `>= 0.85`: auto-move
  - `0.55` to `0.84`: ask with a lightweight approval card
  - `< 0.55`: leave untouched
- Discovers existing Projects from the ChatGPT sidebar, remembers seen Project names, and fuzzy-matches names to avoid near duplicates.
- Can create missing Projects through ChatGPT UI automation when enabled.
- Learns from approvals by boosting matched keywords for the chosen project.
- Stores settings, decisions, ignored chats, aliases, learning data, remembered Project names, panel position, and the last review session summary in `chrome.storage.local`.
- Includes dry-run and debug modes.
- Adds an in-page **Organize visible chats** control that batch-processes sidebar conversations one at a time, with optional auto-scroll to load more chats first.

## Privacy and security

- The extension can read visible ChatGPT conversation text on `https://chatgpt.com/*` because local classification needs page content.
- Classification runs locally in the content script. The extension does not use an AI API, backend, analytics, remote logging, or network calls.
- Full conversation text is not persisted. `chrome.storage.local` stores settings, per-chat decisions, ignored chat IDs, Project aliases, learned keyword boosts, remembered Project names, panel position, and the last review session summary.
- Title-only mode limits classification input to chat titles for users who do not want message text read for categorization.
- Local extension storage is not encrypted by this extension, so Project names, chat IDs, chat titles in review summaries, and learned keywords may still reveal topics on a machine/profile where Chrome storage is accessible.
- The options page includes **Clear local data** to remove organizer settings, decisions, ignored chat IDs, aliases, learned keyword boosts, review sessions, and logs from `chrome.storage.local`.
- Dry run is enabled by default so new installs classify and report intended moves before changing ChatGPT Projects.
- Any future semantic or AI-based classifier should be opt-in and clearly show what text would be sent outside the browser.

## Architecture

- `src/content-script.ts`: page coordinator and confidence routing.
- `src/conversation-detector.ts`: active conversation snapshotting and stable-change detection.
- `src/classifier.ts`: keyword classifier with user-learned boosts.
- `src/project-manager.ts`: Project discovery, caching, and fuzzy matching.
- `src/ui-automation.ts`: native ChatGPT UI actions for creating Projects and moving chats.
- `src/approval-ui.ts`: human-in-the-loop card.
- `src/storage-manager.ts`: local persistence.
- `src/settings.ts`: extension options UI.
- `src/sidebar-batch.ts`: visible sidebar chat discovery and sequential navigation.
- `src/batch-ui.ts`: in-page batch organizer controls.
- `src/service-worker.ts`: MV3 lifecycle hook.

## Setup

1. Install dependencies:

   ```powershell
   npm install
   ```

2. Build:

   ```powershell
   npm run build
   ```

3. Open Chrome Extensions:

   ```text
   chrome://extensions
   ```

4. Enable Developer mode, choose **Load unpacked**, and select this folder.

5. Open ChatGPT at `https://chatgpt.com/`.

## Operating notes

- Start with **Dry run** enabled from the extension popup/options page. The extension will classify and log intended moves without changing Projects.
- Turn on **Debug logs** to inspect behavior in DevTools.
- Use **Organize visible chats** on ChatGPT to process sidebar conversations. The overlay shows a rolling report with each chat title, outcome, suggested project, and confidence. Enable auto-scroll in the overlay or options page when you want the extension to scroll the sidebar and collect more loaded chats before processing.
- Tune rules in the options page as JSON where keys are Project names and values are keyword arrays.
- The UI automation relies on accessible labels and visible text fallbacks. It is intentionally conservative and logs failures instead of forcing brittle clicks.

## Troubleshooting

- After every `npm run build` (or `git pull`), click the reload icon on the extension in `chrome://extensions` **and** refresh the ChatGPT tab. The old content script stays active until you do both.
- Nothing happens on ChatGPT: check the extension is enabled and that you are on `https://chatgpt.com/`. Turn on **Debug logs** and look for `[Project Organizer]` lines in DevTools.
- Moves fail after a ChatGPT redesign: the move relies on ChatGPT's own menus (⋯ → Move to project). Report which step fails; warnings in the console name it.
- Rules are plain JSON in the options page. Invalid JSON is not saved.

## Edge cases handled

- Repeated DOM updates are debounced.
- The same chat fingerprint is not processed repeatedly.
- Low-confidence chats are left untouched.
- Ambiguous chats ask for approval and can be ignored per chat.
- Similar Project names are fuzzy matched before project creation.
- Dry-run mode avoids destructive organization mistakes during testing.
- Batch mode processes chats sequentially and can be stopped after the current chat.

## Future improvements

- Optional semantic classifier for low-confidence keyword results.
- Dedicated diagnostics page with recent logs.
- Stronger Project discovery once ChatGPT exposes stable project metadata.
- Integration tests against mocked ChatGPT DOM fixtures.
- Import/export of learned rules and project aliases.
