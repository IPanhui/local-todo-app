import { ListThemeId } from '../types/todo';

export interface ThemeConfig {
  id: ListThemeId;
  name: string;
  accent: string;
  accentDark: string;
  headerBg: string;
  pageBg: string;
  pageBgDark: string;
  headerText: string;
  isScenic?: boolean;
  scenicGradient?: string;
  swatchColor: string;
}

export const LIST_THEMES: Record<ListThemeId, ThemeConfig> = {
  blue: {
    id: 'blue',
    name: '经典蓝',
    accent: '#2564cf',
    accentDark: '#78a5f2',
    headerBg: 'linear-gradient(135deg, #2564cf 0%, #3b78e7 100%)',
    pageBg: '#faf9f8',
    pageBgDark: '#1b1a19',
    headerText: '#ffffff',
    swatchColor: '#2564cf',
  },
  purple: {
    id: 'purple',
    name: '薰衣草紫',
    accent: '#7653b8',
    accentDark: '#b39ddb',
    headerBg: 'linear-gradient(135deg, #6b47b8 0%, #8a64d6 100%)',
    pageBg: '#f9f7fc',
    pageBgDark: '#1b1a19',
    headerText: '#ffffff',
    swatchColor: '#7653b8',
  },
  pink: {
    id: 'pink',
    name: '樱花粉',
    accent: '#c239b3',
    accentDark: '#e688dc',
    headerBg: 'linear-gradient(135deg, #b83280 0%, #d6579e 100%)',
    pageBg: '#fcf7fa',
    pageBgDark: '#1b1a19',
    headerText: '#ffffff',
    swatchColor: '#c239b3',
  },
  red: {
    id: 'red',
    name: '朱砂红',
    accent: '#c4314b',
    accentDark: '#f1707b',
    headerBg: 'linear-gradient(135deg, #b82b44 0%, #d94a63 100%)',
    pageBg: '#fcf7f8',
    pageBgDark: '#1b1a19',
    headerText: '#ffffff',
    swatchColor: '#c4314b',
  },
  green: {
    id: 'green',
    name: '翡翠绿',
    accent: '#107c41',
    accentDark: '#6ccb94',
    headerBg: 'linear-gradient(135deg, #0e703a 0%, #249657 100%)',
    pageBg: '#f6fbf8',
    pageBgDark: '#1b1a19',
    headerText: '#ffffff',
    swatchColor: '#107c41',
  },
  teal: {
    id: 'teal',
    name: '湖水青',
    accent: '#038387',
    accentDark: '#5ec5c9',
    headerBg: 'linear-gradient(135deg, #037579 0%, #169ca0 100%)',
    pageBg: '#f6fbfb',
    pageBgDark: '#1b1a19',
    headerText: '#ffffff',
    swatchColor: '#038387',
  },
  sky: {
    id: 'sky',
    name: '晴空蓝',
    accent: '#0078d4',
    accentDark: '#6cb8f6',
    headerBg: 'linear-gradient(160deg, #4b8fe2 0%, #6eb5f7 55%, #a1d2ff 100%)',
    pageBg: 'linear-gradient(180deg, #eaf3fc 0%, #f5f9fd 100%)',
    pageBgDark: '#1b1a19',
    headerText: '#ffffff',
    isScenic: true,
    swatchColor: '#5ea4ef',
  },
  sunset: {
    id: 'sunset',
    name: '晚霞山峦',
    accent: '#c24d38',
    accentDark: '#f2957b',
    headerBg: 'linear-gradient(135deg, #623b68 0%, #b44e5e 52%, #e68a63 100%)',
    pageBg: 'linear-gradient(180deg, #f9ecea 0%, #fcf6f5 100%)',
    pageBgDark: '#1b1a19',
    headerText: '#ffffff',
    isScenic: true,
    swatchColor: '#cf685f',
  },
  forest: {
    id: 'forest',
    name: '晨雾森林',
    accent: '#236b52',
    accentDark: '#69c4a1',
    headerBg: 'linear-gradient(135deg, #1b4d3e 0%, #2e765e 55%, #519c7e 100%)',
    pageBg: 'linear-gradient(180deg, #ebf4f0 0%, #f5faf8 100%)',
    pageBgDark: '#1b1a19',
    headerText: '#ffffff',
    isScenic: true,
    swatchColor: '#2e765e',
  },
  ocean: {
    id: 'ocean',
    name: '深海静谧',
    accent: '#185c8a',
    accentDark: '#6ab6e8',
    headerBg: 'linear-gradient(135deg, #123c69 0%, #1e6091 55%, #348aa7 100%)',
    pageBg: 'linear-gradient(180deg, #e8f1f8 0%, #f4f8fc 100%)',
    pageBgDark: '#1b1a19',
    headerText: '#ffffff',
    isScenic: true,
    swatchColor: '#1e6091',
  },
  night: {
    id: 'night',
    name: '星空极光',
    accent: '#3e54ac',
    accentDark: '#8fa4ff',
    headerBg: 'linear-gradient(135deg, #1a1f3c 0%, #2f3b69 55%, #4b5fa3 100%)',
    pageBg: 'linear-gradient(180deg, #eceff8 0%, #f5f7fc 100%)',
    pageBgDark: '#1b1a19',
    headerText: '#ffffff',
    isScenic: true,
    swatchColor: '#2f3b69',
  },
};

export const CATEGORY_STYLES: Record<
  'blue' | 'green' | 'orange' | 'purple' | 'red' | 'yellow',
  { label: string; bg: string; text: string; dot: string; darkBg: string; darkText: string }
> = {
  blue: { label: '蓝色类别', bg: '#e1effa', text: '#005a9e', dot: '#0078d4', darkBg: '#1b3650', darkText: '#7cc4fa' },
  green: { label: '绿色类别', bg: '#dff6dd', text: '#107c10', dot: '#107c10', darkBg: '#1b3a24', darkText: '#7cd68b' },
  orange: { label: '橙色类别', bg: '#fff1e0', text: '#ca5010', dot: '#f7630c', darkBg: '#462b19', darkText: '#ffb380' },
  purple: { label: '紫色类别', bg: '#f0e6ff', text: '#744da9', dot: '#8764b8', darkBg: '#342648', darkText: '#c8b0f0' },
  red: { label: '红色类别', bg: '#fde7e9', text: '#c50f1f', dot: '#d13438', darkBg: '#4a1d22', darkText: '#f4878f' },
  yellow: { label: '黄色类别', bg: '#fff8d6', text: '#8a6d00', dot: '#eab308', darkBg: '#3d3312', darkText: '#f7d96d' },
};
