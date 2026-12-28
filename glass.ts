import { READING } from "./reading";
import { useEffect } from "react";
import { CHILDREN_CARD } from "./labels";
import type { Material } from "./material";

/** The glass material. bb gives a thread list only the scroll area, so the
 * colour behind the glass is drawn on the app's own layout root while the list
 * is mounted. If bb renames these hooks the rules match nothing and the app
 * looks as it does without the plugin. */
const WINDOW = `
@media (min-width: 768px) and (not (prefers-reduced-transparency: reduce)) {
  [data-testid="app-layout-root"] {
    --ws-plate: color-mix(in oklab, var(--background) 64%, transparent);
    /* A colour of the user's own may be black or white: its lightness is held
     * where text over it stays readable. */
    --ws-a: oklch(from var(--ws-panel, var(--ws-tint)) clamp(.4, l, .66) c h);
    --ws-b: oklch(from var(--ws-a) l c calc(h - 32 * var(--ws-panel-turn, 1)));
    --ws-c: oklch(from var(--ws-back, var(--ws-tint)) clamp(.4, l, .66) c calc(h + 34 * var(--ws-back-turn, 1)));
    --ws-dock: color-mix(in oklab, var(--ws-c) calc(3% * var(--ws-back-k, 1)), var(--background));
    background:
      radial-gradient(38rem 30rem at 2% 4%, color-mix(in oklab, var(--ws-a) calc(46% * var(--ws-panel-k, 1)), transparent), transparent 72%),
      radial-gradient(34rem 40rem at 10% 78%, color-mix(in oklab, var(--ws-b) calc(34% * var(--ws-panel-k, 1)), transparent), transparent 72%),
      radial-gradient(46rem 34rem at 92% 100%, color-mix(in oklab, var(--ws-c) calc(46% * var(--ws-back-k, 1)), transparent), transparent 74%),
      color-mix(in oklab, var(--ws-a) calc(9% * var(--ws-panel-k, 1)), var(--background));
  }
  [data-variant="sidebar"][data-state="expanded"] :is([data-sidebar="panel"], [data-sidebar="sidebar"], [data-sidebar="content"], [data-sidebar="collapsible-body"]) {
    background: transparent;
  }
  [data-variant="sidebar"][data-state="expanded"] [data-sidebar="panel"] .to-sidebar { display: none; }
  .dark [data-testid="app-layout-root"] {
    --ws-plate: color-mix(in oklab, color-mix(in oklab, white 10%, var(--background)) 72%, transparent);
    background:
      radial-gradient(38rem 30rem at 2% 4%, color-mix(in oklab, var(--ws-a) calc(34% * var(--ws-panel-k, 1)), transparent), transparent 72%),
      radial-gradient(34rem 40rem at 10% 78%, color-mix(in oklab, var(--ws-b) calc(20% * var(--ws-panel-k, 1)), transparent), transparent 72%),
      radial-gradient(46rem 34rem at 92% 100%, color-mix(in oklab, var(--ws-c) calc(30% * var(--ws-back-k, 1)), transparent), transparent 74%),
      color-mix(in oklab, var(--ws-a) calc(6% * var(--ws-panel-k, 1)), var(--background));
  }
  /* No hairlines around the panel and the chat: the sheet's own edge and
   * rounded corners separate them. */
  :is([data-testid="nav-rail-sidebar-body"], [data-variant="sidebar"] [data-sidebar="collapsible-body"], [data-sidebar="inset-edge"]) { border-color: transparent; }
  main[data-sidebar="inset"]::after { display: none; }
  main[data-sidebar="inset"] {
    background: color-mix(in oklab, var(--background) 74%, transparent);
  }
  /* The desktop app frames the window: there the card is painted by ::before. */
  [data-framed] main[data-sidebar="inset"] { background: transparent; }
  [data-framed] main[data-sidebar="inset"]::before {
    background: color-mix(in oklab, var(--background) 74%, transparent);
    border-radius: 12px;
    box-shadow: inset 0 0 0 1px color-mix(in oklab, white 45%, transparent);
  }
  .dark[data-framed] main[data-sidebar="inset"]::before, .dark [data-framed] main[data-sidebar="inset"]::before {
    box-shadow: inset 0 0 0 1px color-mix(in oklab, white 6%, transparent);
  }
  /* bb's own icons and header text sit on plates, never on bare colour. */
  :is(
    [data-testid="app-nav-rail"] > div:first-child,
    [data-testid="sidebar-navigation-rail"] ~ div > button[aria-label],
    [data-testid="app-window-title-bar"] > div,
    [data-testid="sidebar-header-slot"] button,
    [data-sidebar="footer"] > [data-sidebar="menu"],
    main header [data-testid="app-page-header-content-row"] > div:first-child > div,
    main header [data-testid="app-page-header-content-row"] > div:last-child:has(button):not(:has([data-thread-header-pane-actions], [data-thread-header-workflow-actions])),
    :is([data-testid="settings-sidebar-body"], [data-testid="plugins-sidebar-body"], [data-testid="plugin-sidebar-body"]) [data-sidebar="content"] > div:first-child,
    [data-testid="settings-sidebar-body"] [data-sidebar-header-slot] label,
    main header [data-thread-header-workflow-actions],
    main header [data-thread-header-pane-actions]
  ) {
    background: var(--ws-plate);
    border-radius: 10px;
    backdrop-filter: blur(16px) saturate(1.4);
    box-shadow: inset 0 0 0 1px color-mix(in oklab, white 45%, transparent), inset 0 1px 0 color-mix(in oklab, white 70%, transparent), 0 4px 14px -8px rgb(0 0 0 / .22);
  }
  .dark :is(
    [data-testid="app-nav-rail"] > div:first-child,
    [data-testid="sidebar-navigation-rail"] ~ div > button[aria-label],
    [data-testid="app-window-title-bar"] > div,
    [data-testid="sidebar-header-slot"] button,
    [data-sidebar="footer"] > [data-sidebar="menu"],
    main header [data-testid="app-page-header-content-row"] > div:first-child > div,
    main header [data-testid="app-page-header-content-row"] > div:last-child:has(button):not(:has([data-thread-header-pane-actions], [data-thread-header-workflow-actions])),
    :is([data-testid="settings-sidebar-body"], [data-testid="plugins-sidebar-body"], [data-testid="plugin-sidebar-body"]) [data-sidebar="content"] > div:first-child,
    [data-testid="settings-sidebar-body"] [data-sidebar-header-slot] label,
    main header [data-thread-header-workflow-actions],
    main header [data-thread-header-pane-actions]
  ) {
    box-shadow: inset 0 0 0 1px color-mix(in oklab, white 9%, transparent), inset 0 1px 0 color-mix(in oklab, white 14%, transparent), 0 4px 14px -8px rgb(0 0 0 / .5);
  }
  :is(
    [data-testid="app-nav-rail"] > div:first-child,
    [data-testid="sidebar-navigation-rail"] ~ div > button[aria-label],
    [data-testid="app-window-title-bar"] > div,
    [data-testid="sidebar-header-slot"] button,
    [data-sidebar="footer"] > [data-sidebar="menu"],
    main header [data-testid="app-page-header-content-row"] > div:first-child > div,
    main header [data-testid="app-page-header-content-row"] > div:last-child:has(button):not(:has([data-thread-header-pane-actions], [data-thread-header-workflow-actions])),
    :is([data-testid="settings-sidebar-body"], [data-testid="plugins-sidebar-body"], [data-testid="plugin-sidebar-body"]) [data-sidebar="content"] > div:first-child,
    [data-testid="settings-sidebar-body"] [data-sidebar-header-slot] label,
    main header [data-thread-header-workflow-actions],
    main header [data-thread-header-pane-actions]
  ) :is(button, a):not(:disabled) { color: color-mix(in oklab, var(--foreground) 85%, transparent); }
  /* In a browser tab the arrows have no plate, so they are darker instead. */
  [data-testid="app-sidebar-top-reserve-row"] button { color: var(--foreground); }
  [data-testid="app-nav-rail"] > div:first-child { flex: 0 1 auto; width: 36px; padding-block: 6px; }
  [data-testid="sidebar-navigation-rail"] ~ div > button[aria-label] { width: 32px; height: 32px; }
  [data-testid="app-window-title-bar"] > div { padding-inline: 2px; }
  main header [data-testid="app-page-header-content-row"] > div:first-child > div { padding-inline: 8px 10px; min-height: 28px; }
  main header [data-testid="app-page-header-content-row"] > div:last-child:has(button):not(:has([data-thread-header-pane-actions], [data-thread-header-workflow-actions])) { padding-inline: 8px 17px; }
  main header [data-testid="app-page-header-content-row"] .text-muted-foreground { color: color-mix(in oklab, var(--foreground) 78%, transparent); }
  /* Plugins, Skills and Settings bring their own menu instead of the chats. */
  :is([data-testid="settings-sidebar-body"], [data-testid="plugins-sidebar-body"], [data-testid="plugin-sidebar-body"]) [data-sidebar="content"] > div:first-child { margin: 4px 10px 10px; padding: 4px; }
  :is([data-testid="settings-sidebar-body"], [data-testid="plugins-sidebar-body"], [data-testid="plugin-sidebar-body"]) [data-sidebar="content"] > div:first-child > .mt-1:first-child { margin-top: 0; }
  :is([data-testid="settings-sidebar-body"], [data-testid="plugins-sidebar-body"], [data-testid="plugin-sidebar-body"]) [data-sidebar="content"] > div:first-child :is([class*="text-subtle-foreground"], [class*="text-muted-foreground"]) { color: color-mix(in oklab, var(--foreground) 84%, transparent); }
  [data-testid="settings-sidebar-body"] [data-sidebar-header-slot] label kbd { color: var(--foreground); }
  :is([data-testid="settings-sidebar-body"], [data-testid="plugins-sidebar-body"], [data-testid="plugin-sidebar-body"]) [data-sidebar="content"] > div:first-child a[aria-current="page"] { background: color-mix(in oklab, var(--foreground) 9%, transparent); }
  /* Tabs lie straight on the sheet, with no plate of their own. */
  :is(.dark, :root) main header [data-testid="app-page-header-content-row"] > div:first-child > div:has(.ws-tabs) { padding-inline: 0; background: none; box-shadow: none; backdrop-filter: none; }
  main header [data-thread-header-pane-actions] > * { margin-inline: 0; }
  /* The fade under the title bar follows the sheet's rounded corners. */
  [data-framed] main[data-sidebar="inset"] [data-testid="title-bar-scroll-fade"] { border-radius: 12px 12px 0 0; overflow: hidden; }
  main[data-sidebar="inset"] [data-testid="title-bar-scroll-fade"] > [data-overflow-fade] { background: linear-gradient(var(--ws-dock), transparent); }
  /* Messages scroll underneath the composer: its dock stays solid, with only a
   * breath of the project's colour, so text can never show through. */
  main[data-sidebar="inset"] .shrink-0.bg-background:has([data-promptbox]) {
    background: var(--ws-dock);
    border-radius: 0 0 7px 7px;
  }
  main[data-sidebar="inset"] [data-overflow-fade="above"].to-background {
    background: linear-gradient(transparent, var(--ws-dock));
  }
  main[data-sidebar="inset"] [data-promptbox] {
    background: color-mix(in oklab, var(--background) 88%, transparent);
    border-color: color-mix(in oklab, var(--foreground) 12%, transparent);
    box-shadow: inset 0 1px 0 color-mix(in oklab, white 55%, transparent), 0 10px 30px -12px color-mix(in oklab, var(--ws-tint) 45%, transparent), 0 1px 3px rgb(0 0 0 / .06);
  }
  .dark main[data-sidebar="inset"] [data-promptbox] {
    background: color-mix(in oklab, white 6%, var(--background));
    box-shadow: inset 0 1px 0 color-mix(in oklab, white 10%, transparent), 0 10px 30px -12px rgb(0 0 0 / .6);
  }
}`;

