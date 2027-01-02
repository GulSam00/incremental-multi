/**
 * 컨셉 아트 렌더러. 게임과 같은 원본(art/src)을 배치해서 그리므로,
 * 원본이나 팔레트를 고치고 다시 실행하면 컨셉 아트도 함께 갱신된다.
 */
import { mkdir, readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";
import sharp from "sharp";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const SRC = path.join(ROOT, "art/src");
const OUT = path.join(ROOT, "docs/art/concept");

type Tone = "light" | "base" | "shade";
type Ramp = Readonly<Record<Tone, string>>;
type Place = "meadow" | "desert" | "ice";
type Look = "soft" | "sticker" | "neon";
interface Sprite { readonly size: number; readonly body: string }
interface Stamp { readonly id: string; readonly x: number; readonly y: number; readonly size: number; readonly turn: number }

const ramps = (JSON.parse(await readFile(path.join(ROOT, "art/palette.json"), "utf8")) as { ramps: Record<string, Ramp> }).ramps;
const ramp = (name: string): Ramp => {
  const found = ramps[name];
  if (!found) throw new Error(`팔레트에 "${name}" 색이 없습니다`);
  return found;
};

const sprites = new Map<string, Sprite>();
for (const category of await readdir(SRC)) {
  for (const file of await readdir(path.join(SRC, category))) {
    const svg = await readFile(path.join(SRC, category, file), "utf8");
    const match = /viewBox="0 0 (\d+) \d+">([\s\S]*)<\/svg>/.exec(svg);
    if (!match?.[1] || !match[2]) throw new Error(`${category}/${file}: viewBox를 읽을 수 없습니다`);
    sprites.set(`${category}/${file.replace(".svg", "")}`, { size: Number(match[1]), body: match[2] });
  }
}

const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** 지형 원본은 초원색으로 그려져 있다. 다른 행성은 같은 단계의 색으로 바꾼다. */
const recolor = (body: string, place: Place): string =>
  (["light", "base", "shade"] as const).reduce((s, t) => s.replaceAll(ramp("meadow")[t], ramp(place)[t]), body);

const draw = (s: Stamp, place: Place, cls = "sp"): string => {
  const sprite = sprites.get(s.id);
  if (!sprite) throw new Error(`원본이 없습니다: ${s.id}`);
  const k = s.size / sprite.size;
  return `<g class="${cls}"><g transform="translate(${s.x.toFixed(1)} ${s.y.toFixed(1)}) rotate(${s.turn.toFixed(0)}) scale(${k.toFixed(3)}) translate(${-sprite.size / 2} ${-sprite.size / 2})">${recolor(sprite.body, place)}</g></g>`;
};

const SMALL = ["sock", "mug", "key", "book", "console", "duck", "letter", "plant"].map((n) => `item/${n}`);
const MID = ["umbrella", "suitcase", "guitar", "armchair"].map((n) => `item/${n}`);

interface SceneOptions {
  readonly w: number; readonly h: number; readonly place: Place; readonly seed: number;
  readonly hero: { readonly x: number; readonly y: number; readonly turn: number; readonly id: string; readonly size: number };
  readonly ship: { readonly x: number; readonly y: number; readonly size: number };
  readonly piles: readonly (readonly [x: number, y: number, spread: number, count: number])[];
  readonly trail: string; readonly trailWidth: number;
  readonly keepOut: readonly (readonly [x: number, y: number, r: number])[];
  readonly smallSize: number; readonly small?: readonly string[]; readonly mid?: readonly string[];
  readonly bots: readonly (readonly [x: number, y: number, turn: number])[];
  readonly large?: readonly Stamp[];
  readonly reach: number;
}

const scene = (o: SceneOptions): string => {
  const r = rng(o.seed);
  const g = ramp(o.place);
  const small = o.small ?? SMALL;
  const mid = o.mid ?? MID;
  const parts: string[] = [`<rect width="${o.w}" height="${o.h}" fill="${g.base}"/>`];
  for (let i = 0; i < 16; i++) {
    const [x, y, a] = [r() * o.w, r() * o.h, 70 + r() * 190];
    parts.push(`<ellipse cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" rx="${a.toFixed(0)}" ry="${(a * 0.62).toFixed(0)}" fill="${i % 3 ? g.shade : g.light}" opacity=".28"/>`);
  }
  // 치운 자리: 바닥이 드러나는 것이 진행의 신호다
  parts.push(`<path d="${o.trail}" fill="none" stroke="${g.light}" stroke-width="${o.trailWidth}" stroke-linecap="round" stroke-linejoin="round" opacity=".75"/>`);
  parts.push(`<path d="${o.trail}" fill="none" stroke="${ramp("cream").light}" stroke-width="${o.trailWidth * 0.62}" stroke-linecap="round" stroke-linejoin="round" opacity=".13"/>`);
  const blocked = (x: number, y: number, pad: number) => o.keepOut.some(([a, b, q]) => Math.hypot(a - x, b - y) < q + pad);
  for (let i = 0; i < 34; i++) {
    const [x, y, t] = [r() * o.w, r() * o.h, r()];
    if (blocked(x, y, 40)) continue;
    const id = t < 0.12 ? "env/meadow-crater" : t < 0.4 ? "env/meadow-rock" : "env/meadow-tuft";
    const size = t < 0.12 ? 150 : t < 0.4 ? 50 + r() * 45 : 30 + r() * 20;
    parts.push(draw({ id, x, y, size, turn: 0 }, o.place, "gr"));
  }
  const stamps: Stamp[] = [];
  const pick = (list: readonly string[]): string => list[Math.floor(r() * list.length)] ?? "item/sock";
  for (const [px, py, spread, count] of o.piles) {
    for (let i = 0; i < count; i++) {
      const d = Math.sqrt(-2 * Math.log(r() + 1e-6)) * spread * 0.62;
      const q = r() * Math.PI * 2;
      const [x, y] = [px + Math.cos(q) * d * 1.25, py + Math.sin(q) * d * 0.85];
      const big = i > count * 0.2 && r() < 0.13;
      const size = big ? o.smallSize * 2.05 : o.smallSize * (0.92 + r() * 0.16);
      if (blocked(x, y, size * 0.45)) continue;
      stamps.push({ id: pick(big ? mid : small), x, y, size, turn: (r() - 0.5) * 300 });
    }
  }
  parts.push(...stamps.map((s) => draw(s, o.place)));
  for (const s of o.large ?? []) parts.push(draw(s, o.place));
  // 우주선과 착륙 표시
  const { x: sx, y: sy, size: ss } = o.ship;
  parts.push(`<circle cx="${sx}" cy="${sy}" r="${ss * 0.6}" fill="none" stroke="${ramp("cream").light}" stroke-width="4" stroke-dasharray="26 18" opacity=".55"/>`);
  for (const a of [35, 145, 215, 325]) {
    parts.push(draw({ id: "prop/beacon", x: sx + Math.cos((a * Math.PI) / 180) * ss * 0.6, y: sy + Math.sin((a * Math.PI) / 180) * ss * 0.6, size: ss * 0.12, turn: a }, o.place));
  }
  parts.push(draw({ id: "prop/salvage-ship", x: sx, y: sy, size: ss, turn: 0 }, o.place, "tall"));
  for (const [x, y, turn] of o.bots) parts.push(draw({ id: "actor/helper-bot", x, y, size: o.hero.size * 0.62, turn }, o.place, "tall"));
  // 흡입: 부채꼴 빛, 바람결, 빨려 오는 물건
  const { x: hx, y: hy, turn: ht, size: hs } = o.hero;
  const L = o.reach;
  const wind = [-0.62, -0.2, 0.24, 0.64].map((k) =>
    `<path d="M${hs * 0.62} ${hs * 0.24 + k * 14}Q${L * 0.55} ${k * L * 0.18} ${L * (0.86 + Math.abs(k) * 0.05)} ${hs * 0.24 + k * L * 0.52}" fill="none" stroke="${ramp("cream").light}" stroke-width="5" stroke-linecap="round" stroke-dasharray="${40 + k * 20} 26" opacity=".7"/>`).join("");
  parts.push(`<g transform="translate(${hx} ${hy}) rotate(${ht})"><path d="M${hs * 0.45} ${hs * 0.1}L${L} ${-L * 0.42}Q${L * 1.2} ${hs * 0.24} ${L} ${L * 0.55}L${hs * 0.45} ${hs * 0.4}Z" fill="${ramp("glass").light}" opacity=".3"/>${wind}</g>`);
  const rad = (ht * Math.PI) / 180;
  [[0.36, 0.02, 0.5], [0.5, -0.1, 0.62], [0.55, 0.16, 0.68], [0.7, 0.02, 0.8], [0.82, -0.2, 0.9], [0.84, 0.26, 0.95]].forEach(([f = 0, side = 0, k = 1], i) => {
    const [lx, ly] = [L * f + hs * 0.18, hs * 0.22 + side * L];
    parts.push(draw({ id: small[i % small.length] ?? "item/sock", x: hx + lx * Math.cos(rad) - ly * Math.sin(rad), y: hy + lx * Math.sin(rad) + ly * Math.cos(rad), size: o.smallSize * k, turn: i * 57 }, o.place, "tall"));
  });
  parts.push(`<circle cx="${hx}" cy="${hy}" r="${hs * 0.66}" fill="none" stroke="${ramp("sun").base}" stroke-width="4" opacity=".9"/>`);
  parts.push(draw({ id: o.hero.id, x: hx, y: hy, size: hs, turn: ht }, o.place, "tall"));
  return parts.join("\n");
};

const INK = ramp("ink");
const looks: Readonly<Record<Look, string>> = {
  soft: `.soft .sp{filter:drop-shadow(3px 5px 0 ${INK.shade}40)}.soft .tall{filter:drop-shadow(6px 10px 0 ${INK.shade}4d)}`,
  sticker: `.sticker .sp,.sticker .tall{filter:drop-shadow(2.4px 0 0 ${INK.shade}) drop-shadow(-2.4px 0 0 ${INK.shade}) drop-shadow(0 2.4px 0 ${INK.shade}) drop-shadow(0 -2.4px 0 ${INK.shade})}.sticker .gr{filter:drop-shadow(0 0 1.5px ${INK.shade})}`,
  neon: `.neon .tint{fill:${INK.shade};opacity:.74}.neon .sp{filter:brightness(.86) drop-shadow(0 0 5px ${ramp("glass").base}aa)}.neon .tall{filter:drop-shadow(0 0 12px ${ramp("glass").light}cc)}`,
};
/** 네온안은 바닥만 어둡게 한다. 첫 물건 앞에 어두운 막을 끼운다. */
const withLook = (svg: string, look: Look, w: number, h: number): string =>
  look === "neon" ? svg.replace('<g class="sp">', `<rect class="tint" width="${w}" height="${h}"/><g class="sp">`) : svg;

const frame = (svg: string, look: Look, w: number, h: number, css = ""): string =>
  `<svg class="${look}" style="${css}" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${withLook(svg, look, w, h)}</svg>`;

const jua = async (): Promise<string> => {
  const dir = path.join(import.meta.dirname, "../node_modules/@fontsource/jua");
  const css = await readFile(path.join(dir, "index.css"), "utf8");
  const files = [...css.matchAll(/url\(\.\/(files\/[^)]+\.woff2)\)/g)].map((m) => m[1]).filter((f) => f !== undefined);
  let out = css;
  for (const f of files) out = out.replace(`./${f}`, `data:font/woff2;base64,${(await readFile(path.join(dir, f))).toString("base64")}`);
  return out;
};
const FONT = await jua();
const page = (body: string, w: number, h: number): string => `<!doctype html><meta charset="utf-8"><style>${FONT}
*{box-sizing:border-box;margin:0}body{width:${w}px;height:${h}px;overflow:hidden;background:${INK.shade};color:${ramp("cream").light};font-family:Jua;position:relative}
svg{display:block}.cap{position:absolute;font-size:30px;line-height:1.25}.cap small{display:block;font-size:20px;color:${ramp("metal").base}}${Object.values(looks).join("")}</style>${body}`;

