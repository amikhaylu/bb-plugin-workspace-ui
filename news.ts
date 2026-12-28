/** What a new version brings, said once after the update. Written anew for
 * every release that has something to show: test/corner.test.tsx compares the
 * number with package.json. */
export const NEWS = {
  version: "1.4.0",
  points: [
    ["MessageSquare", "Ответ чата больше не теряется: он остаётся на месте, даже если посреди него закончил агент"],
    ["Layers", "Вкладки собраны по проектам: главный чат с короной, а его агенты рядом маленькими значками"],
    ["Plus", "Новый проект создаётся прямо здесь: плюс у слова «Проекты». Первое сообщение уйдёт в него, а не в «Личное»"],
  ],
} as const;
