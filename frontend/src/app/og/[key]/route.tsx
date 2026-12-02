// The 1200×630 link preview.
// Satori knows only flexbox, TTF fonts and literal colours.

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

import { checkWord } from "@/lib/api";
import { CACHE_TTL, cacheEnabled, fetchOpts } from "@/lib/cache";
import { DEFAULT_MODE, parseMode } from "@/lib/mode";
import { normalize, safeDecode } from "@/lib/normalize";
import { t } from "@/lib/strings";
import type { BeResult, CheckResponse, Mode, Origin, Standard } from "@/lib/types";

const SIZE = { width: 1200, height: 630 };
const CONTENT_WIDTH = 1200 - 144;
const DOMAIN = "krynica.essentis.xyz";

// Origins worth naming on a preview: where a word came from when not matched.
const NAMED_ORIGINS: Origin[] = ["polonism", "russianism", "ukrainianism", "dialectism"];

const font = (file: string) => readFile(join(process.cwd(), "assets/fonts", file));
const fonts = Promise.all([
  font("IBMPlexSans-Regular.ttf"),
  font("IBMPlexSans-Medium.ttf"),
  font("Alegreya-Medium.ttf"),
  font("SkarynaTitle.ttf"),
]);

const COLORS = {
  yes: { background: "#173022", border: "#2c6142", color: "#8ae3af" },
  ai: { background: "#332116", border: "#6e4429", color: "#f0b48c" },
};

const ICONS = {
  yes: "m5 12.5 4.5 4.5L19 7.5",
  ai: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8Z",
};

function Tag({ kind, label }: { kind: keyof typeof COLORS; label: string }) {
  const colors = COLORS[kind];
  const size = 28;
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: Math.round(size * 0.35),
        height: 60,
        padding: "0 24px",
        borderRadius: 10,
        border: `1.5px solid ${colors.border}`,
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
        strokeWidth={kind === "ai" ? 2 : 2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={ICONS[kind]} />
      </svg>
      <span style={{ fontSize: size, fontWeight: 500, letterSpacing: "-0.01em" }}>{label}</span>
    </div>
  );
}

/** Estimated width of a word in Alegreya, in ems (ignoring combining stress marks). */
function ems(word: string): number {
  return [...word].reduce((sum, ch) => {
    if (ch === "\u0301") return sum;
    return sum + ("жшщмфюы".includes(ch) ? 0.82 : 0.54);
  }, 0);
}

function wordSize(word: string, hasDefinition: boolean): number {
  const max = hasDefinition ? 148 : 184;
  return Math.max(64, Math.min(max, Math.floor(CONTENT_WIDTH / Math.max(1, ems(word)))));
}

function truncateDef(text: string, max = 150): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const slice = clean.slice(0, max);
  const space = slice.lastIndexOf(" ");
  return (space > max * 0.6 ? slice.slice(0, space) : slice).replace(/[.,;:—–-]+$/, "") + "…";
}

type WordSegment = { text: string; stressed: boolean };

function splitStress(word: string): WordSegment[] {
  const segments: WordSegment[] = [];
  let run = "";
  const chars = [...word];
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch === "\u0301") continue;
    if (chars[i + 1] === "\u0301") {
      if (run) {
        segments.push({ text: run, stressed: false });
        run = "";
      }
      segments.push({ text: ch, stressed: true });
    } else {
      run += ch;
    }
  }
  if (run) segments.push({ text: run, stressed: false });
  return segments;
}

function accentTopOffset(ch: string, size: number): number {
  const isUpper = ch !== ch.toLowerCase();
  if (isUpper) return -Math.round(size * 0.08);
  if (ch === "і") return -Math.round(size * 0.04);
  return Math.round(size * 0.14);
}

function StressedWord({ text, size, color }: { text: string; size: number; color: string }) {
  const segments = splitStress(text);
  const baseStyle = {
    fontFamily: "Alegreya",
    fontSize: size,
    lineHeight: 0.98,
    fontWeight: 500,
    letterSpacing: "-0.025em",
    color,
  };
  const accentSize = Math.max(16, Math.round(size * 0.24));

  return (
    <div style={{ display: "flex", alignItems: "baseline" }}>
      {segments.map((seg, idx) =>
        seg.stressed ? (
          <div
            key={idx}
            style={{
              position: "relative",
              display: "flex",
              alignItems: "baseline",
              justifyContent: "center",
            }}
          >
            <span style={baseStyle}>{seg.text}</span>
            <div
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                top: accentTopOffset(seg.text, size),
                display: "flex",
                justifyContent: "center",
              }}
            >
              <svg width={accentSize} height={accentSize} viewBox="0 0 24 24">
                <path d="M16.5 4.5 L9.5 19 L12.2 19 L20.2 5.5 Z" fill={color} />
              </svg>
            </div>
          </div>
        ) : (
          <span key={idx} style={baseStyle}>
            {seg.text}
          </span>
        ),
      )}
    </div>
  );
}