/* ---------- 장면 ---------- */
const wide = (place: Place): SceneOptions => ({
  w: 1600, h: 900, place, seed: 11, hero: { x: 690, y: 500, turn: -14, id: "actor/collector", size: 128 }, reach: 300,
  ship: { x: 270, y: 330, size: 400 }, trail: "M330 560C420 700 560 690 690 500", trailWidth: 150, smallSize: 54,
  keepOut: [[270, 330, 260], [420, 640, 90], [540, 640, 90], [640, 560, 100], [700, 500, 120], [800, 480, 95], [890, 450, 95], [330, 560, 80]],
  piles: [[1130, 340, 150, 150], [1370, 660, 150, 130], [960, 760, 110, 80], [1450, 180, 120, 80], [760, 130, 100, 55], [130, 790, 95, 45]],
  bots: [[1010, 610, 40], [620, 250, -60]],
});
const panel = (place: Place): SceneOptions => ({
  w: 620, h: 800, place, seed: 5, hero: { x: 235, y: 440, turn: -12, id: "actor/collector", size: 122 }, reach: 235,
  ship: { x: 150, y: 120, size: 300 }, trail: "M170 270C130 380 170 430 235 440", trailWidth: 130, smallSize: 54,
  keepOut: [[150, 120, 205], [160, 330, 80], [235, 440, 110], [340, 420, 85], [410, 400, 70]],
  piles: [[470, 220, 100, 75], [440, 640, 125, 110], [110, 700, 75, 42]], bots: [[260, 610, 20]],
});
const city: SceneOptions = {
  w: 1600, h: 900, place: "desert", seed: 23, hero: { x: 600, y: 480, turn: -8, id: "actor/rover", size: 190 }, reach: 380,
  ship: { x: 210, y: 210, size: 330 }, trail: "M240 420C300 560 440 560 600 480", trailWidth: 190, smallSize: 46,
  keepOut: [[210, 210, 230], [330, 520, 110], [470, 530, 110], [600, 480, 150], [740, 460, 110], [870, 440, 120]],
  piles: [[1180, 300, 190, 190], [1320, 690, 170, 170], [820, 790, 140, 90], [820, 120, 120, 70]], bots: [[480, 720, -30], [720, 270, 20]],
  large: [
    { id: "item/house", x: 1330, y: 250, size: 330, turn: 8 }, { id: "item/car", x: 1040, y: 520, size: 170, turn: 28 },
    { id: "item/bathtub", x: 1120, y: 760, size: 160, turn: -14 }, { id: "item/car", x: 1470, y: 590, size: 170, turn: -70 },
    { id: "item/rowboat", x: 960, y: 200, size: 170, turn: 40 }, { id: "item/rowboat", x: 1360, y: 790, size: 170, turn: -20 },
  ],
};

