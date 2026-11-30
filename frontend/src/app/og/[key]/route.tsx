// The 1200×630 link preview (docs/design/Og.dc.html and OgPolonism.dc.html).
// Satori knows only flexbox, TTF fonts and literal colours.

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

import { checkWord } from "@/lib/api";
import { CACHE_TTL, cacheEnabled, fetchOpts } from "@/lib/cache";
import { normalize, safeDecode } from "@/lib/normalize";
import { t } from "@/lib/strings";
import type { CheckResponse, Origin } from "@/lib/types";

const SIZE = { width: 1200, height: 630 };
const CONTENT_WIDTH = 1200 - 80 - 64;
const DOMAIN = "krynica.essentis.xyz";

// Origins worth naming on a preview: where a word came from when no dictionary has it.
const NAMED_ORIGINS: Origin[] = ["polonism", "russianism", "ukrainianism", "dialectism"];

const font = (file: string) => readFile(join(process.cwd(), "assets/fonts", file));
const fonts = Promise.all([
  font("IBMPlexSans-Regular.ttf"),
  font("IBMPlexSans-Medium.ttf"),
  font("Alegreya-Medium.ttf"),
]);

const COLORS = {
  yes: { background: "#7EE0A6", border: "#7EE0A6", color: "#072414" },
  no: { background: "#3a1c19", border: "#6e2f28", color: "#ff9d8f" },
  ai: { background: "#3b2416", border: "#7a4a2c", color: "#f0b48c" },
};

const ICONS = {
  yes: "m5 12.5 4.5 4.5L19 7.5",
  no: "M7 7l10 10M17 7 7 17",
  ai: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8Z",
};

function Tag({ kind, label, size }: { kind: keyof typeof COLORS; label: string; size: number }) {
  const colors = COLORS[kind];
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: size / 3,
        height: 104,
        padding: `0 ${size * 0.83}px 0 ${size * 0.66}px`,
        borderRadius: 12,
        border: `2px solid ${colors.border}`,
        background: colors.background,
        color: colors.color,
      }}
    >
      <svg
        width={size - (kind === "ai" ? 8 : 4)}
        height={size - (kind === "ai" ? 8 : 4)}
        viewBox="0 0 24 24"
        fill="none"
        stroke={colors.color}
        strokeWidth={kind === "ai" ? 2 : 2.7}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={ICONS[kind]} />
      </svg>
      <span style={{ fontSize: size, fontWeight: 500, letterSpacing: "-0.01em" }}>{label}</span>
    </div>
  );
}

/** Estimated width of a word in Alegreya, in ems. */
function ems(word: string): number {
  return [...word].reduce((sum, letter) => sum + ("жшщмфюы".includes(letter) ? 0.82 : 0.54), 0);
}

/** The largest size, up to 220px, at which the headword (and its suggestion) fit. */
function wordSize(word: string, suggestion: string | null): number {
  const beside = suggestion ? 120 + ems(suggestion) * 80 : 0;
  return Math.max(24, Math.min(220, Math.floor((CONTENT_WIDTH - beside) / ems(word))));
}

function Picture({ word, data }: { word: string; data: CheckResponse | null }) {
  const found = data !== null && data.be.length > 0;
  const russian = data !== null && !found && data.ru !== null;
  const missing = data !== null && !found && !russian;
  const origin = missing ? data.ai_cached?.likely_origin : undefined;
  const named = origin && NAMED_ORIGINS.includes(origin) ? t.origin[origin] : null;
  const arrow = russian
    ? (data.ru!.official[0] ?? data.ru!.classical[0])?.key
    : missing
      ? data.ai_cached?.suggestion
      : null;
  const shown = word.replaceAll("'", "ʼ");
  const stacked = Boolean(arrow) && wordSize(shown, arrow ?? null) < 120;
  const size = wordSize(shown, stacked ? null : (arrow ?? null));
  // Three tags have to share the width.
  const tagSize = named ? 42 : 48;

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "52px 64px 64px 80px",
        background: "#1a1714",
        color: "#ece4d7",
        fontFamily: "Plex",
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <svg width="30" height="30" viewBox="0 0 21 21" fill="#e08a5c">
            <rect x="7.7" y="0.7" width="5.6" height="5.6" rx="0.6" />
            <rect x="0.7" y="7.7" width="5.6" height="5.6" rx="0.6" />
            <rect x="14.7" y="7.7" width="5.6" height="5.6" rx="0.6" />
            <rect x="7.7" y="14.7" width="5.6" height="5.6" rx="0.6" />
          </svg>
          <span style={{ fontSize: 32, fontWeight: 500, letterSpacing: "-0.01em" }}>
            {t.brand}
          </span>
        </div>
        <span style={{ fontSize: 24, color: "#a89c8c" }}>{DOMAIN}</span>
      </div>

      <div
        style={{
          display: "flex",
          flexDirection: stacked ? "column" : "row",
          alignItems: stacked ? "flex-start" : "baseline",
          gap: stacked ? 16 : 36,
        }}
      >
        <span
          style={{
            fontFamily: "Alegreya",
            fontSize: size,
            lineHeight: 0.9,
            fontWeight: 500,
            letterSpacing: "-0.03em",
          }}
        >
          {shown}
        </span>
        {arrow && (
          <div style={{ display: "flex", alignItems: "baseline", gap: 16 }}>
            <span style={{ fontSize: 48, color: "#a89c8c" }}>→</span>
            <span style={{ fontFamily: "Alegreya", fontSize: 80, fontWeight: 500 }}>
              {arrow.replaceAll("'", "ʼ")}
            </span>
          </div>
        )}
      </div>

      <div style={{ display: "flex", gap: 20, height: 104, alignItems: "center" }}>
        {(found || missing) &&
          (["official", "classical"] as const).map((standard) => (
            <Tag
              key={standard}
              kind={data!.be.some((r) => r[standard].status === "yes") ? "yes" : "no"}
              label={t.tag[standard]}
              size={tagSize}
            />
          ))}
        {named && <Tag kind="ai" label={named} size={tagSize} />}
        {russian && <span style={{ fontSize: 48, color: "#a89c8c" }}>па-руску</span>}
      </div>
    </div>
  );
}

export async function GET(_request: Request, context: { params: Promise<{ key: string }> }) {
  const word = normalize(safeDecode((await context.params).key));
  if (!word) return new Response("Not found", { status: 404 });

  let data: CheckResponse | null = null;
  try {
    data = await checkWord(word, "all", fetchOpts());
  } catch {
    // Draw the word alone rather than fail the preview; such an image is never cached.
  }

  const [regular, medium, serif] = await fonts;
  return new ImageResponse(<Picture word={word} data={data} />, {
    ...SIZE,
    fonts: [
      { name: "Plex", data: regular, weight: 400, style: "normal" },
      { name: "Plex", data: medium, weight: 500, style: "normal" },
      { name: "Alegreya", data: serif, weight: 500, style: "normal" },
    ],
    headers: {
      "Cache-Control":
        data && cacheEnabled() ? `public, max-age=${CACHE_TTL}, immutable` : "no-store",
    },
  });
}
