<div align="center">

# 🛰️ wacli Mission Control

**WhatsApp, but make it a control room.**

<img src="docs/readme-img.jpg" alt="Illustration of a green-lit control room: WhatsApp messages, telemetry and a Send Later button on a curved monitor, with a Mission Control mug on the desk" width="100%">

A local-first, keyboard-driven, safe-by-default browser console for [wacli](https://wacli.sh).<br>
Read, search, schedule and (carefully) send WhatsApp messages from a big screen and a real keyboard.

[![npm](https://img.shields.io/npm/v/wacli-mission-control?logo=npm&color=25D366)](https://www.npmjs.com/package/wacli-mission-control)
[![CI](https://github.com/greenido/wacli-ui/actions/workflows/build.yml/badge.svg)](https://github.com/greenido/wacli-ui/actions/workflows/build.yml)
[![node](https://img.shields.io/badge/node-%E2%89%A5%2022.13-339933?logo=node.js&logoColor=white)](#quick-start)
[![safe mode](https://img.shields.io/badge/safe%20mode-on%20by%20default-E8B96A)](#-safety-rails-aka-are-you-sure-sure)
[![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[Quick start](#quick-start) · [Beginner's guide](docs/getting-started.md) · [Tour](#the-tour) · [Shortcuts](#keyboard-shortcuts) · [How it works](#how-it-works) · [Security](#security--privacy) · [Config](#configuration) · [API](#rest--websocket-api) · [FAQ](#faq)

</div>

---

Your phone has a six-inch screen and a keyboard made of glass. Your desk has a big monitor and a keyboard you're actually fast on. **Mission Control moves WhatsApp to the desk.**

[wacli](https://wacli.sh) already does the hard part: it pairs with your account as a linked device and mirrors your history into a local SQLite database with full-text search. Mission Control is the cockpit on top. It supervises wacli's sync daemon, streams live events into your browser, and wraps every outgoing action in enough guardrails to make an airline safety officer tear up a little.

```
┌────────────────────────────────────────────────────────────────────────────────────┐
│ LIVE OPERATOR MODE (MUTATIONS ENABLED)                        [ ENGAGE SAFE MODE ] │
├──────────────────────┬────────────────────────────────────┬────────────────────────┤
│ CHATS              + │ Ada Lovelace         INFO  EXPORT  │ SYSTEM STATUS    z ? , │
│ [ search chats   / ] │ ARCHIVE Mar 14, 2021 · 4,211 MSG   │ MODE        LIVE WRITE │
│ All Unread Pinned .. │                                    │ DAEMON      running    │
│ #family  #work       │  Is the engine ready?              │ WS RELAY    connected  │
│                      │                             09:41  │ HEARTBEAT   2s ago     │
│ > Ada Lovelace   (2) │                                    │ STORE LOCK  daemon     │
│   typing...          │              Almost. Coffee first. │                        │
│   Charles Babbage    │                       09:42  read  │ ACTIVITY  |  LATER (1) │
│   You: see you at 9  │                                    │ sent -> Ada      09:42 │
│   Engine Club   (12) │                                    │ 09:00 -> Charles       │
│   Ada: it compiles!  │ [+] Message Ada...   LATER  SEND   │                        │
└──────────────────────┴────────────────────────────────────┴────────────────────────┘
```

- 🏠 **Local, full stop.** It listens on `127.0.0.1` and talks to the wacli on your machine. No cloud relay, no accounts, no sign-up.
- 🦺 **Safe by default.** A fresh install is read-only. Unlock it once and it stays unlocked, but every text and file is still read back to you before it leaves.
- ⚡ **Live.** Messages, receipts and `typing...` show up the moment wacli sees them. There's no refresh button, because you don't need one.
- ⌨️ **Keyboard-first.** `J`/`K` through chats, `R` to reply, `Cmd+K` to search everything. The mouse is optional.
- ⏰ **Send Later that sends once.** A scheduled message goes out at most once, even if the app crashes mid-send.
- 🌙 **Sleep mode, and a doze for the coffee break.** Stop syncing for the night while the scheduled queue keeps its alarm clock, or let an ignored tab nod off and stop polling while messages keep arriving.

> **Unofficial, and proud of it.** Mission Control is not affiliated with WhatsApp or Meta. wacli is an unofficial client built on [whatsmeow](https://github.com/tulir/whatsmeow), and this is an unofficial UI for it. Use it the way you'd use WhatsApp Web: for your own account, at human speed.

---

## Quick start

> 🧭 **Not a developer?** Start with the **[step-by-step guide for Mac and Windows](docs/getting-started.md)**. It assumes you've never opened a Terminal and walks you from zero to WhatsApp-on-the-big-screen in about 15 minutes. The rest of this section is the express lane.

**You'll need:**

1. **Node.js 22.13 or newer** (23.4 or newer if you're on the 23 line). That's where `node:sqlite` came out from behind its experimental flag, and Mission Control keeps its own state in it. No native modules to compile, no tears.
2. **wacli, installed and paired** with your WhatsApp account:

   ```bash
   brew install openclaw/tap/wacli   # other ways to install: https://wacli.sh
   wacli auth                        # scan the QR code from WhatsApp > Linked devices
   ```

   The newest wacli (0.31 or later) works best. 0.31 deletes a message just for you without pausing sync. 0.30 lets a group admin delete anyone's message for everyone, and runs deletes through the sync daemon instead of pausing it. 0.29 tells Mission Control which photo or video is just the HD copy of the one before it, so a phone sending in HD no longer shows everything twice, and it takes the webhook secret from a private file instead of the command line. It also lets you pin a message for everyone, swap a photo's caption when you forward it, and see exactly who read what you sent to a group. 0.28 lets Mission Control notice when the sync daemon's WhatsApp connection has quietly died (the daemon still swears it's connected), show what an edited message said before, ask your phone for the messages missing from the middle of a thread, and download files over 100 MB when you click for them. 0.27 names a chat after the person in it, not after you, even when you wrote first to someone who isn't a contact. It also posts statuses through the running sync daemon, and keeps the edits contacts make in one-to-one chats. From 0.22 on, Mission Control hands sends and read receipts to that daemon, stops a read receipt at the last message you actually saw, and asks your phone for media WhatsApp has thrown away. 0.18.2 already hands sends over. Older versions still work: Mission Control pauses the daemon for each send and skips whatever the binary can't do. On anything before 0.27, a chat you started with someone who isn't a contact may show your own name as its title.

   Upgraded wacli? Restart Mission Control so the sync daemon runs the new binary too.

**Then launch:**

```bash
npx wacli-mission-control --open
```

That's it. The console opens at **http://127.0.0.1:3002**, starts the wacli sync daemon for you, and begins in **safe read-only mode**: read, search and poke around all you like. Nothing leaves until you press **UNLOCK LIVE SENDS**.

Prefer a permanent install?

```bash
npm install -g wacli-mission-control
wacli-mission-control        # or `wacli-ui`: same app, fewer keystrokes
```

| Flag | What it does |
| :--- | :--- |
| `-p`, `--port <n>` | Listen on another port (default `3002`, or `$PORT`) |
| `-o`, `--open` | Open the console in your browser once it's up |
| `--no-sync` | Don't start `wacli sync --follow` (same as `WACLI_DISABLE_SYNC=1`) |
| `-v`, `--version` | Print the version |
| `-h`, `--help` | Print the help |

There's no `--host` flag, and that's on purpose. See [Security & privacy](#security--privacy).

---

## The tour

### 💬 Three panes, one keyboard

**Left: your chats.**
- Unread counts, names, and a last-message preview (`You:` when it's yours; media is described instead of left blank).
- Live `typing...` indicators.
- Quick filters (**All · Unread · Pinned · Muted · Archived**) plus a tag row that narrows the list to your own labels, and (wacli 0.28+) a row of your phone's **WhatsApp Lists**.
- **Pin, mute, archive, mark unread.** Hover a chat for its **⋯** menu, or press <kbd>P</kbd>, <kbd>M</kbd>, <kbd>A</kbd> or <kbd>U</kbd> on the open one. Mute asks how long (8 hours, a week, or forever, the same choices your phone gives you). These sync to every linked device, so they count as live changes: safe mode blocks them, but they skip the confirmation step, because undoing one is the same click again.
- A filter box for names and JIDs, debounced so a word costs one query instead of one per letter.
- **+** starts a new chat with a saved contact or a phone number.
- **STATUS** posts a WhatsApp status: text on one of eight backgrounds with a font of your choice, or a photo or video with a caption. A preview shows roughly what your contacts will see (your phone draws the real fonts). It asks once more before posting, because a status goes to everyone your phone's status privacy allows, not just one chat. With wacli 0.27+ it goes through the running sync; older wacli pauses sync for a moment instead.

**Center: the conversation.**
- The full thread, with group sender names, system notices, edits and deletions.
- Delivery ticks: sent, delivered, read, played. In a group, hovering says how many got it and how many read it; with wacli 0.29+ a click on your own ticks opens **Message info**, which names them.
- Inline media: images, stickers, video, voice notes with 1× / 1.5× / 2× playback, and documents to download.
- **Events in your own time.** (wacli 0.31+) A shared event shows as a card with its time in your time zone, the place, and the join link. No more doing UTC in your head. Events from before the upgrade stay blank.
- **Locations tell you where.** (wacli 0.30.2+) A shared pin or live location shows its name, address and coordinates, and **MAP** opens it in Google Maps. Nothing is sent to a map service until you click.
- **One photo, not two.** Send a photo in HD from your phone and WhatsApp actually sends it twice, a standard copy and an HD one, and quietly folds them into one bubble. Mission Control folds them too. With wacli 0.29+ it knows for sure which copy is the HD twin, captions or not, photos and videos alike; for older history it can only pair captioned photos, because a captionless pair looks exactly like an album.
- **Expired media isn't a dead end.** When WhatsApp's servers no longer have a file, the tile says so and offers **ASK PHONE**, which asks your phone to send it again (wacli 0.22+, live mode only). A phone that doesn't answer is probably just offline, not proof the file is gone.
- **Links are clickable.** `http://`, `https://` and bare `www.` links open in a new tab, and the site isn't told where you came from. Anything else that looks like a link (`javascript:`, `file:` and friends) stays plain text, and hovering shows the real address, so a lookalike domain shows up under its true name.
- **Calls show up where they happened.** Incoming, outgoing, declined and unanswered calls sit between the messages around them, and a missed one is red so you can't pretend you didn't see it. wacli only sees what reaches a linked device, so a call it saw ring but never saw end says "outcome unknown" rather than guessing. Group calls get the same honesty: the phone joins them without telling anyone.
- **Who reacted, not just how.** The reaction badge counts by emoji (👍 3 ❤️), and a click lists everyone behind each one.
- Hover a message to reply, react, copy or bookmark. The emoji drawer has a quick row, four categories, a search box, and the good sense to open where a sidebar won't cover it.
- **Typo? Wrong chat? Fix it.** The same hover bar can **forward** a message (pick a chat and it's read back to you before it goes), **edit** your own text for 20 minutes after sending (WhatsApp's limit, not ours), and **delete** it, for everyone (your own, within about two and a half days) or just for you. The buttons only show up where WhatsApp would actually allow them.
- **Pin it to the top** (wacli 0.29+): the pin icon pins a message for everyone in a direct or group chat, for 24 hours, 7 days or 30 days, or takes a pin down. wacli sends pins but doesn't record the ones it receives, so Mission Control can't tell which message is pinned right now and always offers Unpin too. Forwarding a photo, video, GIF or document also lets you rewrite or drop its caption on the way out.
- **Reply privately.** (wacli 0.31+) Answer a group message in a direct chat with whoever wrote it, quoting it there. The group never knows. Text only, and only for messages that arrived since you upgraded to 0.31, in groups where WhatsApp shares the author's ID.
- **Group admin? Clean up.** (wacli 0.30+) In a group where you're an admin, **delete** works on anyone's message, for everyone, inside the same two-and-a-half-day window WhatsApp gives you for your own. The group's **Chat info** now lists its members, with who's an admin, who's the owner and any member labels; **REFRESH** asks WhatsApp for the current list (0.18+ for the list itself).
- **Who actually read it?** (wacli 0.29+) Click the ticks on your own message for **Message info**: everyone who read it and everyone it only reached, by name, with times. In a group that finally answers "blue ticks, but from whom?".
- A composer that keeps a separate draft, attachment and reply target for every chat, with [quick replies](#-quick-replies) one `/` away.

**Right: mission status.**
- Mode, wacli version, daemon state and PID, WebSocket relay, heartbeat, store lock and linked identity, plus a **Restart Daemon** button for bad days.
- **ACTIVITY**: every outgoing send with a status badge, plus edits, unsends, forwards and pins. The server records it, so it survives a refresh, reads the same in every tab, and includes scheduled messages that fired while no console was open. Scroll for more; entries expire after 90 days.
- **LATER**: the scheduled queue. Everything pending is always shown, because a queue that hides what's about to go out isn't one you can trust.

Drag either splitter to resize a rail, and double-click it to snap back. The widths are remembered.

### 🦺 Safety rails (a.k.a. "are you *sure* sure?")

- **Read-only on first run.** A fresh install can't send, reply, react, pin, mute, archive, set an alias, backfill history or fire a scheduled message. It won't even send read receipts. You unlock live sends when you're ready.
- **Your choice sticks.** Safe mode is a first-run default, not a nag. Unlock it once and it stays unlocked across restarts. Nothing but you ever changes it.
- **Read-back before anything leaves.** Texts, files, replies, Send Later, edits, deletes, forwards and pins all stop at a confirmation step that shows the recipient JID, the exact payload, and the message you're replying to (or changing). Status posts get their own last "are you sure", naming who will see it. Reactions skip it (it's one emoji, and you just picked it), but safe mode still blocks them.
- **`Cmd+Shift+L` asks first.** Unlocking is the one guardrail a stray key chord could drop, so the shortcut opens a confirmation instead of flipping the switch.
- **Belt and suspenders.** In safe mode, every wacli command runs with `WACLI_READONLY=1`, so even a request that somehow slipped past the API's lock would run into wacli's.
- **Drafts stay in their lane.** Switching chats can never carry a draft, an attachment, or a reply aimed at one thread into another.
- **Scheduled messages respect the lock.** A message that comes due in safe mode doesn't sneak out, and it doesn't sit there quietly either. It fails loudly, in red, with the reason. Unlock live sends and resend it.

### ⏰ Send Later

- **`Cmd+Enter`** (or the **LATER** button) schedules the current draft, text or file. The queue lives in Mission Control's database, so it survives restarts.
- A chat with pending messages shows them in a banner with a one-click **CANCEL**. A failed message can be **RESENT** (now or at a new time) or **DISCARDED**.
- **Sent at most once.** A due message is marked `sending` on disk before wacli is asked. If Mission Control dies mid-send, the next start marks that message failed instead of sending it again, because it may already have gone out. The resend dialog leaves the call to you. One birthday wish is sweet; two is a bug.
- **Attachments wait somewhere safe.** A queued file is kept in `~/.wacli-mission-control/scheduled-files/` (mode `0700`), not in a temp directory your OS likes to tidy. It's deleted once it's sent, cancelled or discarded. If it vanishes anyway, the message fails and says why. The caption never goes out alone.
- Each message is saved on its own, so one the database rejects can't stop the rest of the queue from being saved.

### ⚡ Quick replies

*For the replies you've typed so many times your fingers do it on their own.*

- Type **`/`** at the start of a message and your saved replies pop up above the composer. Keep typing to narrow them (`/late`), use the arrows to pick one, then <kbd>Enter</kbd> or <kbd>Tab</kbd> to drop it in.
- **Inserting isn't sending.** A quick reply only fills the composer. You can still edit it, and it still goes through the confirmation step like anything else.
- Really meant to start with a slash? <kbd>Esc</kbd> closes the list and <kbd>Enter</kbd> sends what you typed. If nothing matches, <kbd>Enter</kbd> just sends.
- The **speech-bubble button** next to the paperclip opens the same list and inserts at the caret, so a reply can go in the middle of a sentence.
- **MANAGE** lets you write, edit and delete them. **NEW TEMPLATE** starts from whatever's in the composer, so the reply you just typed for the third time doesn't need a fourth.
- The ones you used most recently come first. They're stored on this machine in Mission Control's database (WhatsApp never sees them until you send one), and they work in safe mode and while asleep.

### ⏳ Waiting on a reply

*For "seen, 2 days ago" and the silence after it.*

- The **WAITING** tab in the status strip lists messages you sent that reached the other phone (delivered, read or played) and have had no reply since, the longest wait at the top: *Ada Lovelace read this · sent 2 days ago*.
- **It reads the archive you already have.** It's worked out from the same scan of recent messages the chat list uses for its previews, so it costs no extra wacli call. A reply clears the row as soon as it syncs, even if it beat the read receipt there. A 👍 reaction doesn't count as a reply.
- **Direct chats only, for now.** In a group the next message is usually about something else, so "no reply since" would mean almost nothing there.
- Click a row to jump to the message. **Nudge** opens the chat with a follow-up quoting it ready in the composer. Name a quick reply *Follow-up* and Nudge uses your words instead of its own. Nothing goes out until you confirm, and safe mode still has the last word.
- **Remind me** hides a row until later (in 3 hours, tomorrow at 9, in 3 days, next week), then it comes back marked REMINDER. **Done** lets it go for good. Both live on this machine and work in safe mode and while asleep. The list itself waits for you to wake up.
- It looks as far back as that scan does, the newest 3,000 messages. Silence older than that is a different problem.

### 🌙 Sleep mode

*Put the console to bed. The alarm clock keeps working.*

- The **moon button** in the status strip stops the `wacli sync` daemon and all polling. The screen stays as it was, under a banner that says when sleep began, how many messages are scheduled, and when the next one is due.
- **Scheduled messages still go out on time.** Each send connects to WhatsApp on its own and leaves the daemon asleep afterwards.
- **Only you can wake it.** No timer, reconnect, server restart or scheduled send will. Press **WAKE**, or do something that needs fresh data or sends:
  - open another chat;
  - change the rail filter, or type in its box;
  - search, or open New chat or Chat info;
  - load older messages, export, or request older history from your phone;
  - send, reply, react or post a status;
  - edit, delete, forward or pin a message;
  - pin, mute, archive or mark a chat unread;
  - reload the page, or open another tab.

  Every wake is logged with its reason. Scrolling, bookmarks, tags, quick replies, Help, Settings, safe mode, queueing a Send Later, and the LATER queue's own buttons all leave it asleep.
- **Every tab, across restarts.** Sleep is stored in the database, so every open tab dozes together and a restarted server comes back asleep without starting the daemon.
- **Frozen, not fetched.** While asleep, the API answers wacli reads with `409 ASLEEP` instead of running wacli, so a forgotten tab or a script can't quietly undo sleep. An attachment that wasn't downloaded before sleep stays a placeholder.
- **Auto-doze, for the coffee break.** Switch it on in Settings and a tab you haven't clicked, typed in, scrolled or pointed at for 5 minutes (or however many you pick) stops polling under a slim DOZING strip. It's the light version of sleep: the daemon keeps running, so new messages still show up and notifications still ping. A dozing tab counts as nobody looking, so even the open chat gets a ping and stays unread until your next click or key wakes it. Each tab dozes on its own, and the setting lives in this browser. Off by default.
- **It doesn't keep your computer awake.** If the machine sleeps, Node sleeps too, and messages that come due go out when it wakes. For sends that must be on time, keep the machine awake (on macOS, `caffeinate -i`). Nap for hours or days, not weeks: WhatsApp eventually unlinks a device that stays offline.

### 🔍 Search, history and export

- **`Cmd+K`** searches every chat at once with SQLite FTS5 and shows the snippet, sender, chat and time. Click a result to jump to that message.
- The thread header shows **how far back this machine's archive goes** (`ARCHIVE Mar 14, 2021 · 4,211 MSG`), so a thread that stops has an explanation, not just an ending.
- **LOAD OLDER MESSAGES** pages back through the local archive, 200 messages at a time.
- **REQUEST OLDER FROM PHONE** runs `wacli history backfill` to ask your phone for more once the local archive runs out. It writes to the store, so safe mode refuses it.
- **A hole in the middle of a thread?** Hover the message just below it and hit the clock icon. Mission Control asks your phone for up to 100 messages that came right before it (`backfill --before`, wacli 0.28+). Same rules: it writes to the store, so safe mode says no.
- **"edited" is a link** (wacli 0.28+). Click it to see what the message said before, up to 20 versions back. wacli only keeps versions for edits it received from 0.28 on, so older edits stay a mystery.
- **@mentions read as people.** In groups WhatsApp writes a mention as `@` plus a 15-digit LID, which is about as friendly as a barcode. Mission Control asks `wacli contacts resolve` (0.20+) who that is and shows **@Ada Lovelace** instead. A message that mentions *you* gets a green outline, so you can't miss it. Editing a message keeps its mentions (`messages edit --mention`, 0.28+); without that, an edit quietly turns them back into digits on everyone's phone.
- **Share a contact card** (wacli 0.28+): the person icon next to the paperclip. Pick someone from your one-to-one chats or type a name and number, check the card, and send. It's a real WhatsApp contact card, not a pasted phone number.
- **EXPORT** saves a conversation as a readable text transcript or as the full JSON wacli produced. It downloads straight to your browser, and the file's header says so if the size cap truncated it.

### 🔖 Tags, bookmarks and aliases (honest about where they live)

- **Bookmarks are local.** wacli can read a WhatsApp star but can't set one, so a bookmark lives on this machine and the UI labels it that way instead of pretending it reached your phone. Stars from WhatsApp still show up.
- **Tags are local too.** wacli can write a tag but has no way to read one back, so writing there would be a dead drop. Tags live in Mission Control's database, filter the chat rail, and keep working in safe mode.
- **Manage Tags** renames or retires a label across every chat at once. It shows how many chats each tag reaches, asks before a rename merges two tags, and confirms a delete with its blast radius.
- **WhatsApp Lists ride along, hands off.** Your phone's own Lists ("Close", "Travel"...) show as round chips under the tags, with WhatsApp's color dot, and filter the rail the same way. They're read only: wacli can see Lists but can't change them, so edit them on your phone. A List and a tag can share a name and still stay two separate chips. Built-in Lists (Unread, Favorites, Groups...) are left out: WhatsApp works out who's in them on the fly, and the rail already has those filters. One catch: wacli only learns a List when it sees it change while sync is running, so a List that's missing shows up after you touch it on the phone.
- **Aliases are the opposite.** wacli stores and returns them, so they're written to wacli's store, and safe mode refuses them.

### 🔤 Right-to-left, per message

- Hebrew and Arabic messages are laid out right-to-left **per message**, not per chat, so a thread that mixes scripts renders each line the way it was written.
- That applies everywhere a message body appears: thread bubbles, rail previews, search results, the reply pill, the send confirmation, the LATER queue and the activity log. The console's own labels, timestamps and buttons stay left-to-right.
- The composer flips as you type, so a Hebrew draft looks the way it will read once it's sent.

### 🔔 Staying in the loop

- The **browser tab title** carries the unread count, so a background tab still tells you whether anything needs you.
- **Desktop notifications** are opt-in (in Settings) and raised by your own browser from the WebSocket. No push service, no third party. Your own messages, reactions, muted chats and the chat already on screen stay quiet. Clicking a notification opens that chat.
- **Read receipts go out only when you look.** A chat is marked read when you click it, or when a message arrives while the console is the visible, focused window and you're actually around: a tab that has [dozed off](#-sleep-mode) counts as nobody looking, so it pings instead and waits for your next click or key. A background tab keeps the unread badge until you come back, and opening the console reselects your last chat without marking it read. With wacli 0.22+, the receipt also stops at the newest message that was actually on your screen, so something that lands in the few seconds before it goes out stays unread until you've seen it.

### 🎨 Themes (for operators who've seen daylight)

- Six looks: **System** (follows your OS between Dark and Light), **Dark** (the original), **Light**, **Green chat**, **Solarized** (warm and low-glare) and **Midnight** (true black, kind to OLED and to 2 a.m.).
- Switch from the 🎨 button in the status strip, or set it all in **Settings → Appearance**.
- **Pick your accent:** eight swatches or any colour you like. It recolours highlights, links, focus rings and the selected chat. Green-for-live, amber-for-safe and red-for-trouble keep their meaning, so a pink theme can't hide a live send.
- Pick something unreadable, like pale yellow on Light, and the accent is quietly shaded until text in it passes WCAG AA. You get your colour, just a version you can read.
- Saved per browser, applied before the first paint (no flash of dark on a light morning), and kept in step across open tabs.

### 🩺 When things go sideways

- A **status banner** tells "wacli isn't installed" apart from "wacli isn't paired", "another wacli process (pid 1234) holds the store lock", "the daemon is still starting" and "the backend is unreachable", and offers a next step for each.
- **Settings & Diagnostics** (`,`) shows the wacli binary and version, daemon state, PID and heartbeat, pairing and linked JID, FTS5 availability and store counts, plus **Restart Daemon** and the notifications switch.
- **Help** (`?`) explains each pane, safe mode, and where history stops, and lists every shortcut. The shortcut table is rendered from the same catalogue the key handler uses ([`shortcuts.ts`](apps/web/src/lib/shortcuts.ts)), so the docs can't drift away from the bindings. Its **Project pulse** tab charts how the project itself is doing: npm downloads per day with a 7-day average, which versions people run, GitHub stars, repo traffic and where visitors come from. Hover a chart for the day's numbers, use the arrow keys to walk through it, or flip any chart to a table.
- The daemon is **supervised**: backoff restarts, heartbeat checks, and exactly one daemon at a time, even when a crash and a Restart click race each other. Upgrade wacli while the console is open and the daemon restarts itself on the new version, usually within half a minute.

---

## Keyboard shortcuts

Press <kbd>?</kbd> in the app to see this table in context. You can drive the whole console without touching the mouse, and your wrist will thank you.

### Works anywhere

These use a modifier, so they work even mid-sentence in the composer. <kbd>Cmd</kbd> on macOS, <kbd>Ctrl</kbd> elsewhere.

| Shortcut | Action |
| :--- | :--- |
| <kbd>Cmd</kbd> + <kbd>K</kbd> | Open or close global message search |
| <kbd>Cmd</kbd> + <kbd>↓</kbd> / <kbd>Cmd</kbd> + <kbd>↑</kbd> | Next / previous chat in the rail |
| <kbd>Cmd</kbd> + <kbd>U</kbd> | Attach a file to this message |
| <kbd>Enter</kbd> | Send (opens the confirmation step) |
| <kbd>Shift</kbd> + <kbd>Enter</kbd> | New line in the composer |
| <kbd>/</kbd> | At the start of a message: pick a quick reply |
| <kbd>Cmd</kbd> + <kbd>Enter</kbd> | Send later: schedule this message |
| <kbd>Cmd</kbd> + <kbd>Shift</kbd> + <kbd>L</kbd> | Switch between SAFE (read-only) and LIVE sending (asks first) |
| <kbd>Esc</kbd> | Close a dialog, clear the reply pill, or step out of the composer |

### When you're not typing

Clicking a chat puts the caret in the composer. Press <kbd>Esc</kbd> to step out and these single keys come alive; <kbd>C</kbd> drops you back in.

| Shortcut | Action |
| :--- | :--- |
| <kbd>?</kbd> | Open the help |
| <kbd>J</kbd> / <kbd>↓</kbd> | Next chat |
| <kbd>K</kbd> / <kbd>↑</kbd> | Previous chat |
| <kbd>1</kbd> … <kbd>5</kbd> | Rail filter: All · Unread · Pinned · Muted · Archived |
| <kbd>/</kbd> | Jump to the chat filter box |
| <kbd>C</kbd> | Back into the composer |
| <kbd>N</kbd> | Start a new chat |
| <kbd>,</kbd> | Settings & diagnostics |
| <kbd>R</kbd> | Reply to the newest incoming message |
| <kbd>I</kbd> | Chat info: contact, alias and tags |
| <kbd>E</kbd> | Export this conversation |
| <kbd>O</kbd> | Load older messages |
| <kbd>G</kbd> | Jump to the newest message |
| <kbd>P</kbd> | Pin or unpin this chat |
| <kbd>M</kbd> | Mute (pick how long) or unmute this chat |
| <kbd>A</kbd> | Archive or unarchive this chat |
| <kbd>U</kbd> | Mark this chat unread, or read again |

---

## How it works

```mermaid
flowchart TB
    UI["Browser UI<br/>React 19 · Vite 7"]
    API["Mission Control API<br/>Express 5 on 127.0.0.1:3002<br/>+ its own SQLite database"]
    CLI["wacli … --json<br/>one-shot commands"]
    D["wacli sync --follow<br/>supervised daemon"]
    WA(("WhatsApp"))

    UI <-->|"REST + WebSocket"| API
    API -->|"runs"| CLI
    API -->|"spawns, restarts, watches"| D
    D -->|"HMAC-signed webhooks<br/>+ NDJSON lifecycle events"| API
    CLI -.->|"sends and read receipts<br/>handed over .send.sock"| D
    D <-->|"linked device"| WA
```

1. **The daemon.** Mission Control spawns `wacli sync --follow --events` and supervises it. The daemon posts `message`, `receipt` and `chat_presence` events to an internal webhook, signed with HMAC-SHA256 using a secret generated fresh on every start.
2. **The bridge.** The API verifies each webhook and pushes it to the browser over `/ws`. Arriving messages are folded straight into the cached chat rail and thread, so the common case costs no request at all.
3. **The change feed.** For anything the socket misses, the console asks wacli's change feed (`messages changes`, wacli 0.22+) every 10 seconds which chats' messages changed, and refetches exactly those threads, every page you've scrolled back through included. It's one small read when nothing changed, instead of re-reading the rail and the open thread on a timer. Receipts and pins/mutes/unread counts aren't in the feed, so a slow two-minute poll still covers those. On an older wacli, the old 30-second polling carries on as before, and the status panel shows which one you're on (CHANGE FEED: LIVE or POLLING).
4. **Reads.** Chats, messages, search, contacts, groups and archive coverage run as one-shot `wacli … --json` commands with `WACLI_READONLY=1`.
5. **Sends.** Sends, reactions and read receipts run as `wacli send …`, which hands the job to the running daemon over the store's `.send.sock`, so the daemon stays connected throughout. If the daemon isn't connected yet (or your wacli is too old to hand off), Mission Control pauses the daemon for the send and brings it back afterwards. A contact alias or a history backfill always pauses it. A Restart, Sleep or shutdown waits for any send the daemon is carrying to finish first.
6. **Its own memory.** Safe mode, the scheduled queue, the activity log, bookmarks, tags, what you've done with the WAITING list and sleep state live in `~/.wacli-mission-control/mission-control.db`, built on Node's own `node:sqlite` and created with mode `0600`.

**Stack**
- `apps/api`: Node.js 22.13+, Express 5, `ws`, `multer`, `node:sqlite`, TypeScript.
- `apps/web`: React 19, TypeScript, Vite 7, Tailwind CSS 3, TanStack Query 5, Zustand 5, Lucide icons.
- Tests: Vitest, Testing Library and Supertest.

---

## Security & privacy

Mission Control holds a live WhatsApp session and has no login screen. So its whole security model fits in one sentence: **the request came from this machine, from a page Mission Control served itself.** Everything below exists to keep that sentence true.

- **Loopback only, no exceptions.** The server listens on `127.0.0.1`, and the bind address isn't configurable. That's why there's no `--host` flag. A request whose `Host` header names some other machine gets `403 FORBIDDEN_HOST`, which is what stops DNS-rebinding tricks.
- **Only its own pages.** The REST API and the live WebSocket answer only pages Mission Control served on its own port. Any other local app (a dev server, a notebook, another site on this machine) gets `403 FORBIDDEN_ORIGIN`, even though it's on `localhost` too. Under `npm run dev`, the Vite dev server (`5174`) and preview (`4174`) are trusted as well. Clients that send no `Origin` header, such as curl, aren't web pages and are let through.
- **Your own local name.** Want `http://wacli-ui:3002`? Add `127.0.0.1 wacli-ui` to `/etc/hosts`. Mission Control reads the hosts file at startup and trusts any name it maps to `127.0.0.1`. A name that isn't in the file is never trusted, because DNS could answer for it. One catch: browsers refuse desktop notifications on a plain-http custom name, so if you want pings, pick a name ending in `.localhost` (say, `wacli-ui.localhost`).
- **A strict Content-Security-Policy.** Every message you see was written by someone else, so the page only runs script, styles and fonts that Mission Control itself served, and it can only connect back to its own server. If something in a message ever slipped past React's escaping, the browser would refuse to run it anyway. Responses also carry `nosniff`, `Referrer-Policy: no-referrer` and `Cross-Origin-Resource-Policy: same-site`, so another site's `<img>` or `<video>` aimed at the console gets nothing back.
- **Media stays in `media/`.** The media route serves only files under the store's `media/` directory, so `session.db` (your linked device's keys) and `wacli.db` (the archive) one level up are off limits. A file's type comes from an allowlist of extensions, never from a download's name. SVG is never rendered inline, and anything not on the list is served as opaque bytes.
- **Signed webhooks.** The daemon's events are signed with HMAC-SHA256 using a secret generated fresh on every start and checked in constant time. With wacli 0.29+ the daemon reads it from a `0600` file in a `0700` temp directory (`--webhook-secret-file`), deleted when Mission Control exits, so it never shows up in `ps` for other users on the machine. Older wacli gets it on the command line, and it only ever appears in logs as `<redacted>`.
- **One console per database.** A second Mission Control pointed at the same database refuses to start and says why: two would each send every scheduled message. While it runs, the server keeps the database file to itself, so tools such as the `sqlite3` shell can open it only after it stops. To run two consoles, give each its own `WACLI_DB_FILE`.
- **No store, no start.** If its database can't be opened, the API refuses to boot rather than guess. Safe mode lives in that file, and a server that couldn't read it would be answering "may I send?" from a compiled-in default instead of from you.
- **No middleman.** Mission Control has no server of its own to relay through. Every operation runs against your local wacli, which talks to WhatsApp; exports download straight to your browser; notifications are raised by your own browser. Even the fonts (IBM Plex) ship with the app, so loading the console doesn't send a single request off your machine. Two things do reach out, both to GitHub, both carrying nothing about you or your chats, and both with an off switch: the wacli update check (`WACLI_UPDATE_CHECK=0`), and Help > Project pulse, which downloads one public stats file only when you open that tab (`WACLI_PROJECT_STATS=0`). The server makes those requests, never the page, so the page's CSP stays locked to Mission Control itself.
- **Logs mind their manners.** What you send appears as `--message <redacted>` or `--caption <redacted>` wherever a command is logged or quoted in an error, including a failed scheduled message's stored reason and the activity log. Incoming message bodies stay out of the logs unless you set `WACLI_LOG_WEBHOOK_PAYLOADS=1`. Nothing is written to disk without `LOG=1`, and run logs older than 3 days are deleted at startup.
- **The activity log expires too.** It records who you messaged and what you said, so it lives in a database file created `0600`, and entries older than 90 days are deleted at startup.
- **Queued files stay private.** Attachments waiting for Send Later sit in `~/.wacli-mission-control/scheduled-files/` (mode `0700`) and are deleted once they're done.

---

## Configuration

Mission Control reads a `.env` file from the directory you start it in (`apps/api/.env` under `npm run dev`). Variables already set in your environment win over the file.

| Variable | Default | What it does |
| :--- | :--- | :--- |
| `PORT` | `3002` | Port for the API and the UI it serves |
| `WACLI_BIN` | `wacli` | Path or command name of the wacli binary |
| `WACLI_STORE_DIR` | `~/.wacli` (`~/.local/state/wacli` on Linux) | wacli's store directory |
| `WACLI_ACCOUNT` | wacli's default | Which account in the store to act as (passed as `--account`) |
| `WACLI_DISABLE_SYNC` | `0` | `1` runs the API without spawning `wacli sync --follow` (same as `--no-sync`) |
| `WACLI_POST_SEND_WAIT` | `500ms` | Passed to wacli's `--post-send-wait` on every send |
| `WACLI_SEND_SPACING` | — | Passed to `wacli sync --send-spacing` (wacli 0.15.1+) when set. A range such as `2s-5s` paces sends. On wacli older than 0.20, set `1ms` so the daemon drops a queued send the console has stopped waiting for instead of running it late; newer ones do that by themselves |
| `WACLI_UPDATE_CHECK` | `1` | Twice a day, asks GitHub for the latest wacli release and, if yours is older, says so in the log and in a dismissible notice with the upgrade command. It never upgrades anything. `0` skips the request |
| `WACLI_PROJECT_STATS` | `1` | Opening Help > Project pulse downloads the project's public stats file from GitHub (cached for an hour). Nothing is fetched until the tab is opened. `0` turns the tab off and never makes the request |
| `WACLI_PROJECT_STATS_URL` | this repo's `stats` branch | Where Project pulse reads `stats.json`, for a fork that publishes its own. Must be `https`, or `http` to `127.0.0.1`/`localhost` |
| `WACLI_DB_FILE` | `~/.wacli-mission-control/mission-control.db` | Where safe mode, the scheduled queue, the activity log, bookmarks, tags and sleep state live |
| `WACLI_LOG_WEBHOOK_PAYLOADS` | `0` | `1` logs full inbound webhook payloads. Off by default, so message bodies and contact details stay out of log files |
| `LOG` | `0` | `1` also writes `~/.wacli-mission-control/logs/run-<timestamp>.log`, from `INFO` up. The terminal shows `WARN` and up either way |
| `LOG_LEVEL` | `WARN` on the terminal, `INFO` in the file | `DEBUG`, `INFO`, `WARN` or `ERROR`; setting it applies to both. `DEBUG` adds per-command timings, subprocess failures and wacli's own stderr |
| `NO_COLOR` | unset | Any value turns off ANSI colour in terminal logs |
| `STATIC_WEB_DIR` | the bundled `apps/web/dist` | Serve the UI from a different build directory |
| `VITE_API_URL` | the page's own origin | Build time: the API base URL the web app calls |
| `VITE_WS_URL` | `ws://<page host>/ws` | Build time: the WebSocket URL the web app connects to |
| `WACLI_SETTINGS_FILE`, `WACLI_SCHEDULED_FILE`, `WACLI_BOOKMARKS_FILE`, `WACLI_TAGS_FILE` | `~/.wacli-mission-control/*.json` | **Migration only.** Read once to import a pre-SQLite install, then ignored |

The bind address is deliberately missing from this table. See [Security & privacy](#security--privacy).

---

## REST & WebSocket API

The UI is just a client of a small local API, so you can script against it too. A browser may call it only from a page Mission Control served; curl and friends (no `Origin` header) are welcome.

<details>
<summary><b>Endpoints</b></summary>

<br>

| Method | Endpoint | What it does |
| :--- | :--- | :--- |
| `GET` | `/api/health` | wacli install and pairing status, daemon state, PID, heartbeat and store lock. `?fresh=1` skips the 10-second `wacli doctor` cache. On wacli 0.28+ it also probes the daemon's WhatsApp connection (`syncTransport`, cached 30 s) and reports `sync_unresponsive` after two failed probes in a row; `wacliCapabilities` says which version-gated features the installed wacli has |
| `POST` | `/api/daemon/restart` | Restart the sync daemon |
| `GET` | `/api/mode` | Whether safe read-only mode is on (`{ readOnly }`) |
| `POST` | `/api/mode` | Turn safe mode on or off (`{ readOnly: boolean }`) |
| `GET` | `/api/settings` | Current mode and session metadata |
| `GET` | `/api/sleep` | Whether Mission Control is asleep, and since when (`{ sleeping, since }`) |
| `POST` | `/api/sleep` | Sleep or wake (`{ sleeping: boolean, reason? }`); the reason is only logged |
| `GET` | `/api/chats` | Chats with unread counts and previews (`?query=&limit=&unread=&pinned=&muted=&archived=`) |
| `POST` | `/api/chats/mark-read` | Send a read receipt for a chat (`{ chat, through? }`), stopping at message `through` on wacli 0.22+; refused in safe mode |
| `POST` | `/api/chats/state` | Pin, mute, archive or mark a chat unread, or undo one (`{ chat, action, duration? }`). `action` is `pin`, `unpin`, `mute`, `unmute`, `archive`, `unarchive` or `mark-unread`; `duration` is mute-only, `8h`-style or `0` for always. Refused in safe mode |
| `GET` | `/api/calls` | A chat's calls, one record per call with its outcome (`?chat=<jid>`, plus `after`, `before`) |
| `GET` | `/api/messages` | A chat's messages (`?chat=<jid>&limit=100`, plus `before`, `after`, `asc`); raise `limit` to page further back. An @mention wacli can name comes back in `mentions` |
| `POST` | `/api/messages/bookmark` | Add or remove a local bookmark (`{ chat, id, bookmarked }`) |
| `GET` | `/api/waiting` | Your messages in direct chats that were delivered or read and have had no reply since, longest wait first (`?limit=`, up to 200). Returns `{ items, total, snoozed }` |
| `POST` | `/api/waiting/dismiss` | Stop listing one for good (`{ chat, id }`). Local only, allowed in safe mode |
| `POST` | `/api/waiting/snooze` | Hide one until a time within the next year (`{ chat, id, until }`, ISO 8601). Local only, allowed in safe mode |
| `GET` | `/api/messages/edits` | An edited message's earlier versions, newest first (`?chat=<jid>&id=<msgId>`); wacli 0.28+, `501` before |
| `GET` | `/api/messages/export` | Export a conversation (`?chat=<jid>&limit=1000`); answers `truncated` when the cap was hit |
| `GET` | `/api/search` | Full-text search (`?q=<query>&limit=50`, plus `chat`, `before`, `after`, `type`) |
| `GET` | `/api/changes` | Which chats' messages changed since a checkpoint (`?since=`, wacli 0.22+). Returns `{ supported, checkpoint, chats, reset }`; without `since`, or once a checkpoint expires, it starts over with `reset: true` |
| `GET` | `/api/history/coverage` | How far back the local archive reaches (`?chat=<jid>`, or every chat when omitted) |
| `POST` | `/api/history/backfill` | Ask your phone for older messages (`{ chat, count?, before? }`). With `before` (a stored message id, wacli 0.28+) it fills the gap before that message instead; refused in safe mode |
| `GET` | `/api/contacts/show` | One contact's metadata and tags (`?jid=<jid>`) |
| `POST` | `/api/contacts/alias` | Set or clear wacli's alias (`{ jid, alias }`); refused in safe mode |
| `GET` | `/api/groups` | Local group metadata (`?query=`) |
| `GET` | `/api/groups/members` | A group's saved member list (`?jid=…@g.us`): each member's name, role (`superadmin`, `admin`, `member`) and label, plus your own `selfRole`; wacli 0.18+, `501` before |
| `POST` | `/api/groups/members/refresh` | Fetch a group's members live from WhatsApp (`{ jid }`), save them, and answer like the `GET`; refused in safe mode |
| `GET` | `/api/tags` | Every local tag in use, and which chats carry it |
| `GET` | `/api/lists` | Your custom WhatsApp Lists and the chats in each (wacli 0.28+, read only, cached 60 s; `supported: false` before) |
| `POST` | `/api/tags` | Add or remove a local tag (`{ jid, tag, add }`); allowed in safe mode |
| `POST` | `/api/tags/rename` | Rename a tag on every chat (`{ from, to }`); merges when `to` already exists |
| `POST` | `/api/tags/delete` | Remove a tag from every chat (`{ tag }`) |
| `GET` | `/api/templates` | Quick replies, most recently used first |
| `POST` | `/api/templates` | Save a quick reply (`{ name, body }`); allowed in safe mode |
| `POST` | `/api/templates/:id` | Edit a quick reply (`{ name, body }`) |
| `DELETE` | `/api/templates/:id` | Delete a quick reply |
| `POST` | `/api/templates/:id/use` | Record that a quick reply was used, which moves it to the top |
| `GET` | `/api/project-stats` | The project's public npm and GitHub numbers for Help > Project pulse, fetched from GitHub on request and cached for an hour (`enabled: false` when `WACLI_PROJECT_STATS=0`) |
| `POST` | `/api/send/text` | Send a text or a reply (`{ to, message, replyTo?, confirm: true }`). Add `replyToChat` (a group JID) to quote a group message in a direct chat with its author (wacli 0.31+, `501` before; `409` when wacli can't confirm the author) |
| `POST` | `/api/send/file` | Send a file (`multipart/form-data`: `file`, `to`, `caption?`, `replyTo?`, `confirm`) |
| `POST` | `/api/send/status` | Post a status (`multipart/form-data` or JSON: `message?`, `backgroundColor?` (`#RRGGBB`), `font?`, `file?` (photo or video), `confirm`) |
| `POST` | `/api/send/react` | React with an emoji (`{ to, id, reaction, sender?, confirm: true }`) |
| `POST` | `/api/send/contact` | Send a contact card (`{ to, name, phones: [...], org?, confirm: true }`); wacli 0.28+, `501` before |
| `POST` | `/api/messages/edit` | Edit one of your texts within 20 minutes (`{ chat, id, message, mentions?, confirm: true }`). `mentions` lists the JIDs the new text still @mentions (wacli 0.28+). WhatsApp's own refusals come back as `409` |
| `POST` | `/api/messages/delete` | Delete a message (`{ chat, id, forEveryone, confirm: true }`): `true` unsends your own, `false` removes it from your devices only. Add `asAdmin: true` to delete another member's group message for everyone as an admin (wacli 0.30+, `501` before) |
| `POST` | `/api/messages/forward` | Forward a stored message, text or media (`{ chat, id, to, caption?, confirm: true }`). `caption` replaces a photo, video, GIF or document caption and `""` removes it (wacli 0.29+, `501` before); leave it out to keep the original |
| `POST` | `/api/messages/pin` | Pin a message in its chat for everyone (`{ chat, id, duration?: "24h" \| "7d" \| "30d", confirm: true }`, 7 days by default) or unpin it (`{ chat, id, unpin: true, confirm: true }`); wacli 0.29+, `501` before; refused in safe mode |
| `POST` | `/api/send/schedule` | Schedule a text (`{ to, message, scheduledAt, replyTo?, confirm: true }`) |
| `POST` | `/api/send/schedule-file` | Schedule a file (`multipart/form-data`, as for `/send/file` plus `scheduledAt`) |
| `GET` | `/api/send/scheduled` | The LATER queue: every pending message, then resolved ones paged (`?chat=&limit=&before=`) |
| `DELETE` | `/api/send/scheduled/:id` | Cancel a pending message; `409` when there's nothing left to cancel |
| `POST` | `/api/send/scheduled/:id/resend` | Resend a failed message now, or at `scheduledAt` (`{ confirm: true, scheduledAt? }`) |
| `POST` | `/api/send/scheduled/:id/discard` | Drop a failed message for good |
| `GET` | `/api/activity` | The outgoing send log, newest first (`?limit=&before=`) |
| `GET` | `/api/media/content` | Stream an attachment (`?chat=<jid>&id=<msgId>`), downloading it through wacli if it isn't on disk yet. Serves only files under the store's `media/` directory |
| `POST` | `/api/media/download` | Download a message's attachment into the store (`{ chat, id }`). On wacli 0.28+ it allows files up to 2 GB (`--max-size-mb 2048`), as does `/api/media/content?download=1`; a thread loading its own media keeps wacli's 100 MB cap. Answers `410` with `"code": "MEDIA_EXPIRED"` when WhatsApp no longer has it; `{ fromPhone: true }` then asks the phone (wacli 0.22+, refused in safe mode) |
| `POST` | `/internal/wacli/webhook` | Where the daemon posts its HMAC-signed events |

JSON responses share the shape `{ success, data, error }`. The seven send and schedule routes refuse to run without `confirm: true`. In safe mode, sends, reactions, scheduling, mark-read, alias and backfill all answer `403`. A command that can't get wacli's store lock answers `503` with `"code": "STORE_LOCKED"`.

While asleep, a route that reads from wacli answers `409` with `"code": "ASLEEP"` instead of running it: health, chats, messages, edit history, calls, export, coverage, contacts, groups, Lists and search. `GET /api/media/content` serves only what's already on disk. A route that writes through wacli (a send, reaction, mark-read, alias, backfill, media download or daemon restart) wakes the app first.

</details>

<details>
<summary><b>WebSocket events</b></summary>

<br>

Connect to `ws://127.0.0.1:3002/ws` to receive live event frames:

```json
{
  "type": "message.new",
  "data": {
    "msgId": "3EB0...",
    "chatJid": "1234567890@s.whatsapp.net",
    "senderJid": "1234567890@s.whatsapp.net",
    "fromMe": false,
    "text": "Hello world!",
    "ts": "2026-08-31T17:00:00.000Z"
  },
  "ts": "2026-08-31T17:00:00.050Z"
}
```

Event types: `message.new`, `message.receipt`, `chat.presence`, `chat.update`, `scheduled.update`, `sync.progress`, `connection.status` and `sleep.changed`.

</details>

---

## Reading the logs

The terminal shows only `WARN` and `ERROR`, so silence is good news. Set `LOG_LEVEL=INFO` to see routine events too, or start with `LOG=1` to write them to `~/.wacli-mission-control/logs/run-<timestamp>.log`, readable by you alone. Every line is one event with the same shape: a constant message, then the details as `key=value` fields.

```
[2026-09-04T20:20:25.976Z] [INFO] [http] GET /chats status=200 durationMs=155 query="limit=100&archived=false"
[2026-09-04T20:20:23.203Z] [WARN] [process] Sync daemon exited reason="exited with code 1" code=1 signal=null
```

Which is what makes the file worth grepping. For example, every request that took more than a second:

```bash
grep 'durationMs=[0-9]\{4,\}' ~/.wacli-mission-control/logs/run-*.log
```

<details>
<summary><b>Categories, levels and other habits</b></summary>

<br>

- **Categories:** `http` (one line per API call), `api`, `process` (the sync daemon), `ws`, `webhook`, `send`, `media` and `automation`.
- **Levels:** `WARN` and above go to stderr, the rest to stdout. `ERROR` means a real failure. A routine outcome, like media that expired on WhatsApp's servers, is `DEBUG`, not an incident.
- **Timings:** anything you wait on carries `durationMs`. A wacli command over 1s or a request over 1.5s is promoted to `WARN` on its own, so "it feels slow" becomes a line you can find.
- **`LOG_LEVEL=DEBUG`** adds per-command timings, the wacli invocation behind each failure, and wacli's own stderr. Start here when a read returns something you didn't expect.
- **Repeats collapse:** a warning that fires once per attachment in a thread is logged once and then tallied (`... (repeated 24x more)`) instead of copied down the page. Only `WARN` and `ERROR` collapse; routine lines keep every occurrence, because their fields differ.
- **Secrets stay out:** the daemon's spawn line prints `--webhook-secret-file <path>` (wacli 0.29+) or `--webhook-secret <redacted>`, and message text is redacted as described in [Security & privacy](#security--privacy).

</details>

---

## Hacking on it

```bash
git clone https://github.com/greenido/wacli-ui.git
cd wacli-ui
npm install
npm run dev
```

`npm run dev` starts both halves with hot reload: the UI at **http://127.0.0.1:5174** (Vite, which proxies `/api` and `/ws` to the API) and the API at **http://127.0.0.1:3002**.

| Command | What it does |
| :--- | :--- |
| `npm run dev` | API (`tsx watch`) and web (Vite) together |
| `npm run build` | Compile the API and build the web app |
| `npm start` | Run the built API, which also serves the built UI on `:3002` |
| `npm run build:start` | Build, then start |
| `npm run preview` | Preview the web build with Vite on `:4174` |
| `npm test` | Every test in both workspaces (Vitest), plus the stats collector's (`node --test`) |
| `npm run test -w @wacli/api` | Just the API's tests (or `-w @wacli/web` for the UI's) |
| `npm run typecheck` | TypeScript checks for both workspaces |
| `npm run lint` / `npm run lint:fix` | ESLint, and its tidy-up mode |
| `npm run verify` | Lint, typecheck and test: the whole preflight |

GitHub Actions runs lint, typecheck, tests and a build on every push and pull request to `main`. At last count that's 884 tests. Run `npm run verify` before you push: CI will run it anyway, and CI never gets tired.

```
apps/api/    Express API: routes, the wacli supervisor, scheduler and WebSocket bridge
apps/web/    The React console
bin/cli.js   What `npx wacli-mission-control` runs
docs/        The PRD and design notes
scripts/     Repo tooling that never ships, such as the stats collector
```

### Project stats

npm shows downloads for the last week; GitHub keeps repo traffic for only 14 days. So the **Project stats** workflow ([`stats.yml`](.github/workflows/stats.yml)) runs once a day, collects npm downloads (daily and per version), stars, forks, views, clones and referrers with [`collect-stats.mjs`](scripts/stats/collect-stats.mjs), and commits them to `stats.json` on the `stats` branch, a branch with no code on it. Old traffic stays in that file after GitHub forgets it. Help > Project pulse draws its charts from the same file.

GitHub's traffic API wants a token with push access, which the workflow's own token doesn't have. Create a fine-grained token for this repository only, with **Administration: Read-only**, and save it as the `STATS_TOKEN` Actions secret. Without it, the workflow still records npm downloads and stars. To collect now instead of waiting for 06:17 UTC, run the workflow by hand from the Actions tab. To try it locally:

```bash
node scripts/stats/collect-stats.mjs /tmp/stats.json
```

### Releasing

Releases are driven by tags. Push a `v*` tag and GitHub Actions lints, typechecks, tests and builds, stamps the tag's version into `package.json`, publishes to npm with provenance, and creates a GitHub Release with the tarball attached. Publishing uses npm [trusted publishing](https://docs.npmjs.com/trusted-publishers): the package trusts this repo's `release.yml`, so there's no npm token to store, rotate or feed a 2FA code.

```bash
git tag vX.Y.Z
git push origin vX.Y.Z
```

No need to bump `package.json` by hand: the tag is the version. To rehearse first, run the **Release & Publish** workflow manually with **Dry run** checked. It builds and packs everything, then stops short of npm.

---

## FAQ

**Is this an official WhatsApp app?**<br>
No. It's not affiliated with WhatsApp or Meta. It's an unofficial UI for wacli, which is an unofficial client. Two unofficials don't make an official, but they do make a nice console.

**Can I open it from my phone, or run it on a server?**<br>
No, and that's on purpose. It holds your WhatsApp session and has no login screen, so it listens on `127.0.0.1` and there's no flag to change that.

**A scheduled message failed instead of sending. Why?**<br>
Most likely safe mode was on when it came due. Mission Control would rather fail loudly than send behind your back. Unlock live sends and press **RESEND** in the LATER queue.

**Why won't a second copy start?**<br>
Two consoles on one database would each send every scheduled message, and your friends would get every birthday wish twice. Give the second one its own `WACLI_DB_FILE`.

**I bookmarked a message. Why isn't it starred on my phone?**<br>
Because wacli can read stars but can't set them. The bookmark lives on this machine, and the UI says so.

**My laptop slept, and my 9:00 message went out at 9:47.**<br>
When the laptop sleeps, Node sleeps with it. On macOS, `caffeinate -i` keeps it awake for sends that have to be on time.

**Does it phone home?**<br>
No. Mission Control talks to your local wacli, and wacli talks to WhatsApp. Nothing else leaves the machine. The UI even brings its own fonts, so it has given up its one vice.

**Will it spam my contacts?**<br>
Only if you unlock live sends, type a message, press Enter, and then confirm the read-back. That's four decisions, which is about three more than most spam gets.

**Why do some old photos still show up twice?**<br>
That's your phone sending in HD: one standard copy, one HD copy, seconds apart. wacli 0.29+ links the two, so anything that arrived after you upgraded folds into one bubble. For older history Mission Control can only pair photos that share a caption. Captionless ones look just like an album, and hiding half of somebody's album would be worse than showing a duplicate.

**Why "Mission Control"?**<br>
"WhatsApp Web with a daemon supervisor, a heartbeat monitor, a store-lock gauge and a scheduled-dispatch queue" didn't fit in the tab title.

---

## Further reading

- [Getting started, no developer badge required](docs/getting-started.md): installing and running it on a Mac or Windows PC, one pasted line at a time.
- [Product requirements](docs/wacli-mission-control-PRD.md): what this is for, and what it deliberately isn't.
- [Replacing wacli with Baileys?](docs/baileys-evaluation.md): the evaluation, and why the answer was "stay on wacli".
- [Sleep mode plan](docs/sleep-mode-plan.md): how the nap feature was designed and shipped, PR by PR.
- [Code review findings, September 2026](docs/code-review-findings-2026-09.md): a full read of the codebase and what it turned up.

## Credits & license

Built on [wacli](https://github.com/openclaw/wacli) and [whatsmeow](https://github.com/tulir/whatsmeow), which do the actual talking to WhatsApp.

MIT © [wacli Mission Control Contributors](LICENSE)
