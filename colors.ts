/** Project colours, stored by index, so new ones go at the end only. Each
 * carries white letters at 4.5:1. */
export const PALETTE: readonly [string, string][] = [
  ["#5457e5", "Индиго"], ["#0b7a78", "Бирюзовый"], ["#b4530a", "Оранжевый"], ["#c02b86", "Розовый"],
  ["#2563eb", "Синий"], ["#3b7a28", "Зелёный"], ["#9333ea", "Фиолетовый"], ["#c93636", "Красный"],
  ["#5b2a86", "Слива"], ["#0e7490", "Морской"], ["#92620a", "Горчичный"], ["#be123c", "Малиновый"],
  ["#1e40af", "Тёмно-синий"], ["#55701c", "Оливковый"], ["#7c4a21", "Коричневый"], ["#4b5b70", "Серый"],
];
export const COLORS = PALETTE.map(([color]) => color);