const lookPage = () => page((["soft", "sticker", "neon"] as const).map((l, i) => {
  const text = { soft: ["A. 말랑한 플랫", "외곽선 없음, 색 3단계"], sticker: ["B. 굵은 선 스티커", "모든 물건에 어두운 외곽선"], neon: ["C. 밤의 네온", "어두운 바닥, 빛나는 윤곽"] }[l];
  return `<div style="position:absolute;left:${20 + i * 640}px;top:20px">${frame(scene(panel("meadow")), l, 620, 800, "border-radius:20px")}</div><div class="cap" style="left:${32 + i * 640}px;top:836px">${text[0]}<small>${text[1]}</small></div>`;
}).join(""), 1940, 930);

const placePage = () => page((["meadow", "desert", "ice"] as const).map((p, i) => {
  const o = { meadow: { small: ["sock", "book", "duck", "plant", "letter"], mid: ["armchair", "umbrella"] }, desert: { small: ["key", "console", "letter", "mug"], mid: ["suitcase", "umbrella"] }, ice: { small: ["sock", "mug", "duck", "console", "key"], mid: ["guitar", "suitcase"] } }[p];
  const text = { meadow: ["초원 행성", "집 안 물건"], desert: ["사막 행성", "여행 가방과 귀중품"], ice: ["얼음 행성", "취미 용품"] }[p];
  const full: SceneOptions = { ...panel(p), seed: 5 + i * 9, small: o.small.map((n) => `item/${n}`), mid: o.mid.map((n) => `item/${n}`) };
  return `<div style="position:absolute;left:${20 + i * 640}px;top:20px">${frame(scene(full), "soft", 620, 800, "border-radius:20px")}</div><div class="cap" style="left:${32 + i * 640}px;top:836px">${text[0]}<small>${text[1]}</small></div>`;
}).join(""), 1940, 930);