function matchedResults(be: BeResult[], mode: Mode): BeResult[] {
  if (mode === "official") return be.filter((r) => r.official.status === "yes");
  if (mode === "classical") return be.filter((r) => r.classical.status === "yes");
  return be.filter((r) => r.official.status === "yes" || r.classical.status === "yes");
}

function missingStatusLine(be: BeResult[], mode: Mode): string {
  if (mode === "official") {
    return be.some((r) => r.classical.status === "yes")
      ? "Ёсць у клясычным правапісе"
      : "Няма ў афіцыйным правапісе";
  }
  if (mode === "classical") {
    return be.some((r) => r.official.status === "yes")
      ? "Ёсць у афіцыйным правапісе"
      : "Няма ў клясычным правапісе";
  }
  return "Няма ў слоўніках";
}

function Picture({ word, data, mode }: { word: string; data: CheckResponse | null; mode: Mode }) {
  const matches = data ? matchedResults(data.be, mode) : [];
  const matched = matches.find((r) => r.definition?.text) ?? matches[0] ?? null;

  const isFallbackOnly = data === null;
  const isMatch = matched !== null;

  const matchedStandards: Standard[] =
    mode === "all" && data
      ? (["official", "classical"] as Standard[]).filter((std) =>
          data.be.some((r) => r[std].status === "yes"),
        )
      : [];

  const origin = !isFallbackOnly && !isMatch ? data.ai_cached?.likely_origin : undefined;
  const namedOrigin = origin && NAMED_ORIGINS.includes(origin) ? t.origin[origin] : null;

  const headword = (isMatch ? matched.lemma : word).replaceAll("'", "ʼ");
  const pos = isMatch && matched.pos ? t.pos[matched.pos]?.toLowerCase() ?? null : null;
  const definition =
    isMatch && matched.definition?.text
      ? truncateDef(matched.definition.text.replaceAll("\u0301", ""))
      : null;
  const missingLine = !isFallbackOnly && !isMatch ? missingStatusLine(data.be, mode) : null;
  const size = wordSize(headword, Boolean(definition));
  const isStrikethrough = !isFallbackOnly && !isMatch;
  const strikeThickness = Math.max(4, Math.round(size * 0.035));

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "flex-start",
        justifyContent: "space-between",
        padding: "48px 72px",
        background: "#1a1714",
        color: "#ece4d7",
        fontFamily: "Plex",
      }}
    >
      <div style={{ width: "100%", display: "flex", justifyContent: "flex-end" }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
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
                fontSize: 34,
                fontWeight: 400,
                lineHeight: 1,
                marginTop: 4,
                letterSpacing: "-0.01em",
              }}
            >
              {t.brand}
            </span>
          </div>
          <span style={{ fontSize: 22, color: "#a89c8c" }}>{DOMAIN}</span>
        </div>
      </div>

      <div
        style={{
          width: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
          gap: 20,
        }}
      >
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "baseline",
            gap: "8px 20px",
          }}
        >
          <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
            <StressedWord
              text={headword}
              size={size}
              color={isStrikethrough ? "#d4cbc0" : "#ece4d7"}
            />
            {isStrikethrough && (
              <div
                style={{
                  position: "absolute",
                  left: -4,
                  right: -4,
                  top: "56%",
                  height: strikeThickness,
                  borderRadius: 3,
                  background: "#e08a5c",
                }}
              />
            )}
          </div>
          {pos && (
            <span style={{ fontSize: 34, fontWeight: 400, color: "#a89c8c" }}>({pos})</span>
          )}
        </div>

        {definition && (
          <span style={{ fontSize: 32, lineHeight: 1.42, color: "#c2b8aa", textAlign: "left" }}>
            {definition}
          </span>
        )}
        {missingLine && (
          <span style={{ fontSize: 34, lineHeight: 1.3, color: "#a89c8c", textAlign: "left" }}>
            {missingLine}
          </span>
        )}
      </div>

      <div
        style={{
          display: "flex",
          gap: 16,
          height: 60,
          alignItems: "center",
          justifyContent: "flex-start",
        }}
      >
        {matchedStandards.map((standard) => (
          <Tag key={standard} kind="yes" label={t.tag[standard]} />
        ))}
        {namedOrigin && <Tag kind="ai" label={namedOrigin} />}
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