/** Whatever the material: Russian words are longer than the English ones these
 * boxes were cut for. */
const WORDS = `
main[data-sidebar="inset"] button[aria-haspopup="menu"][class*="settings:w-36"] { width: auto; min-width: 9rem; }
main[data-sidebar="inset"] [data-bb-plugin="github"] .uppercase.tracking-wider { letter-spacing: 0; font-size: 10px; }`;

/** The quiet window: a pale sheet, the chat a clean page on it. The project's
 * colour is a breath here, and a little more once the user picks a colour. */
const OTHER = ':is([data-testid="settings-sidebar-body"], [data-testid="plugins-sidebar-body"], [data-testid="plugin-sidebar-body"])';
const AIR = `
:root { --ws-a: oklch(from var(--ws-panel, var(--ws-tint)) clamp(.4, l, .66) c h); --ws-side: color-mix(in oklab, var(--ws-a) calc(3.5% * var(--ws-panel-own, 1) * pow(var(--ws-panel-k, 1), 2)), color-mix(in oklab, var(--foreground) 4%, var(--background))); --ws-dock: var(--background); }
.dark { --ws-side: color-mix(in oklab, var(--ws-a) calc(4% * var(--ws-panel-own, 1) * pow(var(--ws-panel-k, 1), 2)), color-mix(in oklab, black 26%, var(--background))); }
@media (min-width: 768px) {
  [data-testid="app-layout-root"] { background: var(--ws-side); }
  [data-variant="sidebar"][data-state="expanded"] :is([data-sidebar="panel"], [data-sidebar="sidebar"], [data-sidebar="content"], [data-sidebar="collapsible-body"]) { background: transparent; }
  [data-variant="sidebar"][data-state="expanded"] [data-sidebar="panel"] .to-sidebar { display: none; }
  :is([data-testid="nav-rail-sidebar-body"], [data-variant="sidebar"] [data-sidebar="collapsible-body"], [data-sidebar="inset-edge"]) { border-color: transparent; }
  main[data-sidebar="inset"]::after { display: none; }
  main[data-sidebar="inset"] { background: var(--background); }
  [data-framed] main[data-sidebar="inset"] { background: transparent; }
  [data-framed] main[data-sidebar="inset"]::before { background: var(--background); border-radius: 12px; box-shadow: 0 0 0 1px color-mix(in oklab, var(--foreground) 8%, transparent), 0 1px 3px rgb(0 0 0 / .04); }
  [data-framed] main[data-sidebar="inset"] [data-testid="title-bar-scroll-fade"] { border-radius: 12px 12px 0 0; overflow: hidden; }
  main[data-sidebar="inset"] .shrink-0.bg-background:has([data-promptbox]) { border-radius: 0 0 12px 12px; }
}
/* bb's small grey print was made for white. */
:is([data-sidebar="panel"], [data-testid="app-window-title-bar"]) button:not(.ws-side *) { color: color-mix(in oklab, var(--foreground) 84%, transparent); }
${OTHER} :is([class*="text-subtle-foreground"], [class*="text-muted-foreground"]), ${OTHER} label kbd, main header [data-testid="app-page-header-content-row"] .text-muted-foreground { color: color-mix(in oklab, var(--foreground) 80%, transparent); }
main [data-promptbox] { box-shadow: 0 1px 2px rgb(0 0 0 / .04), 0 8px 24px -18px rgb(0 0 0 / .3); }`;

