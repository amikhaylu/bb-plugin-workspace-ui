<div align="center">

# Workspace UI

**Your projects, chats and agents in bb, in clear order and in color.**

[![Release](https://img.shields.io/github/v/tag/amikhaylu/bb-plugin-workspace-ui?label=version&color=5457e5)](https://github.com/amikhaylu/bb-plugin-workspace-ui/tags) [![bb](https://img.shields.io/badge/bb-0.52%2B-0b7a78)](https://getbb.app) [![License: MIT](https://img.shields.io/badge/license-MIT-c02b86)](LICENSE)

**English** · [Русский](README.ru.md)

<img src="screenshots/team.jpg" alt="A chat with its team of agents: who does what and how far each one is" width="100%">

</div>

A plugin for [bb](https://getbb.app). The sidebar lists your projects instead of one long run of chats: each project holds its chats, and each chat holds the agents it started. You see at once what is working, what has answered and what waits for you.

## Install

```sh
bb plugin install "git:https://github.com/amikhaylu/bb-plugin-workspace-ui.git@^1.0.0"
```

Needs bb 0.52 or newer. bb and the plugin can speak your language: see below.

## What you get

| Part | What it does |
|---|---|
| 🗂 **One calm column** | Search, new chat, agents, results and skills, and below them your projects. Connectors, plugins, automations and the rest of bb are one click away under More. |
| 🗃 **Projects and groups** | The plus adds a folder as a project. Groups such as Work and Home, in your order, each with its own name, color and icon. |
| 📋 **Board** | Opens from the start page. A column for each project, a card for each chat. There is a list view too. |
| 🔖 **Tabs** | Up to twelve open chats in the header, grouped by project. Ctrl+Tab switches between them. |
| 🏠 **Start page** | What waits for you, running work, new answers, the latest results and what is left of your model limits. |
| 👥 **Team of the chat** | One line above the message field, and opened it tells which agents work for this chat, who each one is (backend developer, tester, designer), its model and what it does right now. A chat you are not in only counts its agents in the sidebar: 3 at work. |
| 🧭 **The whole team beside it** | Next to the chat: how many of whom, who is busy, the steps and the last answer of each. Search and filter by role, made for a hundred agents too. |
| 🤖 **Agents page** | The teams of all chats on one page, chat by chat or all together. Correct an agent's role or model, stop it, or archive finished ones. |
| 🌍 **bb in your language** | English, Русский, Español, Deutsch, Français, Português, Italiano, Українська, Polski, Türkçe, 中文, 日本語 and 한국어 are ready: menus, settings, hints and the steps of agents. Any other language is made once by your own model. Messages, code and names stay as they are. |
| 🖼 **Results** | Every file your chats and agents made, in one gallery: all of them, or only pictures, videos, sound, pages or documents, for all projects or one. Star the ones you need, play or read them in place, start a new chat with a file, or find the chat it came from. |
| 📁 **Files beside the chat** | A switch at the top left, Chats / Files. Files shows the folder of the open chat as a code editor does: folders, search, and only what has changed. A click opens a file on the right, and the chat stays in the middle. |
| 📌 **Nothing slips away unread** | When an agent finishes while you are still reading, the chat's message stays on the screen, and a small button leads to what is new. |
| 🔌 **Connectors (MCP)** | Notion, Linear, Canva, Figma and others, connected once for every agent: Claude Code, Codex, OpenCode. Add, sign in, switch off and remove on one page, and see what only one of the agents has. Keys and addresses are never shown. |
| 🧠 **Skills and ready-made agents** | Install one for all projects, for a group or for a single project, and see at a glance what works where. The catalog on the same page offers what you do not have yet, or paste a GitHub link and pick from what is there, however large the repository. Every agent gets them (Claude Code, Codex, OpenCode), and nothing is written into your repositories. |
| 🎨 **Looks** | Quiet, glass, or the same as bb. Eight ready colors, or your own. Each part can be turned off. |
| 🔍 **Search** | Through chat titles and message text. |
| ⬆️ **Updates in sight** | Within half an hour of a new version, a card in the lower right corner, a line in the sidebar and the settings of the plugin say so. One click installs it, and a short list tells what is new. |

## How it looks

<table>
<tr>
<td width="50%"><img src="screenshots/results.jpg" alt="Results"><br><b>Results</b><br>Everything chats and agents made, in one gallery.</td>
<td width="50%"><img src="screenshots/agent.jpg" alt="Inside an agent"><br><b>Inside an agent</b><br>Its task, steps, files and model.</td>
</tr>
<tr>
<td><img src="screenshots/start.jpg" alt="Start page"><br><b>Start page</b><br>Your day at a glance.</td>
<td><img src="screenshots/workspace.jpg" alt="Board"><br><b>Board</b><br>A column for each project, a card for each chat.</td>
</tr>
<tr>
<td><img src="screenshots/language.jpg" alt="bb in Japanese"><br><b>Your language</b><br>Thirteen are ready, a model makes any other.</td>
<td><img src="screenshots/looks.jpg" alt="Looks"><br><b>Looks</b><br>One click changes the whole window.</td>
</tr>
</table>

The projects and chats in the pictures are made up.

## Where to change things

- **Look of the window, colors, list, font, language:** bb Settings, then Workspace UI. Or the three dots next to Projects.
- **Name, color and icon of a project or group:** the three dots next to its name.
- **Models for agents:** the Agents page. Off by default. When on, the main chat hands out work by what you wrote beside each model, and the number at the right shows how many agents it really gave to each in 7 days.
- **Feedback:** the last card of the plugin's settings, or [an issue here](https://github.com/amikhaylu/bb-plugin-workspace-ui/issues/new).

## Good to know

- Settings stay on your computer. The plugin itself sends nothing to the internet. bb reaches the services you connect, and skills you add come from GitHub. When you ask for a language that is not ready, your model gets words of the interface to translate, never your messages.
- The Assistant, one chat over all projects, is created only when you open it. It needs Claude Code and uses its limit.
- Show in folder works on macOS only.
- The plugin restyles bb with CSS. After a bb update some parts may look standard for a while.

## Development

```sh
npm install
npm test
bb plugin build . && bb plugin reload workspace-ui
```

How it is built: [docs/DEVELOPMENT.ru.md](docs/DEVELOPMENT.ru.md) (in Russian).

Released under the [MIT](LICENSE) license. The Onest font comes under the [OFL](ONEST-LICENSE.txt).
