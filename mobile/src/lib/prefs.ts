// Тема: з 19.12 одна — світла (білий фон + темні блоки, рішення Саші). Перемикача більше нема:
// при старті примусово ставимо світлий стиль, щоб системні частини iOS (вкладки, аркуші, календар) теж були світлі.
import { Appearance } from 'react-native';

export async function loadThemePref() {
  Appearance.setColorScheme('light');
}