/** Outside the glass nothing in the column has a plate: lines lie on the sheet,
 * and a page's cards are drawn with a hairline. */
const FLAT = `
.ws-glass { background: var(--background); box-shadow: 0 0 0 1px color-mix(in oklab, var(--foreground) 9%, transparent); }
.dark .ws-glass { background: color-mix(in oklab, white 4%, var(--background)); }
.ws-side .ws-glass, .dark .ws-side .ws-glass, .ws-side .ws-group .ws-glass, .dark .ws-side .ws-group .ws-glass { background: none; box-shadow: none; }
.ws-side .ws-glass.ws-bar { background: var(--ws-side, var(--sidebar, var(--background))); border-radius: 0; }
.ws-side .ws-glass.ws-solid, .ws-side .ws-group .ws-glass.ws-solid { background: var(--background); box-shadow: 0 0 0 1px color-mix(in oklab, var(--foreground) 10%, transparent), 0 6px 20px -14px rgb(0 0 0 / .4); }
.dark .ws-side .ws-glass.ws-solid, .dark .ws-side .ws-group .ws-glass.ws-solid { background: color-mix(in oklab, white 7%, var(--background)); }
/* A group is mixed into the sheet it lies on, so it is darker than any sheet;
 * its name stands on a cap, and its projects are parted by a hairline. */
.ws-side { --ws-base: var(--ws-side, var(--sidebar, var(--background))); --ws-sheet: var(--ws-base); }
.ws-side .ws-set { --ws-soft: var(--foreground); --ws-base: color-mix(in oklab, var(--foreground) calc(4% * var(--ws-fill, 1)), var(--ws-sheet)); }
.ws-side .ws-group { --ws-base: color-mix(in oklab, var(--ws-soft) calc(13% * var(--ws-fill, 1)), var(--ws-sheet)); }
.dark .ws-side .ws-group { --ws-base: color-mix(in oklab, var(--ws-soft) calc(20% * var(--ws-fill, 1) - 11% * max(0, var(--ws-fill, 1) - 1)), var(--ws-sheet)); }
.ws-side :is(.ws-group, .ws-set), .dark .ws-side :is(.ws-group, .ws-set) { padding: 0 0 4px; background: var(--ws-base); box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--ws-soft) var(--ws-edge), transparent); }
.ws-side .ws-group { --ws-edge: 44%; } .ws-side .ws-set { --ws-edge: 16%; }
.ws-side .ws-group-head { --ws-chip-k: 9%; margin-bottom: 2px; border-radius: 16px 16px 0 0; background: color-mix(in oklab, var(--ws-soft) calc(var(--ws-edge) / 2 * min(1, var(--ws-fill, 1))), transparent); }
.dark .ws-side .ws-group-head { --ws-chip-k: 24%; }
.ws-side .ws-group-head button { color: var(--foreground); }
/* The name fills its cap, so do its light under the mouse and its focus ring. */
.ws-side .ws-group-head > button { height: 36px; border-radius: inherit; }
.ws-side .ws-group-head > .ws-active { height: 32px; width: calc(100% - 4px); margin: 2px; padding-inline: 10px; border-radius: 14px; }
.ws-side :is(.ws-group, .ws-set):has(> .ws-group-head:last-child) { padding-bottom: 0; }
.ws-side .ws-group-head:last-child { margin-bottom: 0; border-radius: 16px; }
.ws-side :is(.ws-group, .ws-set) > input { width: calc(100% - 8px); margin: 4px; }
.ws-side :is(.ws-group, .ws-set) [data-project] + [data-project] { margin-top: 4px; padding-top: 4px; border-top: 1px solid color-mix(in oklab, var(--ws-soft) calc(var(--ws-edge) * .6), transparent); }
.ws-field { background: var(--background); box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--foreground) 11%, transparent); }
.dark .ws-field { background: color-mix(in oklab, white 6%, transparent); }
/* What is open is a sheet with an edge in the project's colour; in the dark it
 * is the plate under it, lit. */
.ws-active { background: var(--background); box-shadow: 0 0 0 1px color-mix(in oklab, var(--ws-tint, var(--foreground)) 45%, transparent), 0 1px 3px rgb(0 0 0 / .1); }
.dark .ws-active { background: color-mix(in oklab, white 13%, var(--ws-base, var(--background))); box-shadow: 0 0 0 1px color-mix(in oklab, white 22%, transparent); }
/* The buttons that come up on a line lie on the line's own colour. */
.ws-side .ws-closer { background: color-mix(in srgb, var(--foreground) 5%, var(--ws-base)); }
.ws-side .ws-active .ws-closer, .ws-side .ws-active ~ .ws-closer { background: var(--background); }
.dark .ws-side .ws-active .ws-closer, .dark .ws-side .ws-active ~ .ws-closer { background: color-mix(in oklab, white 13%, var(--ws-base)); }`;

