import type { Tones } from './tones.ts';

export const GOLD: Tones = ['#5c1604', '#a83206', '#ee6a08', '#ffa81c', '#ffe45c', '#fffbd8', '#ffffff'];
export const PURPLE: Tones = ['#26043e', '#560c80', '#9420c4', '#d048f0', '#f59cff', '#ffe6ff', '#ffffff'];
export const GREEN: Tones = ['#04301c', '#0a6430', '#1cae48', '#56ec62', '#b4ffa0', '#f0ffe0', '#ffffff'];
export const ELECTRIC: Tones = ['#160a4a', '#3218a0', '#5a3cf0', '#8c7cff', '#7ee0ff', '#e0faff', '#ffffff'];
export const CYAN: Tones = ['#0a1550', '#1438c0', '#1f7cf0', '#38bcff', '#90eeff', '#e4fcff', '#ffffff'];
export const NEEDLE: Tones = ['#101a60', '#1a3cc0', '#2c62f0', '#4a9cff', '#9cd8ff', '#e8f6ff', '#ffffff'];
export const AMBER: Tones = ['#5c2404', '#b05408', '#f09018', '#ffc840', '#ffec90', '#fffbe0', '#ffffff'];
export const PLASMA: Tones = ['#4a0420', '#a00c24', '#f0341c', '#ff7a28', '#ffc060', '#fff0c8', '#ffffff'];
export const VIOLET: Tones = ['#1c0c5c', '#3c20b0', '#6440f0', '#9474ff', '#c8b4ff', '#f0eaff', '#ffffff'];
export const PINK: Tones = ['#5c0a3c', '#a01c6c', '#ff5fb4', '#ff8fd0', '#ffb0e0', '#fff0fa', '#ffffff'];

export const LEVEL_TONES: readonly Tones[] = [NEEDLE, CYAN, AMBER, PLASMA];
export const HEAT_TONES: readonly Tones[] = [CYAN, AMBER, PLASMA, VIOLET];
export const SPARK_TONES: readonly Tones[] = [...HEAT_TONES, GREEN, PINK];
