import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import sharp from "sharp";
import { buildAssets } from "../src/build.ts";
import { AssetError, loadLibrary } from "../src/catalog.ts";
import { catalogSchema, paletteSchema } from "../src/schema.ts";
import type { Catalog, Category } from "../src/schema.ts";
import { checkSvg } from "../src/svg-rules.ts";

const REAL_ART = path.resolve(import.meta.dirname, "../../../art");
const palette = paletteSchema.parse(JSON.parse(await readFile(path.join(REAL_ART, "palette.json"), "utf8")));
let work = "";
before(async () => { work = await mkdtemp(path.join(tmpdir(), "assets-")); });
after(async () => { await rm(work, { recursive: true, force: true }); });

const check = (body: string, category: Category = "item", viewBox = "0 0 48 48") =>
  checkSvg({ svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${body}</svg>`, category, size: 48, palette });

const copyArt = async (name: string, edit: (catalog: Catalog) => void = () => {}): Promise<string> => {
  const dir = path.join(work, name);
  await cp(REAL_ART, dir, { recursive: true });
  const file = path.join(dir, "catalog.json");
  const catalog = catalogSchema.parse(JSON.parse(await readFile(file, "utf8")));
  edit(catalog);
  await writeFile(file, JSON.stringify(catalog));
  return dir;
};
const rejectsWith = (promise: Promise<unknown>, pattern: RegExp) =>
  assert.rejects(promise, (error: unknown) => error instanceof AssetError && pattern.test(error.message));

test("팔레트 색만 통과한다", () => {
  assert.deepEqual(check('<rect fill="#4f86f7"/>'), []);
  assert.match(check('<rect fill="#123456"/>').join(), /팔레트에 없는 색/);
  assert.match(check('<rect fill="red"/>').join(), /팔레트에 없는 색/);
});

test("플레이어 전용 색은 물건에 쓸 수 없다", () => {
  assert.match(check('<rect fill="#ff6444"/>').join(), /전용/);
  assert.deepEqual(check('<rect fill="#ff6444"/>', "actor"), []);
});

test("fill 생략, 그라데이션, 스크립트, style 속성, 잘못된 크기를 막는다", () => {
  assert.match(check("<rect/>").join(), /fill이 없습니다/);
  assert.match(check("<linearGradient/>").join(), /쓸 수 없는 요소/);
  assert.match(check("<script>1</script>").join(), /쓸 수 없는 요소/);
  assert.match(check('<rect fill="none" style="fill:red"/>').join(), /쓸 수 없는 속성/);
  assert.match(check("", "item", "0 0 50 48").join(), /viewBox/);
  assert.match(check("<g>").join(), /문법 오류/);
});

test("저장소의 에셋이 모두 규칙을 지킨다", async () => {
  assert.ok((await loadLibrary(REAL_ART)).assets.length > 0);
});

test("목록에 없는 이미지와 중복 id를 잡는다", async () => {
  const dir = await copyArt("orphan", (c) => { const first = c.assets[0]; if (first) c.assets.push(first); });
  await writeFile(path.join(dir, "src/item/ghost.png"), "");
  await rejectsWith(loadLibrary(dir), /id가 중복[\s\S]*목록에 없는 이미지: src\/item\/ghost\.png/);
});

test("외부 에셋을 몰래 고치면 잡는다", async () => {
  const dir = await copyArt("tampered");
  const file = path.join(dir, "external/lucide/bot.svg");
  await writeFile(file, (await readFile(file, "utf8")).replace('stroke-width="2"', 'stroke-width="3"'));
  await rejectsWith(loadLibrary(dir), /icon\/bot: .*sha256/);
});

test("art 폴더 밖의 파일은 읽지 않는다", async () => {
  const dir = await copyArt("escape", (c) => { const first = c.assets[0]; if (first) first.file = "../../secret.svg"; });
  await rejectsWith(loadLibrary(dir), /폴더 밖/);
});

test("시안은 기본 빌드에 들어가지 않는다", async () => {
  const dir = await copyArt("approved", (c) => { for (const a of c.assets) a.status = a.id === "item/duck" ? "approved" : "draft"; });
  const result = await buildAssets({ artDir: dir, outDir: path.join(work, "out-approved"), includeDrafts: false });
  assert.deepEqual([result.sprites, result.icons], [1, 0]);
});

test("승인된 에셋이 없으면 빈 결과 대신 실패하고, 이전 결과를 지우지 않는다", async () => {
  const dir = await copyArt("none", (c) => { for (const a of c.assets) a.status = "draft"; });
  const outDir = path.join(work, "out-none");
  await buildAssets({ artDir: dir, outDir, includeDrafts: true });
  await rejectsWith(buildAssets({ artDir: dir, outDir, includeDrafts: false }), /승인된 에셋이 없습니다/);
  assert.ok((await stat(path.join(outDir, "sprites-0.json"))).isFile());
});

test("시안 빌드: 모든 그림이 아틀라스 안에 겹치지 않게 들어간다", async () => {
  const outDir = path.join(work, "out-all");
  const { assets } = await loadLibrary(REAL_ART);
  const result = await buildAssets({ artDir: REAL_ART, outDir, includeDrafts: true });
  const usable = assets.filter(({ asset }) => asset.status !== "retired");
  assert.equal(result.sprites + result.icons, usable.length);

  interface Rect { x: number; y: number; w: number; h: number }
  const seen = new Set<string>();
  for (let i = 0; i < result.atlases; i++) {
    const atlas = JSON.parse(await readFile(path.join(outDir, `sprites-${i}.json`), "utf8")) as { frames: Record<string, { frame: Rect }>; meta: { image: string; size: { w: number; h: number } } };
    const image = await sharp(path.join(outDir, atlas.meta.image)).metadata();
    assert.deepEqual([image.width, image.height], [atlas.meta.size.w, atlas.meta.size.h]);
    assert.ok(image.width <= 2048 && image.height <= 2048);
    const frames = Object.entries(atlas.frames);
    for (const [id, { frame: a }] of frames) {
      seen.add(id);
      assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.w <= image.width && a.y + a.h <= image.height, id);
      for (const [other, { frame: b }] of frames) {
        if (id !== other) assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${id} / ${other}`);
      }
    }
  }
  assert.equal(seen.size, result.sprites);
  assert.match(await readFile(path.join(outDir, "CREDITS.txt"), "utf8"), /ISC License/);
});
