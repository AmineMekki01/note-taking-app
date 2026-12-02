import { createContext, useContext } from 'react';
import { makeStyles } from './styles';

const light = {
  bg: '#F5F7F3', surface: '#FFFFFF', ink: '#17251D', muted: '#738077', green: '#256044', softGreen: '#E5F1E7', line: '#E2E9E2', gold: '#D59635', cream: '#FFF4DD', red: '#B54B43',
  page: '#E1EAE1', canvas: '#F5F7F3', sheet: '#FFFFFF', tabBar: '#FFFFFFF5', scrim: '#13251D88', handle: '#D5DDD5', divider: '#EEF2EE', shadow: '#102D1C',
  onAccent: '#FFFFFF', onAccentMuted: '#CFE3D3', onAccentSoft: '#D5E6D8', heroSurface: '#FFFFFF', greenLine: '#9DC8A5', body: '#68766D',
  mark: '#F6DC9A', avatar: '#E7CFB9', avatarInk: '#765C47', pinLine: '#E8C98F', pinInk: '#8A5F14', pinInkOn: '#7A5410', starOff: '#ACB7AF',
  tagWork: '#CFE6F8', tagIdeas: '#F3D8E8', tagLearning: '#F8E5B7', tagOrange: '#FADBC8', tagPurple: '#E2DAF6', tagTeal: '#CDEDE8', tagGrey: '#E3E6E4', about: '#E7F0E7', aboutInk: '#5C7061',
  switchTrack: '#D7DED8', switchTrackOn: '#A9CBB0', switchThumb: '#FFFFFF',
};
const dark = {
  bg: '#1A221D', surface: '#1C2520', ink: '#E8EEE9', muted: '#9BA8A0', green: '#7CC79E', softGreen: '#24362B', line: '#2E3A33', gold: '#C9913A', cream: '#3A2F1C', red: '#F0938A',
  page: '#0B0F0D', canvas: '#121815', sheet: '#1C2520', tabBar: '#1C2520F5', scrim: '#000000AA', handle: '#3A4740', divider: '#26302A', shadow: '#000000',
  onAccent: '#0E1A13', onAccentMuted: '#1F4A33', onAccentSoft: '#1A3A28', heroSurface: '#0E1A13', greenLine: '#3F6B51', body: '#AEBAB2',
  mark: '#6B5418', avatar: '#4A3A2C', avatarInk: '#E9CFB6', pinLine: '#6B5428', pinInk: '#E3B86A', pinInkOn: '#F0C878', starOff: '#6E7A72',
  tagWork: '#1F3A52', tagIdeas: '#4A2A3E', tagLearning: '#4A3C17', tagOrange: '#4D2E1F', tagPurple: '#352D4D', tagTeal: '#173F3A', tagGrey: '#343B37', about: '#1E2B23', aboutInk: '#B4C2B8',
  switchTrack: '#3A4740', switchTrackOn: '#3F6B51', switchThumb: '#E8EEE9',
};
const palettes = { light, dark, warm: { ...light, page: '#EFE3D3', canvas: '#FFF8EE' } };
// Styles are built once per palette, so a theme switch swaps references instead of rebuilding.
const themes = Object.fromEntries(Object.entries(palettes).map(([name, colors]) => [name, { colors, styles: makeStyles(colors), scheme: name === 'dark' ? 'dark' : 'light' }]));
// Default is light, so anything outside the provider (AppErrorBoundary) looks as before.
const ThemeContext = createContext(themes.light);
const useTheme = () => useContext(ThemeContext);
// Saved appearance values, in picker order. System follows the OS: dark → dark, anything else → light.
const APPEARANCES = ['System', 'Light', 'Dark', 'Warm'];
const themeFor = (appearance, scheme) => themes[appearance === 'System' ? (scheme === 'dark' ? 'dark' : 'light') : appearance.toLowerCase()];

const PICK = 'Pick date & time';
const REMINDERS = ['No reminder', 'Later today', 'Tomorrow morning', 'Next week', PICK];

export { palettes, themes, ThemeContext, useTheme, APPEARANCES, themeFor, REMINDERS, PICK };
