/** What a new version brings, said once after the update. Written anew for
 * every release that has something to show: test/corner.test.tsx compares the
 * number with package.json. */
export const NEWS = {
  version: "1.5.0",
  points: [
    ["SlidersHorizontal", "Прозрачность теперь настраивается: ползунок в «Виде окна» делает группы плотными, лёгкими или оставляет один контур"],
    ["Layers", "Группы проектов стали заметнее: у каждой своя шапка, цвет и край, в светлой и тёмной теме"],
  ],
} as const;
