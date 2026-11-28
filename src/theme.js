import { createContext, useContext } from 'react';
import { makeStyles } from './styles';

const light = {
  bg: '#F5F7F3', surface: '#FFFFFF', ink: '#17251D', muted: '#738077', green: '#256044', softGreen: '#E5F1E7', line: '#E2E9E2', gold: '#D59635', cream: '#FFF4DD', red: '#B54B43',
  page: '#E1EAE1', canvas: '#F5F7F3', sheet: '#FFFFFF', tabBar: '#FFFFFFF5', scrim: '#13251D88', handle: '#D5DDD5', divider: '#EEF2EE', shadow: '#102D1C',
  onAccent: '#FFFFFF', onAccentMuted: '#CFE3D3', onAccentSoft: '#D5E6D8', heroSurface: '#FFFFFF', greenLine: '#9DC8A5', body: '#68766D',
  mark: '#F6DC9A', avatar: '#E7CFB9', avatarInk: '#765C47', pinLine: '#E8C98F', pinInk: '#8A5F14', pinInkOn: '#7A5410', starOff: '#ACB7AF',
  tagWork: '#CFE6F8', tagIdeas: '#F3D8E8', tagLearning: '#F8E5B7', about: '#E7F0E7', aboutInk: '#5C7061',
  switchTrack: '#D7DED8', switchTrackOn: '#A9CBB0', switchThumb: '#FFFFFF', warmSwitchTrackOn: '#E5C78D', warmSwitchThumb: '#A46A1C',
};
const palettes = { light, warm: { ...light, page: '#EFE3D3', canvas: '#FFF8EE' } };
// Styles are built once per palette, so a theme switch swaps references instead of rebuilding.
const themes = Object.fromEntries(Object.entries(palettes).map(([name, colors]) => [name, { colors, styles: makeStyles(colors) }]));
// Default is light, so anything outside the provider (AppErrorBoundary) looks as before.
const ThemeContext = createContext(themes.light);
const useTheme = () => useContext(ThemeContext);

const TAGS = ['Personal', 'Work', 'Ideas', 'Learning'];
const PICK = 'Pick date & time';
const REMINDERS = ['No reminder', 'Later today', 'Tomorrow morning', 'Next week', PICK];

export { palettes, themes, ThemeContext, useTheme, TAGS, REMINDERS, PICK };
