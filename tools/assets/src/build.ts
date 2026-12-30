import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { MaxRectsPacker } from "maxrects-packer";
import sharp from "sharp";
import { AssetError, creditsFor, loadLibrary } from "./catalog.ts";
import type { LoadedAsset } from "./catalog.ts";
import { TIER_SIZE, categoryOf } from "./schema.ts";

/** 저사양 안드로이드 GPU에서도 안전한 텍스처 한 변 */
const ATLAS_MAX = 2048;
/** 이웃 그림의 색이 번지지 않게 띄우는 간격 */
const PADDING = 4;
const RESOLUTION = 2;

interface Frame { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
interface AtlasFile {
  readonly frames: Record<string, { frame: Frame; rotated: false; trimmed: false; spriteSourceSize: Frame; sourceSize: { w: number; h: number } }>;
  readonly meta: { readonly image: string; readonly format: "RGBA8888"; readonly size: { w: number; h: number }; readonly scale: string };
}
export interface BuildResult { readonly atlases: number; readonly sprites: number; readonly icons: number; readonly skipped: number }

interface BuildOptions { readonly artDir: string; readonly outDir: string; readonly includeDrafts: boolean }

const rasterize = (svg: string, size: number): Promise<Buffer> =>
  sharp(Buffer.from(svg), { density: 72 * RESOLUTION }).resize(size, size).png().toBuffer();

async function packAtlases(assets: readonly LoadedAsset[], outDir: string): Promise<number> {
  const packer = new MaxRectsPacker<{ x: number; y: number; width: number; height: number; id: string; png: Buffer }>(
    ATLAS_MAX, ATLAS_MAX, PADDING, { smart: true, pot: false, square: false, allowRotation: false, border: PADDING });
  packer.addArray(await Promise.all(assets.map(async ({ asset, svg }) => {
    const size = TIER_SIZE[asset.tier] * RESOLUTION;
    return { x: 0, y: 0, width: size, height: size, id: asset.id, png: await rasterize(svg, size) };
  })));

  await Promise.all(packer.bins.map(async (bin, index) => {
    const image = `sprites-${index}.png`;
    const frames: AtlasFile["frames"] = {};
    for (const r of bin.rects) {
      const { x, y, width: w, height: h } = r;
      frames[r.id] = { frame: { x, y, w, h }, rotated: false, trimmed: false, spriteSourceSize: { x: 0, y: 0, w, h }, sourceSize: { w, h } };
    }
    const atlas: AtlasFile = { frames, meta: { image, format: "RGBA8888", size: { w: bin.width, h: bin.height }, scale: String(RESOLUTION) } };
    await sharp({ create: { width: bin.width, height: bin.height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite(bin.rects.map((r) => ({ input: r.png, left: r.x, top: r.y })))
      .png({ palette: true, quality: 95 })
      .toFile(path.join(outDir, image));
    await writeFile(path.join(outDir, `sprites-${index}.json`), `${JSON.stringify(atlas, null, 2)}\n`);
  }));
  return packer.bins.length;
}

/** 게임이 id를 문자열로 추측하지 않도록 타입을 함께 만든다. */
const idsModule = (assets: readonly LoadedAsset[], atlases: number): string => {
  const list = (icon: boolean) => JSON.stringify(assets.map((a) => a.asset).filter((a) => (categoryOf(a) === "icon") === icon).map((a) => a.id), null, 2);
  return `// 자동 생성 파일. 고치지 말고 art/catalog.json을 고친 뒤 다시 빌드하세요.
export const ATLASES = ${JSON.stringify(Array.from({ length: atlases }, (_, i) => `sprites-${i}.json`))} as const;
export const SPRITE_IDS = ${list(false)} as const;
export type SpriteId = (typeof SPRITE_IDS)[number];
export const ICON_IDS = ${list(true)} as const;
export type IconId = (typeof ICON_IDS)[number];
`;
};

export async function buildAssets({ artDir, outDir, includeDrafts }: BuildOptions): Promise<BuildResult> {
  const { assets } = await loadLibrary(artDir);
  const included = assets
    .filter(({ asset }) => asset.status === "approved" || (includeDrafts && asset.status === "draft"))
    .sort((a, b) => a.asset.id.localeCompare(b.asset.id));
  if (included.length === 0) {
    throw new AssetError(["빌드할 승인된 에셋이 없습니다. 시안까지 보려면 --include-drafts를 붙이세요"]);
  }
  const icons = included.filter(({ asset }) => categoryOf(asset) === "icon");
  const sprites = included.filter(({ asset }) => categoryOf(asset) !== "icon");

  await rm(outDir, { recursive: true, force: true });
  await mkdir(path.join(outDir, "icon"), { recursive: true });
  const atlases = sprites.length > 0 ? await packAtlases(sprites, outDir) : 0;
  await Promise.all([
    ...icons.map(({ asset, svg }) => writeFile(path.join(outDir, `${asset.id}.svg`), svg)),
    writeFile(path.join(outDir, "asset-ids.ts"), idsModule(included, atlases)),
    writeFile(path.join(outDir, "CREDITS.txt"), await creditsFor(artDir, included)),
  ]);
  return { atlases, sprites: sprites.length, icons: icons.length, skipped: assets.length - included.length };
}