const MATERIAL = `
.ws-set { background: color-mix(in oklab, var(--background) calc(35% * var(--ws-fill, 1)), transparent); box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--foreground) 22%, transparent); }
.ws-loose { width: fit-content; height: 26px; margin-bottom: 6px; padding-inline: 8px; border-radius: 8px; background: color-mix(in oklab, var(--background) 74%, transparent); }
.dark .ws-loose { background: color-mix(in oklab, color-mix(in oklab, white 10%, var(--background)) 80%, transparent); }
.ws-field { background: color-mix(in oklab, var(--background) 74%, transparent); box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--foreground) 9%, transparent); }
.dark .ws-field { background: color-mix(in oklab, color-mix(in oklab, white 10%, var(--background)) 80%, transparent); }
/* The brighter the panel, the more solid its cards: small print stays readable
 * at any setting. */
.ws-glass {
  --ws-hold: max(0, var(--ws-panel-k, 1) - 1);
  background: color-mix(in oklab, var(--background) calc(57% + 5% * min(1, var(--ws-fill, 1)) + 28% * max(0, var(--ws-fill, 1) - 1) + 34% * var(--ws-hold)), transparent);
  box-shadow:
    inset 0 0 0 1px color-mix(in oklab, white 45%, transparent),
    inset 0 1px 0 color-mix(in oklab, white 75%, transparent),
    0 1px 2px rgb(0 0 0 / .05), 0 6px 18px -8px rgb(0 0 0 / .16);
}
.dark .ws-glass {
  background: color-mix(in oklab, color-mix(in oklab, white 9%, var(--background)) calc(62% + 18% * var(--ws-fill, 1) + 20% * var(--ws-hold)), transparent);
  box-shadow:
    inset 0 0 0 1px color-mix(in oklab, white 9%, transparent),
    inset 0 1px 0 color-mix(in oklab, white 14%, transparent),
    0 8px 20px -10px rgb(0 0 0 / .5);
}
/* The list scrolls under this bar: the blur keeps its text from showing. */
.ws-glass.ws-bar { background: color-mix(in oklab, var(--background) 74%, transparent); backdrop-filter: blur(22px) saturate(1.4); }
.dark .ws-glass.ws-bar { background: color-mix(in oklab, color-mix(in oklab, white 10%, var(--background)) 80%, transparent); }
/* The cards are white already: what is open takes the project's colour. */
.ws-active { background: color-mix(in oklab, var(--ws-tint, var(--foreground)) 13%, var(--background)); box-shadow: 0 0 0 1px color-mix(in oklab, var(--ws-tint, var(--foreground)) 45%, transparent); }
.dark .ws-active { background: color-mix(in oklab, white 18%, var(--background)); box-shadow: 0 0 0 1px color-mix(in oklab, white 24%, transparent); }`;

