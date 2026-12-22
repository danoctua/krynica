export const DARK = {
  paper: "#1a1714",
  raised: "#231f1b",
  ink: "#ece4d7",
  muted: "#a89c8c",
  line: "#36302a",
  lineStrong: "#4a4238",
  rust: "#e08a5c",
  rustHover: "#f0a57d",
  onRust: "#1a1714",
  yesBg: "#1c2c22",
  yesBorder: "#365c44",
  yesFg: "#96d9ae",
  noBg: "#3a1c19",
  noBorder: "#6e2f28",
  noFg: "#ff9d8f",
  aiBg: "#3b2416",
  aiBorder: "#7a4a2c",
  aiFg: "#f0b48c",
} as const;

export const LIGHT = {
  paper: "#f6f1e9",
  raised: "#fbf8f3",
  ink: "#1f1b18",
  muted: "#665c52",
  line: "#dfd7ca",
  lineStrong: "#c6bbb0",
  rust: "#b85a2b",
  rustHover: "#9a471f",
  onRust: "#fbf8f3",
  yesBg: "#e7f3eb",
  yesBorder: "#9bd1b0",
  yesFg: "#145a32",
  noBg: "#fcebe9",
  noBorder: "#e8aaa2",
  noFg: "#9f2318",
  aiBg: "#f3e4d8",
  aiBorder: "#d9b296",
  aiFg: "#8c3f18",
} as const;

export type Palette = typeof DARK | typeof LIGHT;

export const C = {
  paper: "#1a1714",
  raised: "#231f1b",
  ink: "#ece4d7",
  muted: "#a89c8c",
  line: "#36302a",
  lineStrong: "#4a4238",
  rust: "#e08a5c",
  yesBg: "#7ee0a6",
  yesFg: "#072414",
  noBg: "#3a1c19",
  noBorder: "#6e2f28",
  noFg: "#ff9d8f",
  aiBg: "#3b2416",
  aiBorder: "#7a4a2c",
  aiFg: "#f0b48c",
};

export const F = {
  display: "Skaryna, serif",
  serif: "Alegreya, Georgia, serif",
  sans: "Plex, system-ui, sans-serif",
};

// Shared timeline, in frames at 30 fps.
export const FPS = 30;
export const INTRO = 60;
export const SCENE = 150;
export const OUTRO = 75;
export const FADE = 12;
export const TOTAL = INTRO + SCENE * 3 + OUTRO - FADE * 4;