const growthPage = () => {
  const row = (list: readonly (readonly [string, number, string])[], y: number, gap: number): string => {
    let x = 90;
    return list.map(([id, size, label]) => {
      const out = `${draw({ id, x: x + size / 2, y: y - size / 2, size, turn: 0 }, "meadow", "tall")}<text x="${x + size / 2}" y="${y + 44}" text-anchor="middle" font-size="26" fill="${ramp("cream").light}">${label}</text>`;
      x += size + gap;
      return out;
    }).join("");
  };
  const g = ramp("meadow");
  return page(frame(`<rect width="1920" height="1080" fill="${g.shade}"/><rect x="40" y="40" width="1840" height="450" rx="28" fill="${g.base}"/><rect x="40" y="520" width="1840" height="520" rx="28" fill="${g.base}"/>
  ${row([["actor/collector", 190, "1. 직접 줍기"], ["actor/helper-bot", 170, "2. 도우미 로봇"], ["actor/rover", 290, "3. 수거차"], ["prop/salvage-ship", 350, "4. 회수선"]], 430, 170)}
  ${row([["item/sock", 64, "양말"], ["item/duck", 64, "오리"], ["item/mug", 64, "컵"], ["item/umbrella", 120, "우산"], ["item/armchair", 120, "의자"], ["item/bathtub", 210, "욕조"], ["item/car", 220, "자동차"], ["item/house", 410, "집"]], 970, 62)}`, "soft", 1920, 1080), 1920, 1080);
};

