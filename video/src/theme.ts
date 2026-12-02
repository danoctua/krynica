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
