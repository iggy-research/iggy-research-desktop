/*
 * Notatki powitalne z opisem wszystkich trybów AI i sesji pisania (po angielsku, jak cały zestaw powitalny).
 * Trafiają do katalogu powitalnego razem z „Welcome”, „Focus” i resztą.
 */

const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl";

export const AI_MODES_EN = `# AI modes

Every tool of the AI editor in one place: what each one does and when to reach for it. One rule for all of them: the AI may touch the thinking, but not the sentences. It asks, points out, reminds and organises. It does not write text that readers will take for yours. #ai

> [!tip] Where to find them
> The buttons are at the top of the AI panel (**AI** in the toolbar, ${mod}+Shift+A), the rest under **More ▾**. Every tool is also in the command palette (**${mod}+K**): type “AI:”.

## As you write

**Paragraph review.** Runs by itself: when you finish a paragraph (Enter and an empty line, or moving the cursor to another paragraph) or pause for a while. It looks at correctness, clarity and coherence. By default it only *points out* a problem and says why. Where it can, it adds typos and errors with a **Fix in the text** or **Fix all** button; fixed remarks are struck through.

**Analyze.** The same on demand, for the paragraph at the cursor (${mod}+Shift+L). Handy when you turned automatic review off in settings.

## The whole note

- **Summarize.** The note's thesis in one sentence, the key points and questions that push the thought further.
- **Links.** Which of your notes connect to this one and where to link them.
- **Clichés.** Sentences that sound like average internet text. Underlined in the editor, never rewritten.
- **Counter.** Devil's advocate: the strongest counterargument to the selection, the paragraph or the whole note.
- **Before.** “You used to think otherwise”: contradictions and changes of mind against your older notes on the same topic.

## More ▾

**Intellectual sparring**
- **Socratic dialogue.** The AI asks one question at a time and digs deeper. Save the conversation as a note.
- **Assumption test.** What the text takes for granted.
- **Your claim?** The text's thesis in one sentence. If it's not the one you meant, the problem is in the text.
- **Lay reader.** Places where someone outside the topic gets lost. Marked, not fixed.

**Second brain**
- **Non-obvious connections.** The same mechanism in your notes from completely different fields.
- **Resurface notes.** Abandoned thoughts (untouched for 60+ days) that fit what you are working on now.

**Starting and finishing**
- **Starter questions.** Instead of an outline, five questions. Your answers become the text.
- **Pre-publication check.** Facts, numbers and quotes to verify, inconsistencies, typos.
- **Conversation with readers.** Readers' replies to a published post turned into threads, questions, disagreement and topics for the next note.

**Organising raw text** (also offered after a [[Writing sessions|writing session]])
- **Centre of gravity.** The 2–3 most alive sentences and questions for the next round of writing.
- **Reverse outline.** What each part is about, what repeats, what is missing, a possible order.
- **Note candidates.** Threads that deserve a note of their own. “Create” turns one into a note with your quote and links.

## Models and costs

Three ways to run the AI, see [[AI editor]]:

- **AI in your plan**: sign in and it works without a key. **Free**: 20 requests a month; the paragraph review runs only when you click **Analyze**. **Plus** and **Pro**: a limit that frees up over 5 hours and a week, shown in the AI panel.
- **Your own OpenRouter key** (**⚙**): no limit from us; you pay OpenRouter for what you use. Every tool can have its own model: a fast, cheap one for the live review, a stronger one for summaries.
- **Ollama** or **LM Studio**: free and offline; the text never leaves your computer.

Tools that run by themselves (the live paragraph review and AI prompts in writing sessions) are off on the Free plan, so they don't use up the month in minutes. Everything you start with a click works on every plan.

← Back to [[Welcome]] · Next: [[Writing sessions]]
`;

export const SESSIONS_EN = `# Writing sessions

Write first, organise later. A session is time in which you only write: to a goal in words (e.g. 2,000) or minutes, without editing and without AI. Organising comes afterwards. #writing

> [!tip] How to start
> The **Session** button in the toolbar, or **${mod}+Shift+W**. The same button or shortcut ends the session.

## During a session

- The AI panel, the library and the paragraph review disappear. The text stays.
- The status bar shows progress, word count and time.
- **No going back** (optional): nothing can be deleted. Backspace, Delete, cut and undo do nothing, so you only write forward.
- **Prompts**: when you stop for a moment, a question appears at the bottom. Ready-made ones (local, nothing is sent, no limit) or one short question from the AI based on what you just wrote, at most one a minute. AI prompts count towards your plan's AI limit, and on the Free plan you get ready-made ones instead; the session dialog tells you which applies. ↻ gives another, ✕ hides it.

## Purpose

- **Anything.** Freewriting: write whatever comes. The prompts help you follow the last thread.
- **Brain dump on a topic.** Everything you know about it before you start organising. The prompts ask for examples, sources and doubts.
- **Understanding emotions.** Not venting but understanding: naming the emotion precisely, finding its source, the need behind it and the pattern that repeats.

## GTD (David Allen)

- **Mind sweep.** Write down everything that has your attention, one thing per line as a checkbox (Enter gives the next one). The prompts walk you through a trigger list: promises, calls, money, paperwork, home, health, family, ideas, worries. The note ends with a cheat sheet for processing: not actionable → delete, someday/maybe or reference; under 2 minutes → do it; more than one step → a project with its next action; someone else's → waiting for; a date → calendar.
- **Horizons of focus.** Six levels in one note, from “why” to “what tomorrow”: purpose and principles, a 3–5 year vision, 1–2 year goals, areas of focus, projects, next actions. The prompt follows the horizon the cursor is in. The top horizons pair well with **Obituary → goals**. Saved in *GTD* with a review date in 3 months.

## Exercises from therapy (self-help)

Writing exercises with solid research behind them. Measured in minutes, editing allowed. Each has a short guide in the session dialog and prompts of its own.

- **Expressive writing** (James Pennebaker). 15–20 minutes about your deepest thoughts and feelings around something that moves or hurts you. Best 3–4 days in a row. You may feel worse right after writing; that is normal and usually passes.
- **Thought record** (cognitive behavioural therapy, CBT). A template with eight steps: situation, emotions (0–100), the thought, what supports it, what goes against it, thinking traps, a more balanced view, emotions now. The prompt follows the step the cursor is in. The goal is not to “think positive” but to think more accurately.
- **Self-compassion letter** (Kristin Neff). A letter to yourself as someone close who knows your weaknesses and is kind anyway.
- **Unsent letter.** To someone with whom something was left unfinished, including someone who is gone. No one will read it.
- **Obituary → goals** (Warren Buffett, Stephen Covey). “Decide what you would like your obituary to say, and live the life to deserve it.” Five steps in one note in the *Goals* folder: your own obituary, values, the gap between “today” and “want” (0–10), goals for the year and a step for this week, a review date in 3 months.

> [!warning] This is not therapy
> These are self-help exercises, not therapy or a diagnosis. If you are struggling a lot or thinking about hurting yourself, call your local emergency number or a crisis line (findahelpline.com lists them by country). And talk to someone close or to a therapist.

## After the session

The summary shows words, minutes and your streak of days. From there, one click: **Centre of gravity**, **Reverse outline** and **Note candidates** (see [[AI modes]]). The AI organises; it rewrites nothing.

> [!note] Privacy
> Stats stay on this computer. Ready-made prompts send nothing. Text goes to the AI only when you choose AI prompts (the last ~1,500 characters) or click an organising tool. Session notes sync like any other note.

← Back to [[Welcome]] · Next: [[Second brain]]
`;
