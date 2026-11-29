# 🧭 Getting started (no developer badge required)

This guide is for people who have never opened a Terminal on purpose. You'll copy a handful of lines, paste them, press Enter, and end up with WhatsApp on your big screen. No coding involved.

Budget about **15 minutes** the first time. After that, starting Mission Control is one line.

**What you'll set up:**

1. **Node.js**: the engine Mission Control runs on. You install it once and forget about it.
2. **wacli**: the small program that actually talks to WhatsApp. It links to your account the same way WhatsApp Web does.
3. **Mission Control**: the console itself, which opens in your web browser.

> **Two habits that make this painless**
>
> - **Paste one line at a time** into the Terminal (or PowerShell) window, then press **Enter** and wait until it's done. "Done" means you can see the blinking cursor on a fresh line again.
> - **Text that scrolls past is normal.** Installers are chatty. Only a line with the word `error` in it deserves your attention.

Jump to your computer: [Mac](#on-a-mac) · [Windows](#on-windows)

---

## On a Mac

### 1. Open Terminal

Press **Cmd + Space**, type `Terminal`, and press **Enter**. A window with a blinking cursor appears. That's where every line below goes.

### 2. Install Homebrew (skip this if you already have it)

Homebrew is the Mac's unofficial app store for tools like these. Paste this line, press **Enter**, and type your Mac login password when it asks (the password doesn't show up while you type; that's normal):

```bash
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
```

When it finishes, read the last few lines it printed. If there's a **"Next steps"** section, copy and run the lines it shows there one by one. They tell your Mac where Homebrew lives. Then **close Terminal and open a new one**.

Not sure whether you have it? Run `brew --version`. A version number means you're set; "command not found" means install it.

### 3. Install Node.js and wacli

```bash
brew install node
```

```bash
brew install openclaw/tap/wacli
```

Check that both arrived. Each line should print a version number (Node needs to say **22.13** or higher):

```bash
node -v
```

```bash
wacli --version
```

### 4. Link your WhatsApp account

```bash
wacli auth
```

A QR code appears in the Terminal. On your phone, open **WhatsApp → Settings → Linked devices → Link a device** and scan it. When Terminal says you're linked, you're done with this step for good.

### 5. Launch Mission Control

```bash
npx wacli-mission-control --open
```

The first time, it asks `Ok to proceed? (y)`. Type `y` and press **Enter**. Your browser opens at **http://127.0.0.1:3002**. If it doesn't, type that address into your browser yourself.

🎉 That's it. Skip ahead to [Your first five minutes](#your-first-five-minutes).

---

## On Windows

> **Heads-up:** Mission Control is built and tested on macOS and Linux. Windows should work, since both it and wacli ship for Windows, but it gets less mileage there. If something misbehaves, please [open an issue](https://github.com/greenido/wacli-ui/issues).

### 1. Install Node.js

1. Go to [nodejs.org](https://nodejs.org) and download the **LTS** version for Windows (the `.msi` file).
2. Run it and click **Next** through the defaults.

### 2. Download wacli

1. Go to the [wacli releases page](https://github.com/openclaw/wacli/releases/latest).
2. Under **Assets**, download the file whose name ends in **`windows_amd64.zip`**.
3. Create a folder called `C:\tools\wacli` and extract **`wacli.exe`** into it.

### 3. Tell Windows where wacli lives

1. Press the **Windows** key, type `environment variables`, and open **Edit environment variables for your account**.
2. In the top list, select **Path** and click **Edit…**.
3. Click **New**, type `C:\tools\wacli`, and click **OK** on every window.

### 4. Open PowerShell and check

Press the **Windows** key, type `PowerShell`, and press **Enter**. (If you had one open already, close it and open a new one so it notices step 3.) Each line should print a version number, and Node needs to say **22.13** or higher:

```powershell
node -v
```

```powershell
wacli --version
```

If `wacli` says it isn't recognized, step 3 didn't take. Double-check the folder name, then open a fresh PowerShell window.

### 5. Link your WhatsApp account

```powershell
wacli auth
```

A QR code appears. On your phone, open **WhatsApp → Settings → Linked devices → Link a device** and scan it.

### 6. Launch Mission Control

```powershell
npx wacli-mission-control --open
```

Type `y` if it asks `Ok to proceed?`, then open **http://127.0.0.1:3002** in your browser (it may open by itself).

If PowerShell refuses with a message about **running scripts being disabled**, run this once, answer `Y`, and try again:

```powershell
Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
```

---

## Your first five minutes

- **It starts read-only.** Look around, open chats, search everything. Nothing can be sent by accident.
- **Ready to send?** Click **UNLOCK LIVE SENDS** at the top. Mission Control still shows you who it's going to and what it says before anything goes out.
- **History fills in over a few minutes** while wacli catches up with your phone. Old chats may look sparse at first; that's normal.
- **Press `?`** any time for a cheat sheet of what everything does.

## Every day after that

**To start it:** open Terminal (Mac) or PowerShell (Windows) and run:

```bash
npx wacli-mission-control --open
```

**To stop it:** click the Terminal or PowerShell window and press **Ctrl + C** (yes, Ctrl, even on a Mac). Closing the window works too.

**Keep that window open** while you use Mission Control. It's the engine room: closing it turns the console off. Scheduled messages only go out while it's running and your computer is awake.

Want a shorter command? Install it permanently once:

```bash
npm install -g wacli-mission-control
```

From then on, starting it is just `wacli-ui`.

## If something goes wrong

| What you see | What to do |
| :--- | :--- |
| `command not found` (Mac) or `is not recognized` (Windows) | Close the window, open a fresh one, and try again. If it still fails, redo the install step for that program. |
| The page says **wacli isn't paired** | Run `wacli auth` again and rescan the QR code. |
| The page says **another wacli process holds the store lock** | Something else is using wacli, often a second Mission Control window. Close the extra one, or restart your computer. |
| `node -v` shows a number below 22.13 | Update Node: `brew upgrade node` on a Mac, or download the latest LTS from [nodejs.org](https://nodejs.org) on Windows. |
| The browser can't reach `127.0.0.1:3002` | Check that the Terminal or PowerShell window is still open and running. If you closed it, start Mission Control again. |
| A scheduled message went out late | Your computer was asleep. Mission Control sends it as soon as the computer wakes up. |

Still stuck? Press **`,`** in the console to open **Settings & Diagnostics**: it shows what's running and what isn't. Or [open an issue](https://github.com/greenido/wacli-ui/issues) and paste what the window says (and remove any phone numbers first).

## Is this safe?

- Everything runs **on your computer**. There's no account to create, no cloud server, and no one else can open the console from another device.
- It links to WhatsApp the same way **WhatsApp Web** does. You can unlink it anytime from your phone: **WhatsApp → Settings → Linked devices**.
- It's an **unofficial** tool, not made by WhatsApp or Meta. Use it for your own account, at normal human speed.

For everything else Mission Control can do, head back to the [main README](../README.md#the-tour).
