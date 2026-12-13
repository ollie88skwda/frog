// Fern system, ported from apps/web/src/styles/theme.css ([data-theme=green] day/night roles).
export type Palette = {
  bg: string; subtle: string; surface: string; hover: string; active: string; scrim: string;
  text: string; text2: string; disabled: string; link: string;
  field: string; focus: string; border: string;
  accent: string; onAccent: string; accentSoft: string; accentSelected: string; accentText: string;
  action: string; onAction: string; secondary: string; onSecondary: string;
  danger: string; dangerSoft: string; onDanger: string;
  success: string; successSoft: string; attn: string; attnSoft: string;
  chart: string[]; chartMark: string; chartTick: string;
};

export const day: Palette = {
  bg: "#fcf9f4", subtle: "#f7f1e8", surface: "#fffefb", hover: "#ece5da", active: "#e6dfd4", scrim: "rgba(33,24,22,0.32)",
  text: "#211816", text2: "#5d4f4a", disabled: "#786c63", link: "#386134",
  field: "#8a8276", focus: "#251d1a", border: "#dcd7ce",
  accent: "#afcfab", onAccent: "#211816", accentSoft: "#e0f1de", accentSelected: "#d0e5cd", accentText: "#386134",
  action: "#251d1a", onAction: "#fcf9f4", secondary: "#ece5da", onSecondary: "#211816",
  danger: "#a52a24", dangerSoft: "#ffefee", onDanger: "#fcf9f4",
  success: "#036262", successSoft: "#e3f6f6", attn: "#7a4b00", attnSoft: "#fff3d6",
  chart: ["#386134", "#79a274", "#afcfab", "#6b5d56", "#1a2f17"], chartMark: "#386134", chartTick: "#6b5d56",
};

export const night: Palette = {
  bg: "#191513", subtle: "#1f1b18", surface: "#221e1c", hover: "#292421", active: "#2f2a27", scrim: "rgba(0,0,0,0.56)",
  text: "#ece7df", text2: "#c4bcb4", disabled: "#958e88", link: "#a3cb9e",
  field: "#867f79", focus: "#99c195", border: "#383330",
  accent: "#99c195", onAccent: "#191513", accentSoft: "#263525", accentSelected: "#263525", accentText: "#a3cb9e",
  action: "#e2ddd5", onAction: "#191513", secondary: "#292421", onSecondary: "#ece7df",
  danger: "#f2a39c", dangerSoft: "#321a18", onDanger: "#191513",
  success: "#77cfcf", successSoft: "#0e2626", attn: "#f0c46a", attnSoft: "#3a2c12",
  chart: ["#a3cb9e", "#537350", "#99c195", "#a49d96", "#dfecdd"], chartMark: "#99c195", chartTick: "#a49d96",
};