/** macOS "Reduce transparency": the cards turn solid with the window. */
const SOLID = `
@media (prefers-reduced-transparency: reduce) {
  .ws-group { --ws-fill: 1; }
  .ws-glass, .ws-glass.ws-bar, .ws-group .ws-glass { background: var(--background); backdrop-filter: none; }
  .dark .ws-glass, .dark .ws-glass.ws-bar, .dark .ws-group .ws-glass { background: color-mix(in oklab, white 7%, var(--background)); }
}`;

/** An open list lies over the chats, so it is never see-through. */
const MENU = `
/* A new version of the plugin, in bb's menu of settings: the line stays in
 * sight however long the list of plugins is. */
[data-ws-update] [data-sidebar="content"] a[href="/settings/plugins/workspace-ui"] { position: sticky; bottom: 4px; z-index: 1; background: #141c33 !important; color: #fff !important; font-weight: 600; box-shadow: 0 0 0 1px rgb(255 210 87 / .35); }
[data-ws-update] [data-sidebar="content"] a[href="/settings/plugins/workspace-ui"]:hover { background: #1d2848 !important; }
[data-ws-update] [data-sidebar="content"] a[href="/settings/plugins/workspace-ui"]::after { content: var(--ws-update); margin: 0 6px 0 auto; padding: 1px 6px; border-radius: 6px; background: #ffd257; color: #2c2000; font-size: 12px; font-variant-numeric: tabular-nums; }
.ws-menu { background: var(--background); box-shadow: 0 0 0 1px color-mix(in oklab, var(--foreground) 12%, transparent), 0 16px 40px -12px rgb(0 0 0 / .35); }
/* A press is felt; what opens on request slides in, everything else is instant. */
.ws-press { transition: transform 100ms ease-out, opacity 100ms ease-out; }
.ws-press:active:not(:disabled) { transform: scale(.96); }
.ws-progress { appearance: none; border: 0; overflow: hidden; border-radius: 99px; background: color-mix(in oklab, var(--foreground) 14%, transparent); }
.ws-progress::-webkit-progress-bar { background: transparent; }
.ws-progress::-webkit-progress-value { background: var(--foreground); border-radius: 99px; transition: width 400ms ease-out; }
.ws-menu, .ws-pop { transform-origin: top; transition: opacity 150ms cubic-bezier(.23, 1, .32, 1), transform 150ms cubic-bezier(.23, 1, .32, 1); }
@starting-style { .ws-menu, .ws-pop { opacity: 0; transform: translateY(-4px) scale(.98); } }
@media (prefers-reduced-motion: reduce) { .ws-press, .ws-menu, .ws-pop { transition: none; transform: none !important; } }
/* The card's own shadow would swallow the focus ring. */
.ws-glass:focus-visible { outline: 2px solid var(--ring); outline-offset: -2px; }
/* The controls must read whatever they are set to. */
.ws-glass.ws-solid { background: var(--background); }
.dark .ws-glass.ws-solid { background: color-mix(in oklab, white 7%, var(--background)); }
/* An emoji lies on a chip of its own: a dark one would drown in a dark plate. */
.dark { --ws-chip: color-mix(in oklab, white 34%, var(--background)); }
/* A group of projects stands out by its whole plate, not by its icon alone. */
.ws-group { --ws-soft: oklch(from var(--ws-group) .62 max(c, .13) h); --ws-body: calc(40% + 60% * var(--ws-fill, 1)); background: color-mix(in oklab, color-mix(in oklab, var(--ws-soft) calc(21% * max(1, var(--ws-fill, 1))), var(--background)) var(--ws-body), transparent); box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--ws-soft) 46%, transparent); }
.dark .ws-group { background: color-mix(in oklab, color-mix(in oklab, var(--ws-soft) calc(24% + 10% * max(0, var(--ws-fill, 1) - 1)), var(--background)) var(--ws-body), transparent); }
/* Cards on a coloured plate are solid, and their small print is not faded. */
.ws-group .ws-glass { background: color-mix(in oklab, var(--background) calc(50% + 42% * var(--ws-fill, 1)), transparent); }
.dark .ws-group .ws-glass { background: color-mix(in oklab, color-mix(in oklab, white 8%, var(--background)) calc(50% + 50% * var(--ws-fill, 1)), transparent); }
.ws-group :is([class*="text-foreground/7"], [class*="text-foreground/8"]) { color: color-mix(in oklab, var(--foreground) 92%, transparent); }
/* One plate is enough: columns of a coloured group lie straight on it. */
.ws-group .ws-lane, .dark .ws-group .ws-lane { background: none; box-shadow: none; }
/* The board: a lane in the project's colour, cards that lie on it. */
.ws-lane { background: color-mix(in oklab, var(--ws-lane) 7%, color-mix(in oklab, var(--background) 80%, transparent)); box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--ws-lane) 14%, transparent); }
.dark .ws-lane { background: color-mix(in oklab, var(--ws-lane) 10%, color-mix(in oklab, var(--background) 82%, transparent)); }
.ws-card { background: var(--background); box-shadow: 0 0 0 1px color-mix(in oklab, var(--foreground) 7%, transparent), 0 1px 2px rgb(0 0 0 / .05); transition: box-shadow 140ms ease-out; }
.dark .ws-card { background: color-mix(in oklab, white 8%, var(--background)); }
button.ws-card:hover { box-shadow: 0 0 0 1px color-mix(in oklab, var(--ws-lane) 40%, transparent), 0 6px 16px -8px rgb(0 0 0 / .25); }
button.ws-card-on, button.ws-card-on:hover { box-shadow: 0 0 0 2px var(--ws-lane); }
button.ws-card:focus-visible { outline: 2px solid var(--ring); outline-offset: 1px; }
.ws-pane { background: var(--background); box-shadow: 0 0 0 1px color-mix(in oklab, var(--foreground) 10%, transparent), 0 18px 44px -20px rgb(0 0 0 / .35); }
main[data-sidebar="inset"] .ws-pane .shrink-0.bg-background:has([data-promptbox]) { background: var(--background); border-radius: 0; }
main[data-sidebar="inset"] .ws-pane [data-overflow-fade="above"].to-background { background: linear-gradient(transparent, var(--background)); }
/* The start page grows for the dashboard; the composer keeps its own width. */
main [data-testid="root-compose-compact-home"]:has(.ws-dash) { max-width: 1080px; }
main [data-testid="root-compose-compact-home"]:has(.ws-dash) > :not([data-testid="plugin-homepage-sections"]), main [data-testid="plugin-homepage-sections"]:has(.ws-dash) > :not(:has(.ws-dash)) { width: 100%; max-width: 784px; margin-inline: auto; }
/* The card in the corner: always solid, with a night sky on top in both themes. */
.ws-corner { background: var(--background); box-shadow: 0 0 0 1px color-mix(in oklab, var(--foreground) 12%, transparent), 0 24px 60px -18px rgb(0 0 0 / .45); transform-origin: bottom right; transition: opacity 260ms cubic-bezier(.16, 1, .3, 1), transform 260ms cubic-bezier(.16, 1, .3, 1); }
.dark .ws-corner { background: color-mix(in oklab, white 9%, var(--background)); }
/* Over a chat the card stands above the composer and all that lies on it, or
 * in the very corner of a window with room for it beside the composer. bb's own
 * short messages come up in the same corner, and it makes room. */
main [data-scroll-footer] { anchor-name: --ws-foot; }
main [data-page-scroll-viewport] { anchor-name: --ws-page; }
main [data-scroll-footer] [data-promptbox] { anchor-name: --ws-box; }
.ws-spot { --ws-beside: (anchor-size(--ws-page width, 0px) - anchor-size(--ws-box width, 0px)) / 2; bottom: min(max(calc(anchor(--ws-page bottom, 0px) + 16px + clamp(0px, (372px - var(--ws-beside)) * 999, anchor-size(--ws-foot height, 4px) - 4px)), var(--ws-least, 0px)), calc(100% - var(--ws-room, 19rem))); transition: bottom 260ms cubic-bezier(.16, 1, .3, 1); }
body:has([data-sonner-toast]:not([data-removed="true"])) .ws-spot { --ws-least: 128px; }
@media (max-height: 640px) { .ws-spot { --ws-room: 16rem; } .ws-corner .ws-sky { height: 4rem; } }
@starting-style { .ws-corner { opacity: 0; transform: translateY(14px); } }
.ws-sky { background: #141c33; }
.ws-call { box-shadow: 0 0 0 1px rgb(255 210 87 / .35), 0 8px 24px -14px rgb(0 0 0 / .6); }
.ws-call:hover { background: #1d2848; }
.ws-dust { fill: #aebbe0; opacity: .55; }
.ws-line, .ws-link { fill: none; stroke: #7f8fbf; stroke-width: 1.2; }
.ws-line { stroke-dasharray: 1; animation: ws-draw 900ms cubic-bezier(.65, 0, .35, 1) backwards; }
.ws-link { stroke-dasharray: 3 5; }
.ws-link-on { stroke: #ffd257; stroke-dasharray: none; }
.ws-lamp { animation: ws-rise 420ms ease-out backwards; }
.ws-last { fill: #f5b301; fill-opacity: 0; stroke: #ffd257; stroke-width: 1.4; stroke-linejoin: round; transition: fill-opacity 180ms ease-out; }
.ws-last-on, .ws-corner:has(.ws-light:is(:hover, :focus-visible)) .ws-last, .ws-glass:has(.ws-light:is(:hover, :focus-visible)) .ws-last { fill-opacity: 1; }
.ws-last-on { animation: ws-light 420ms cubic-bezier(.16, 1, .3, 1); }
.ws-ray { stroke: #ffd257; stroke-width: 1.6; stroke-linecap: round; animation: ws-rise 500ms ease-out 160ms backwards; }
.ws-tail { fill: none; stroke-width: 1.4; stroke-linecap: round; opacity: .8; }
.ws-comet { animation: ws-fly 900ms cubic-bezier(.16, 1, .3, 1) backwards; }
@keyframes ws-draw { from { stroke-dashoffset: 1; } }
@keyframes ws-rise { from { opacity: 0; } }
@keyframes ws-light { from { transform: scale(.4); } }
@keyframes ws-fly { from { opacity: 0; transform: translate(-90px, 42px); } }
@media (prefers-reduced-motion: reduce) { .ws-corner, .ws-spot { transition: none; } .ws-line, .ws-lamp, .ws-last-on, .ws-ray, .ws-comet { animation: none; } }
.ws-range { appearance: none; height: 18px; background: transparent; border-radius: 99px; }
.ws-range::-webkit-slider-runnable-track { height: 6px; border-radius: 99px; background: linear-gradient(90deg, var(--foreground) var(--at), color-mix(in oklab, var(--foreground) 20%, transparent) var(--at)); }
.ws-range::-webkit-slider-thumb { appearance: none; width: 18px; height: 18px; margin-top: -6px; border-radius: 99px; background: var(--background); border: 2px solid var(--foreground); }
/* An agent's role: its own hue, equally dark for every role. */
.ws-role { color: oklch(.47 calc(.13 * var(--ws-c)) var(--ws-h)); }
.ws-role-plate { background: oklch(.62 calc(.13 * var(--ws-c)) var(--ws-h) / .14); }
.dark .ws-role { color: oklch(.83 calc(.1 * var(--ws-c)) var(--ws-h)); }
.dark .ws-role-plate { background: oklch(.7 calc(.12 * var(--ws-c)) var(--ws-h) / .2); }
/* The agents above the message field: the same sheet as the field itself. bb's
 * own card with the same agents steps aside only while ours is there. */
.ws-team { background: var(--background); box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--foreground) 11%, transparent); }
.dark .ws-team { background: color-mix(in oklab, white 5%, var(--background)); box-shadow: inset 0 0 0 1px color-mix(in oklab, white 11%, transparent); }
.ws-unread { background: var(--foreground); color: var(--background); box-shadow: 0 1px 2px rgb(0 0 0 / .12), 0 6px 16px rgb(0 0 0 / .16); }
.ws-unread:hover { background: color-mix(in oklab, var(--foreground) 86%, var(--background)); }
[data-app-composer]:has(.ws-team) ${CHILDREN_CARD} { display: none; }
.ws-closer { background: color-mix(in oklab, var(--foreground) 5%, var(--background)); }
.dark .ws-closer { background: color-mix(in oklab, white 13%, var(--background)); }
/* On a group's cap the button has no plate: the name makes room for it. */
.ws-group-head .ws-closer, .dark .ws-group-head .ws-closer { background: none !important; }
.ws-group-head:is(:hover, :has(> .ws-closer:focus-within), :has(> .ws-closer [aria-expanded="true"])) > button { padding-right: 40px; }
.ws-group-head:is(:hover, :has(> .ws-closer:focus-within), :has(> .ws-closer [aria-expanded="true"])) > button > :last-child { opacity: 0; }
/* Tabs of one project stand on one strip in a light shade of its colour; the
 * open one is a sheet on it. The buttons fade in over the end of the title. */
.ws-tabs { --ws-shade: 16%; }
.dark .ws-tabs { --ws-shade: 30%; }
.ws-cell { --ws-cell: color-mix(in oklab, var(--ws-p) var(--ws-shade), var(--background)); --ws-tab: var(--background); --ws-ring: color-mix(in oklab, var(--ws-p) 50%, transparent); position: relative; background: var(--ws-cell); }
.dark .ws-cell { --ws-tab: color-mix(in oklab, white 11%, var(--ws-cell)); --ws-ring: color-mix(in oklab, white 26%, transparent); }
/* On a coloured strip an agent's picture lies on a chip of its own. */
.ws-cell .ws-role-plate { background: color-mix(in oklab, oklch(.62 calc(.13 * var(--ws-c)) var(--ws-h)) 8%, var(--background)); }
.dark .ws-cell .ws-role-plate { background: color-mix(in oklab, oklch(.7 calc(.12 * var(--ws-c)) var(--ws-h)) 20%, var(--background)); }
.ws-cell-next::before { content: ""; position: absolute; left: 2px; top: 9px; bottom: 9px; width: 1px; background: color-mix(in oklab, var(--ws-p) 40%, var(--background)); }
.ws-tab-open { background: var(--ws-tab); box-shadow: 0 0 0 1px var(--ws-ring), 0 1px 3px rgb(0 0 0 / .12); }
.ws-dot { box-shadow: 0 0 0 1.5px var(--ws-cell, var(--background)); }
.ws-tab-tools { --ws-under: color-mix(in oklab, var(--foreground) 5%, var(--ws-cell)); background: linear-gradient(90deg, transparent, var(--ws-under) 18px); }
.ws-tab-tools-open { --ws-under: var(--ws-tab); }
.dark .ws-menu { background: color-mix(in oklab, white 7%, var(--background)); }`;

