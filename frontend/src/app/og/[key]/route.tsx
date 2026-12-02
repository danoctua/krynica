// The 1200×630 link preview (docs/design/Og.dc.html and OgPolonism.dc.html).
// Satori knows only flexbox, TTF fonts and literal colours.

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

import { checkWord } from "@/lib/api";
import { CACHE_TTL, cacheEnabled, fetchOpts } from "@/lib/cache";
import { DEFAULT_MODE, parseMode } from "@/lib/mode";
import { normalize, safeDecode } from "@/lib/normalize";
import { t } from "@/lib/strings";
import type { CheckResponse, Mode, Origin, Standard } from "@/lib/types";

const SIZE = { width: 1200, height: 630 };
const CONTENT_WIDTH = 1200 - 128;
const DOMAIN = "krynica.essentis.xyz";

// Origins worth naming on a preview: where a word came from when no dictionary has it.
const NAMED_ORIGINS: Origin[] = ["polonism", "russianism", "ukrainianism", "dialectism"];

const font = (file: string) => readFile(join(process.cwd(), "assets/fonts", file));
const fonts = Promise.all([
  font("IBMPlexSans-Regular.ttf"),
  font("IBMPlexSans-Medium.ttf"),
  font("Alegreya-Medium.ttf"),
  font("SkarynaTitle.ttf"),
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
        gap: Math.round(size * 0.35),
        height: 68,
        padding: "0 26px",
        borderRadius: 10,
        border: `2px solid ${colors.border}`,
        background: colors.background,
        color: colors.color,
      }}
    >
      <svg
        width={size - 2}
        height={size - 2}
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

/** The largest size, up to 260px, at which the headword (and its suggestion) fit. */
function wordSize(word: string, suggestion: string | null): number {
  const beside = suggestion ? 110 + ems(suggestion) * 84 : 0;
  const max = suggestion ? 210 : 260;
  return Math.max(28, Math.min(max, Math.floor((CONTENT_WIDTH - beside) / ems(word))));
}

function Picture({ word, data, mode }: { word: string; data: CheckResponse | null; mode: Mode }) {
  const found = data !== null && data.be.length > 0;
  const russian = data !== null && !found && data.ru !== null;
  const missing = data !== null && !found && !russian;
  const origin = missing ? data.ai_cached?.likely_origin : undefined;
  const named = origin && NAMED_ORIGINS.includes(origin) ? t.origin[origin] : null;
  const standards: Standard[] = mode === "all" ? ["official", "classical"] : [mode];
  const arrow = russian
    ? (mode === "all"
        ? (data.ru!.official[0] ?? data.ru!.classical[0])?.key
        : data.ru![mode][0]?.key) ?? null
    : missing
      ? data.ai_cached?.suggestion
      : null;
  const shown = word.replaceAll("'", "ʼ");
  const stacked = Boolean(arrow) && wordSize(shown, arrow ?? null) < 120;
  const size = stacked ? Math.min(180, wordSize(shown, null)) : wordSize(shown, arrow ?? null);
  const arrowSize = Math.min(92, Math.max(56, Math.round(size * 0.58)));
  const tagSize = named ? 30 : 34;

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "44px 64px",
        background: "#1a1714",
        color: "#ece4d7",
        fontFamily: "Plex",
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <svg width="28" height="28" viewBox="0 0 21 21" fill="#e08a5c">
            <rect x="7.7" y="0.7" width="5.6" height="5.6" rx="0.6" />
            <rect x="0.7" y="7.7" width="5.6" height="5.6" rx="0.6" />
            <rect x="14.7" y="7.7" width="5.6" height="5.6" rx="0.6" />
            <rect x="7.7" y="14.7" width="5.6" height="5.6" rx="0.6" />
          </svg>
          <span
            style={{
              fontFamily: "Skaryna",
              fontSize: 32,
              fontWeight: 400,
              letterSpacing: "-0.01em",
            }}
          >
            {t.brand}
          </span>
        </div>
        <span style={{ fontSize: 20, color: "#a89c8c" }}>{DOMAIN}</span>
      </div>

      <div
        style={{
          display: "flex",
          flexDirection: stacked ? "column" : "row",
          alignItems: stacked ? "center" : "baseline",
          justifyContent: "center",
          gap: stacked ? 12 : 28,
        }}
      >
        <span
          style={{
            fontFamily: "Alegreya",
            fontSize: size,
            lineHeight: 0.95,
            fontWeight: 500,
            letterSpacing: "-0.03em",
            textAlign: "center",
          }}
        >
          {shown}
        </span>
        {arrow && (
          <div style={{ display: "flex", alignItems: "baseline", gap: 14 }}>
            <span style={{ fontSize: Math.round(arrowSize * 0.68), color: "#a89c8c" }}>→</span>
            <span style={{ fontFamily: "Alegreya", fontSize: arrowSize, fontWeight: 500 }}>
              {arrow.replaceAll("'", "ʼ")}
            </span>
          </div>
        )}
      </div>

      <div
        style={{
          display: "flex",
          gap: 16,
          height: 68,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {(found || missing) &&
          standards.map((standard) => (
            <Tag
              key={standard}
              kind={data!.be.some((r) => r[standard].status === "yes") ? "yes" : "no"}
              label={t.tag[standard]}
              size={tagSize}
            />
          ))}
        {named && <Tag kind="ai" label={named} size={tagSize} />}
        {russian && <span style={{ fontSize: 36, color: "#a89c8c" }}>па-руску</span>}
      </div>
    </div>
  );
}

export async function GET(request: Request, context: { params: Promise<{ key: string }> }) {
  const word = normalize(safeDecode((await context.params).key));
  if (!word) return new Response("Not found", { status: 404 });
  const mode = parseMode(new URL(request.url).searchParams.get("mode")) ?? DEFAULT_MODE;

  let data: CheckResponse | null = null;
  try {
    data = await checkWord(word, mode, fetchOpts());
  } catch {
    // Draw the word alone rather than fail the preview; such an image is never cached.
  }

  const [regular, medium, serif, display] = await fonts;
  return new ImageResponse(<Picture word={word} data={data} mode={mode} />, {
    ...SIZE,
    fonts: [
      { name: "Plex", data: regular, weight: 400, style: "normal" },
      { name: "Plex", data: medium, weight: 500, style: "normal" },
      { name: "Alegreya", data: serif, weight: 500, style: "normal" },
      { name: "Skaryna", data: display, weight: 400, style: "normal" },
    ],
    headers: {
      "Cache-Control":
        data && cacheEnabled() ? `public, max-age=${CACHE_TTL}, immutable` : "no-store",
    },
  });
}
