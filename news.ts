/** What a new version brings, said once after the update. Written anew for
 * every release that has something to show: test/corner.test.tsx compares the
 * number with package.json. */
export const NEWS = {
  version: "1.3.0",
  points: [
    ["File", "Слева вверху переключатель «Чаты / Файлы»: рядом с чатом видны все его файлы, как в редакторе кода"],
    ["MessageSquare", "Сообщение чата больше не пропадает с экрана, когда заканчивает агент: оно ждёт, пока вы его прочитаете"],
    ["Plug02", "На странице «Коннекторы» сервис подключается сразу для всех агентов, со входом и выключателем"],
    ["Zap", "Скиллы и готовые агенты ставятся везде, для группы или для одного проекта: страница «Скиллы» в меню слева"],
  ],
} as const;