/** bb's model menu. Its row of reasoning levels is cut for short English words
 * and slides out of the box in other languages; here it wraps into a grid. */
const LEVELS = '[data-bb-portaled-overlay][role="dialog"] [role="radiogroup"].flex.justify-center';
const PICKER = `
[data-bb-portaled-overlay][role="dialog"]:has([role="listbox"]) { border-radius: 14px; width: 304px; max-width: calc(100vw - 16px); box-shadow: 0 18px 44px -14px rgb(0 0 0 / .38); }
${LEVELS} { display: grid; grid-template-columns: repeat(auto-fit, minmax(84px, 1fr)); align-items: stretch; gap: 4px; }
${LEVELS} > [role="radio"] { width: auto; min-width: 0; height: auto; min-height: 30px; padding: 5px 6px; border-radius: 8px; font-size: 12px; line-height: 1.2; white-space: normal; text-wrap: balance; background: color-mix(in oklab, var(--foreground) 5%, transparent); color: var(--foreground); }
${LEVELS} > [role="radio"]:hover { background: color-mix(in oklab, var(--foreground) 10%, transparent); }
${LEVELS} > [role="radio"][aria-checked="true"] { background: var(--foreground); color: var(--background); font-weight: 600; }
[data-bb-portaled-overlay][role="dialog"] [role="listbox"] > [role="option"] { min-height: 30px; border-radius: 8px; }
[data-bb-portaled-overlay][role="dialog"] [role="listbox"] > [role="option"][aria-selected="true"] { font-weight: 600; }`;

export function useGlass(material: Material, tint: string) {
  useEffect(() => {
    const style = document.createElement("style");
    style.dataset.workspacesGlass = "";
    style.textContent = WORDS + MENU + (material === "glass" ? WINDOW + MATERIAL + SOLID : material === "air" ? FLAT + AIR : FLAT) + PICKER + READING;
    document.head.append(style);
    document.documentElement.dataset.wsMaterial = material;
    return () => {
      style.remove();
      delete document.documentElement.dataset.wsMaterial;
    };
  }, [material]);
  useEffect(() => {
    document.documentElement.style.setProperty("--ws-tint", tint);
    return () => {
      document.documentElement.style.removeProperty("--ws-tint");
    };
  }, [tint]);
}