const icon = async (name: string): Promise<string> => (await readFile(path.join(ROOT, `art/external/lucide/${name}.svg`), "utf8")).replace("<!-- @license lucide-static v1.97.0 - ISC -->", "").replace(/width="24"\s+height="24"/, 'width="30" height="30"');
const phonePage = async (): Promise<string> => {
  const o: SceneOptions = { ...panel("meadow"), w: 430, h: 640, hero: { x: 200, y: 400, turn: -30, id: "actor/collector", size: 100 }, reach: 190, smallSize: 42, ship: { x: 80, y: 250, size: 220 }, trail: "M110 340C110 420 150 430 200 400", trailWidth: 100,
    keepOut: [[80, 250, 150], [120, 380, 60], [200, 400, 90], [280, 350, 66], [330, 310, 60]], piles: [[350, 190, 60, 60], [330, 540, 75, 85], [60, 560, 50, 34]], bots: [[250, 500, 30]] };
  const ups = [["magnet", "흡입 범위", "3단계", "240"], ["gauge", "이동 속도", "2단계", "180"], ["backpack", "가방 용량", "4단계", "310"], ["bot", "도우미", "1대", "900"]] as const;
  const cards = (await Promise.all(ups.map(async ([i, n, l, c], k) => `<div style="background:${INK.base};border-radius:18px;padding:12px;display:flex;gap:10px;align-items:center;${k < 3 ? `box-shadow:inset 0 0 0 2px ${ramp("sun").base}` : "opacity:.6"}"><span style="color:${ramp("sun").base}">${await icon(i)}</span><span style="font-size:18px;line-height:1.2;flex:1">${n}<br><span style="font-size:14px;color:${ramp("metal").base}">${l}</span></span><span style="color:${ramp("sun").base};font-size:18px">${c}</span></div>`))).join("");
  return page(`<div style="position:relative">${frame(scene(o), "soft", 430, 640)}
  <div style="position:absolute;left:14px;right:14px;top:14px;background:${INK.shade}e6;border-radius:20px;padding:12px 18px 16px"><div style="display:flex;justify-content:space-between;font-size:15px;color:${ramp("metal").base}"><span>1회차, 초원 행성</span><span>제약 없음</span></div><div style="font-size:32px">6,420개 남음</div><div style="height:12px;border-radius:9px;background:${INK.base};margin-top:6px"><div style="width:36%;height:100%;border-radius:9px;background:${ramp("sun").base}"></div></div></div></div>
  <div style="padding:14px"><div style="display:flex;justify-content:space-between;font-size:24px;margin-bottom:10px"><span style="color:${ramp("sun").base}">● 1,280</span><span style="font-size:17px;color:${ramp("metal").base};align-self:center">가방 72%</span></div><div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">${cards}</div></div>`, 430, 860);
};

const jobs: readonly (readonly [name: string, w: number, h: number, html: () => string | Promise<string>, scale: number])[] = [
  ["01-gameplay", 1600, 900, () => page(frame(scene(wide("meadow")), "soft", 1600, 900), 1600, 900), 1.5],
  ["02-style-options", 1940, 930, lookPage, 1.25],
  ["03-growth", 1920, 1080, growthPage, 1.25],
  ["04-late-game", 1600, 900, () => page(frame(scene(city), "soft", 1600, 900), 1600, 900), 1.5],
  ["05-places", 1940, 930, placePage, 1.25],
  ["06-phone", 430, 860, phonePage, 2],
];

await mkdir(OUT, { recursive: true });
const executablePath = process.env["CHROMIUM_PATH"];
const browser = await chromium.launch(executablePath ? { executablePath } : { channel: "chrome" });
try {
  await Promise.all(jobs.map(async ([name, width, height, html, deviceScaleFactor]) => {
    const tab = await browser.newPage({ viewport: { width, height }, deviceScaleFactor });
    await tab.setContent(await html());
    await tab.evaluate("document.fonts.ready");
    const png = await tab.screenshot();
    await sharp(png).png({ palette: true, quality: 90, effort: 7 }).toFile(path.join(OUT, `${name}.png`));
    console.log(`완료: ${name}.png`);
  }));
} finally {
  await browser.close();
}
