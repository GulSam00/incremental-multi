import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { ATTRIBUTION_LICENSES, TIER_SIZE, catalogSchema, categoryOf, paletteSchema } from "./schema.ts";
import type { Asset, Palette } from "./schema.ts";
import { checkSvg } from "./svg-rules.ts";

export class AssetError extends Error {
  readonly problems: readonly string[];
  constructor(problems: readonly string[]) {
    super(`에셋 검사에서 ${problems.length}건이 발견됐습니다\n${problems.map((p) => `- ${p}`).join("\n")}`);
    this.name = "AssetError";
    this.problems = problems;
  }
}

export interface LoadedAsset { readonly asset: Asset; readonly svg: string }
export interface Library { readonly assets: readonly LoadedAsset[]; readonly palette: Palette }

const errorText = (error: unknown): string => (error instanceof Error ? error.message : String(error));

async function readJson<T>(file: string, schema: z.ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = JSON.parse(await readFile(file, "utf8"));
  } catch (error) {
    throw new AssetError([`${path.basename(file)}을 읽을 수 없습니다: ${errorText(error)}`]);
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new AssetError(parsed.error.issues.map((i) => `${path.basename(file)} ${i.path.join(".")}: ${i.message}`));
  }
  return parsed.data;
}

const duplicates = (values: readonly string[]): string[] => [...new Set(values.filter((v, i) => values.indexOf(v) !== i))];

/** 목록과 원본을 읽고 모든 규칙을 검사한다. 하나라도 어기면 전체 목록을 담아 AssetError를 던진다. */
export async function loadLibrary(artDir: string): Promise<Library> {
  const root = path.resolve(artDir);
  const [catalog, palette] = await Promise.all([
    readJson(path.join(root, "catalog.json"), catalogSchema),
    readJson(path.join(root, "palette.json"), paletteSchema),
  ]);
  const problems = [
    ...duplicates(catalog.assets.map((a) => a.id)).map((id) => `id가 중복됩니다: ${id}`),
    ...duplicates(catalog.assets.map((a) => a.file)).map((file) => `같은 파일을 두 번 등록했습니다: ${file}`),
  ];

  const readInside = async (relative: string): Promise<string> => {
    const full = path.resolve(root, relative);
    if (!full.startsWith(root + path.sep)) throw new Error("art 폴더 밖의 경로입니다");
    return readFile(full, "utf8");
  };

  const assets: LoadedAsset[] = [];
  for (const asset of catalog.assets) {
    try {
      const svg = await readInside(asset.file);
      const found = checkSvg({ svg, category: categoryOf(asset), size: TIER_SIZE[asset.tier], palette });
      if (asset.origin.kind === "external") {
        if (createHash("sha256").update(svg).digest("hex") !== asset.origin.sha256) found.push("내려받은 원본과 내용이 다릅니다 (sha256 불일치)");
        if (!(await readInside(asset.origin.licenseFile)).trim()) found.push("라이선스 파일이 비어 있습니다");
      }
      problems.push(...found.map((p) => `${asset.id}: ${p}`));
      assets.push({ asset, svg });
    } catch (error) {
      problems.push(`${asset.id}: 파일을 읽을 수 없습니다: ${errorText(error)}`);
    }
  }

  const registered = new Set(catalog.assets.map((a) => a.file));
  const onDisk = (await readdir(root, { recursive: true })).map((f) => f.split(path.sep).join("/")).filter((f) => /\.(svg|png|jpe?g|webp|gif)$/i.test(f));
  problems.push(...onDisk.filter((f) => !registered.has(f)).map((f) => `목록에 없는 이미지: ${f}`));

  if (problems.length > 0) throw new AssetError(problems);
  return { assets, palette };
}

/** 라이선스 고지. 표기 의무가 있는 외부 에셋만 싣는다. */
export async function creditsFor(artDir: string, assets: readonly LoadedAsset[]): Promise<string> {
  const groups = new Map<string, { title: string; ids: string[]; licenseFile: string }>();
  for (const { asset } of assets) {
    if (asset.origin.kind !== "external" || !ATTRIBUTION_LICENSES.includes(asset.license)) continue;
    const { author, url, version, licenseFile } = asset.origin;
    const title = `${author} ${version} (${asset.license}) ${url}`;
    const key = `${title}\n${licenseFile}`;
    const group = groups.get(key) ?? { title, ids: [], licenseFile };
    group.ids.push(asset.id);
    groups.set(key, group);
  }
  const sections = await Promise.all([...groups.values()].map(async (g) =>
    `${g.title}\n사용: ${g.ids.join(", ")}\n\n${(await readFile(path.join(artDir, g.licenseFile), "utf8")).trim()}\n`));
  return sections.join("\n----------------------------------------\n\n");
}
