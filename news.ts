/** What a new version brings, said once after the update. Written anew for
 * every release that has something to show: test/corner.test.tsx compares the
 * number with package.json. */
export const NEWS = {
  version: "1.2.0",
  points: [
    ["MessageSquare", "Весь bb на вашем языке: 13 готовых, любой другой переведёт модель"],
    ["Folder02", "Результаты всех проектов сразу, отдельно картинки, видео и документы"],
    ["Bot", "У каждого агента в команде видно, на какой модели он работает"],
    ["Download", "О новой версии плагин теперь скажет сам, и обновить его можно прямо отсюда"],
  ],
} as const;
