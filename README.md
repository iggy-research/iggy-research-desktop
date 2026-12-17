<div align="center">

<img src="src-tauri/icons/128x128@2x.png" width="96" height="96" alt="Iggy Research icon">

# Iggy Research

**A Markdown writing app with an AI editor that asks questions instead of writing for you.**

Notes link into a second brain, and a finished thought goes to your blog, newsletter and RSS — without switching tools.

[![Latest release](https://img.shields.io/github/v/release/iggy-research/iggy-research-desktop?label=download&color=2ea043)](https://github.com/iggy-research/iggy-research-desktop/releases/latest)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue)](LICENSE)
![macOS · Windows · Linux](https://img.shields.io/badge/platform-macOS%20%C2%B7%20Windows%20%C2%B7%20Linux-lightgrey)
[![CI](https://github.com/iggy-research/iggy-research-desktop/actions/workflows/ci.yml/badge.svg)](https://github.com/iggy-research/iggy-research-desktop/actions/workflows/ci.yml)

[**Download**](https://github.com/iggy-research/iggy-research-desktop/releases/latest) ·
[Website](https://iggy-research.com) ·
[Manifesto](https://iggy-research.com/manifest)

<img src="docs/screenshots/editor.png" alt="Iggy Research: library, live Markdown editor and the AI panel" width="900">

</div>

## ✨ Why Iggy Research

- ✍️ **The text stays yours.** The AI reviews, questions and points out — it never writes paragraphs for you.
  Think of an editor sitting next to you, not a ghostwriter.
- 📁 **Your files, your folder.** Notes are plain Markdown files on your disk. No lock-in, no proprietary database;
  open the same folder in any other editor.
- 🤖 **Your model, your choice.** Use your own [OpenRouter](https://openrouter.ai) key, a **local model**
  (Ollama, LM Studio — nothing leaves your computer), or sign in and use AI without a key.
- 🚀 **Write → think → publish in one place.** A focused editor, a linked second brain, an RSS reader and publishing to
  a blog, newsletter, WordPress or Ghost.
- ⚡ **Small and fast.** Tauri 2 with the system WebView: about 10 MB, not ~150 MB as with Electron.
- 🔓 **Open source.** AGPL-3.0, so anyone can check what the app sends and how end-to-end encryption works.

## Contents

- [Download and install](#-download-and-install)
- [Features](#-features) — [Writing](#-writing) · [AI editor](#-ai-editor) · [Writing sessions](#️-writing-sessions) ·
  [Second brain](#-second-brain) · [Sync](#️-sync-and-accounts) · [Publishing](#-publishing) · [RSS](#-rss-reader)
- [Free and paid](#-free-and-paid)
- [Privacy and data](#-privacy-and-data)
- [Keyboard shortcuts](#️-keyboard-shortcuts)
- [Development](#️-development)
- [Contributing](#-contributing)
- [License](#-license)

## 📦 Download and install

Get the latest build from the [**Releases**](https://github.com/iggy-research/iggy-research-desktop/releases/latest) page:

| System | File |
|---|---|
| macOS, Apple Silicon (M1 and newer) | `Iggy.Research_<version>_aarch64.dmg` |
| macOS, Intel | `Iggy.Research_<version>_x64.dmg` |
| Windows 10 and 11 | `Iggy.Research_<version>_x64-setup.exe` (installs for your user, no admin rights needed) |
| Linux, any distribution | `Iggy.Research_<version>_amd64.AppImage` (make executable and run) |
| Ubuntu, Debian | `Iggy.Research_<version>_amd64.deb` |
| Fedora, openSUSE | `Iggy.Research-<version>-1.x86_64.rpm` |

**macOS:** the app is signed with a Developer ID and notarized by Apple. Open the `.dmg` and drag
**Iggy Research** to Applications.

**Windows:** the installer is not code-signed yet. If SmartScreen warns about it, choose **More info** → **Run anyway**.
The installer downloads Microsoft Edge WebView2 if it is missing (it ships with Windows 11 and current Windows 10).

On first launch the app creates an `Iggy Research` folder in your Documents with linked welcome notes that explain
everything below. They are ordinary files — edit or delete them.

## 🧰 Features

### 📝 Writing

- **One text column**, live Markdown: markup disappears when the cursor leaves the line (**Live**, ⌘/Ctrl+Shift+M
  switches to raw Markdown). Headings, emphasis, lists, tasks, tables, code with syntax highlighting, math (LaTeX),
  footnotes, callouts (`> [!tip]`), comments (`%% … %%`), images, video, audio and PDFs.
- **Focus mode** (⌘/Ctrl+Shift+F): dims everything except the current paragraph; press again for the current sentence.
- **Typewriter mode** (⌘/Ctrl+Shift+T): the current line stays in the middle of the screen.
- **Preview** (⌘/Ctrl+P): the finished document in a serif typeface.
- **Autosave**: a file saved once saves itself 1.5 s after you stop typing and when you switch files or close the
  window (can be turned off). The dot next to the file name shows the state: red — not on disk yet, yellow — unsaved, green — saved.
- **Version history** (⟲): local snapshots in `.iggy/history` (at most one per 5 minutes, last 100) plus server versions
  when sync is on; preview and restore any of them.
- **Drag and drop or paste** images and files — they are copied to the library's `Attachments` folder.
- Light and dark themes, configurable body and heading fonts and text size, word count and reading time.

### 🤖 AI editor

The AI reads with you, but **the text stays yours**: it asks, points out and reminds — it doesn't write paragraphs for you.
Models come from [OpenRouter](https://openrouter.ai) (your own key) or run **locally** with Ollama or LM Studio.
Every task can use its own model (e.g. a fast one for live review, a stronger one for summaries).

**While you write** — **paragraph review** after a pause or when you leave a paragraph: correctness, clarity, consistency.
By default it only *points out* problems and explains why; “before → after” suggestions can be turned on in settings.
⌘/Ctrl+Shift+L re-runs it; the prompt is fully editable.

**Buttons in the AI panel**

| Tool | What it does |
|---|---|
| Summarize | The note's thesis in one sentence, key points, questions that push the thought further |
| Links | Which of your notes connect to this one and where to link them |
| Clichés | Sentences that sound like average internet text — underlined in the editor, never rewritten |
| Counter | Devil's advocate for the selection, paragraph or note: counterargument, weakest assumption, the question you must answer |
| Before | “You used to think otherwise” — contradictions with your older notes on the same topic |

<details>
<summary><b>More tools</b></summary>

| Tool | What it does |
|---|---|
| Conversation with readers | Readers' replies to the published post → threads, questions, disagreement, topics for the next note |
| Socratic dialogue | One question at a time, digging into your answers; save the conversation as a note |
| Non-obvious connections | The same mechanism in your notes from completely different fields |
| Resurface notes | Notes untouched for 60+ days that fit what you are working on now |
| Your claim? | The text's thesis in one sentence and whether the text defends it |
| Assumption test | What the text takes for granted, as questions |
| Lay reader | Places where someone outside the field gets lost — underlined, not fixed |
| Starter questions | Instead of an outline: 5 questions whose answers become the text |
| Pre-publication check | Facts and quotes to verify, inconsistencies, typos |

</details>

AI replies in the language of the document (detected offline for 9 languages). Tools that compare notes pick the
relevant ones **locally** and send only excerpts, never the whole library.

### ⏱️ Writing sessions

Write first, organise later — freewriting to a goal, e.g. **2,000 words** (the **Session** button in the toolbar, ⌘/Ctrl+Shift+W).
While you write, the AI review, the AI panel and the library are hidden; the status bar shows progress and time;
optionally nothing can be deleted (Backspace, Delete, cut, undo). When you stop for a while, a **prompt** appears — a ready-made question
(local, no AI) or one short question from the AI based on what you just wrote.
After the session: **Centre of gravity**, **Reverse outline** and **Note candidates** (each candidate becomes a note
with your own quote and links in one click). Words, minutes and your streak are counted on this computer only.

<details>
<summary><b>GTD and writing exercises</b></summary>

**GTD** (David Allen): a **mind sweep** (everything on your mind as a checklist, prompts from a trigger list, a processing
cheat sheet at the end) and the **horizons of focus** (purpose → vision → goals → areas → projects → next actions,
a prompt per horizon); both saved in `GTD/`.

**Exercises from therapy** (self-help, not therapy) — research-based writing exercises with a short guide and
prompts that fit them: **expressive writing** (James Pennebaker; 15–20 minutes, best 3–4 days in a row),
a **thought record** from CBT (a note template with steps; the prompt follows the step you are in),
a **self-compassion letter** (Kristin Neff), an **unsent letter** and **Obituary → goals** (write your own
obituary, draw your values from it, rate the gap, set goals for the year and a step for this week; saved in `Goals/`
with a review date). The dialog shows where to get help in a crisis.

</details>

### 🧠 Second brain

<img src="docs/screenshots/second-brain.png" alt="A note with [[links]] and #tags in the live Markdown editor" width="900">

- **Library** (☰, ⌘/Ctrl+Shift+E): a folder tree of your notes folder — collapsible folders, new notes and folders,
  rename, move (drag and drop or right-click → *Move to…*), delete to the system Trash, favorites on top (⌘/Ctrl+Shift+D).
- **`[[Links]]`** between notes: autocomplete after `[[`, `[[Note|alias]]`, `[[Note#Heading]]`; ⌘/Ctrl+click or
  ⌘/Ctrl+Enter opens a link, and a link to a missing note creates it. **Renaming or moving a note updates links** everywhere.
- **Backlinks** and **unlinked mentions** (notes that mention this one as plain text, with a **Link** button).
- **`#tags`** and nested `#tags/like/this` — ⌘/Ctrl+click a tag to see its notes.
- **Search** (⌘/Ctrl+Shift+O) in note names and contents, with a snippet; `#` lists all tags.
  **Find and replace** in the open note with ⌘/Ctrl+F.
- **Outline** of the open note (click a heading to jump), **back / forward** between notes (⌘/Ctrl+Alt+← / →).
- **Daily note** (⌘/Ctrl+Shift+J) and **templates** in `Templates/` with `{{date}}`, `{{time}}` and `{{title}}`.
- **Properties** — YAML at the top of a note (`title`, `tags`, `date`, `aliases`, …) shows as a tidy table.
- **Embeds**: `![[image.png|300]]`, `![[talk.mp3]]`, `![[paper.pdf]]`.
- **Command palette** (⌘/Ctrl+K): every command and AI tool in one searchable list.

### ☁️ Sync and accounts

Sync is optional — the app works fully offline with files on your disk.

- **Without an account**: sync through **Git** (commit, pull --rebase, push to your own remote) or keep the
  library in iCloud Drive / Dropbox / Google Drive.
- **With iggy-research.com** (☁): sign in **without a password** — a 6-digit code by email, or Google / Apple.
  Offline-first sync every 2 minutes and shortly after saving; conflicts never lose text (the other version is kept as
  `Name (conflict <date>).md`); choose which folders and notes to sync; attachments up to 25 MB sync too.
- **End-to-end encryption** (optional): content, file names and attachments are encrypted on your device
  (AES-GCM, key derived from your passphrase with PBKDF2); the server only stores ciphertext. The passphrase can't be recovered.
- **Self-hosted**: point the app at your own server under ☁ → *Custom server (advanced)*.

### 📣 Publishing

Open **↗** (⌘/Ctrl+Shift+U):

- **Iggy blog** — every top-level folder of your library is a blog: `Essays/2026/Writing.md` →
  `iggy-research.com/@you/essays/writing`. Posts (dated, in RSS and the newsletter) or digital-garden notes
  (with backlinks); public, link-only or private. Images upload with the post, `[[links]]` between published notes keep
  working, and you can **email the post to subscribers**. Readers can reply privately under any post.
- **Export** — a note as Markdown (with images) or HTML, or the whole library as a **static site** with working links,
  a table of contents and an RSS feed (ready for GitHub Pages, Netlify or your own server).
- **WordPress** (application password) and **Ghost** (Admin API key) — publish as a draft or live.
- **Substack** — copies the note as formatted text for its editor (Substack has no publishing API).

### 📰 RSS reader

**≋** opens a reader for blogs, newsletters and journals. Add a feed or just a site address (the feed is discovered
automatically). Read in the app, open in the browser, or **save an article as a note** in `Sources/`
with the article quoted and a *My thoughts* section.

### ⚙️ Settings

**⚙** (⌘/Ctrl+,): interface language (English / Polish) and document language, fonts and text size, autosave,
anonymous usage stats (**off by default**), the OpenRouter key and a model per task (with prices, context window and
favorites), paragraph review mode and prompt, and local model servers — Ollama (`http://localhost:11434`) and
LM Studio (`http://localhost:1234`, enable CORS in its server settings).

## 💸 Free and paid

**The app is free and open source.** The editor, your Markdown files, AI with your own key or a local model,
Git sync and static export need no account.

Signed in to iggy-research.com, AI also works **without a key**: 20 requests a month on the Free plan.
**Plus ($10/month)** adds sync, blogs, newsletter and AI for everyday writing; **Pro ($20/month)** has about 4× the
AI limit and the strongest models. Your own key or a local model has no limit, and a self-hosted server doesn't charge.

## 🔒 Privacy and data

- Notes are plain Markdown files in a folder you choose; settings live in the app's data folder (`settings.json`).
- **AI**: only the reviewed paragraph and part of the document as context are sent (whole-note tools send the note
  and, for comparisons, excerpts of a few notes picked locally). With your own key requests go straight to OpenRouter
  and the key never leaves the device. With a local model nothing leaves your computer.
- **Sync** sends only what you choose; with end-to-end encryption the server sees ciphertext only.
- **Usage stats** are off by default. When you turn them on, the app sends once a day only counts of features used,
  the app version, the OS and a random install ID — never note contents, file names or account data.
- The app is open source, so all of the above can be checked in [`src/`](src).

## ⌨️ Keyboard shortcuts

| Action | macOS | Windows and Linux |
|---|---|---|
| New file / open / save | ⌘N / ⌘O / ⌘S | Ctrl+N / Ctrl+O / Ctrl+S |
| Save as | ⌘⇧S | Ctrl+Shift+S |
| Command palette | ⌘K | Ctrl+K |
| Preview | ⌘P | Ctrl+P |
| Focus mode (paragraph → sentence → off) | ⌘⇧F | Ctrl+Shift+F |
| Typewriter mode | ⌘⇧T | Ctrl+Shift+T |
| Live preview on/off | ⌘⇧M | Ctrl+Shift+M |
| AI panel on/off | ⌘⇧A | Ctrl+Shift+A |
| Review the current paragraph again | ⌘⇧L | Ctrl+Shift+L |
| Start / end a writing session | ⌘⇧W | Ctrl+Shift+W |
| Library | ⌘⇧E | Ctrl+Shift+E |
| New note in the library | ⌘⇧N | Ctrl+Shift+N |
| Search notes (names and contents; `#` lists tags) | ⌘⇧O | Ctrl+Shift+O |
| Find and replace in the note | ⌘F | Ctrl+F |
| Next / previous match | ⌘G / ⌘⇧G | Ctrl+G / Ctrl+Shift+G |
| Back / forward between opened notes | ⌘⌥← / ⌘⌥→ | Ctrl+Alt+← / Ctrl+Alt+→ |
| Daily note | ⌘⇧J | Ctrl+Shift+J |
| Add / remove favorite | ⌘⇧D | Ctrl+Shift+D |
| Publish | ⌘⇧U | Ctrl+Shift+U |
| Open the link under the cursor | ⌘Enter or ⌘click | Ctrl+Enter or Ctrl+click |
| List the notes with a `#tag` | ⌘click the tag | Ctrl+click the tag |
| Settings | ⌘, | Ctrl+, |
| Welcome notes | F1 | F1 |
| Rename the file | F2 | F2 |

Back and forward also work with the mouse side buttons. Every command is also in the command palette.

## 🛠️ Development

**Stack:** Tauri 2 (Rust; system WebView — WKWebView on macOS, WebView2 on Windows, WebKitGTK on Linux),
Vite, TypeScript and CodeMirror 6.

Requirements:
- Node 20+ and Rust (`curl https://sh.rustup.rs -sSf | sh`, or `brew install rustup` on macOS)
- Linux (Ubuntu/Debian): `sudo apt install libwebkit2gtk-4.1-dev build-essential libssl-dev libayatana-appindicator3-dev librsvg2-dev`
- macOS: Xcode Command Line Tools (`xcode-select --install`)
- Windows: [Microsoft C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) and WebView2

```sh
npm install
npm run tauri dev      # run with hot reload
npm run tauri build    # installers for the current system
npx tsc --noEmit       # typecheck
```

<details>
<summary><b>Project structure</b></summary>

| Path | Purpose |
|---|---|
| `src/main.ts` | App shell: toolbar, dialogs, library, wiring of all features |
| `src/editor.ts`, `livepreview.ts`, `blocks.ts`, `wikilinks.ts` | CodeMirror editor, live Markdown, tables and math, `[[links]]` |
| `src/vault.ts`, `media.ts`, `history.ts` | Library scanning, attachments, local version history |
| `src/ai.ts`, `models.ts`, `modelpicker.ts`, `prompts.ts` | AI tasks and prompts, model catalog (OpenRouter, Ollama, LM Studio), model picker |
| `src/related.ts`, `cliches.ts`, `audio.ts` | Local note selection, editor underlines, voice recording → WAV |
| `src/sync.ts`, `crypto.ts` | Offline-first sync of notes and attachments, end-to-end encryption |
| `src/publish.ts`, `rss.ts` | Publishing, export and integrations; RSS/Atom reader |
| `src/i18n.ts`, `lang.ts` | Interface translations (EN/PL), document language detection |
| `src/welcome*.ts` | Welcome notes |
| `src/telemetry.ts` | Opt-in anonymous usage stats |
| `src-tauri/` | Rust shell: plugins (fs, dialog, store, http, opener, deep link), Git sync command, bundle config |

</details>

<details>
<summary><b>Releasing</b></summary>

CI (`.github/workflows/ci.yml`) typechecks, builds the frontend and checks the Rust code on every push.
To release, bump `version` in `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` and `package.json`, then push a tag:

```sh
git tag v0.1.1 && git push origin v0.1.1
```

`.github/workflows/release.yml` builds macOS (Apple Silicon and Intel), Windows and Linux packages into one draft
release; publish it on GitHub. The macOS app is signed and notarized when the
`APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY` (Developer ID Application) and
`APPLE_API_KEY`, `APPLE_API_ISSUER`, `APPLE_API_PRIVATE_KEY` (App Store Connect API key) repository secrets are
set — without them it is signed ad hoc.

</details>

## 🤝 Contributing

Bug reports and ideas are welcome in [Issues](https://github.com/iggy-research/iggy-research-desktop/issues).
For larger changes, please open an issue first so we can agree on the approach before you write code.
The interface is available in English and Polish — translations to more languages are especially welcome (`src/i18n.ts`).

## 📄 License

[AGPL-3.0](LICENSE). The name “Iggy Research” and the logo are not covered by the license — forks should use their own.
