/** What a new version brings, said once after the update. Written anew for
 * every release that has something to show: test/corner.test.tsx compares the
 * number with package.json. */
export const NEWS = {
  version: "1.3.0",
  points: [
    ["Plug02", "Скиллы и коннекторы теперь в меню слева, рядом с агентами и результатами"],
    ["MessageSquare", "На странице «Коннекторы» видно, какие сервисы есть у агентов; нажмите на сервис, и начнётся чат с ним"],
    ["Download", "О новой версии плагин скажет карточкой внизу справа, даже поверх чата"],
    ["Check", "Подсказка в поле ввода больше не появляется в пустых строках"],
  ],
} as const;
