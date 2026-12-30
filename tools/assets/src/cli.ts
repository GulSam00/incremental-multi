import path from "node:path";
import { buildAssets } from "./build.ts";
import { AssetError, loadLibrary } from "./catalog.ts";

const root = path.resolve(import.meta.dirname, "../../..");
const artDir = path.join(root, "art");
const [command, ...flags] = process.argv.slice(2);

try {
  const unknown = flags.filter((f) => f !== "--include-drafts");
  if (unknown.length > 0) throw new AssetError([`알 수 없는 옵션: ${unknown.join(", ")}`]);
  if (command === "check") {
    const { assets } = await loadLibrary(artDir);
    const count = (status: string) => assets.filter((a) => a.asset.status === status).length;
    console.log(`에셋 ${assets.length}개 통과 (승인 ${count("approved")}, 시안 ${count("draft")}, 은퇴 ${count("retired")})`);
  } else if (command === "build") {
    const result = await buildAssets({ artDir, outDir: path.join(root, "dist/assets"), includeDrafts: flags.includes("--include-drafts") });
    console.log(`아틀라스 ${result.atlases}장, 스프라이트 ${result.sprites}개, 아이콘 ${result.icons}개 (제외 ${result.skipped}개)`);
  } else {
    throw new AssetError(["사용법: node src/cli.ts <check|build> [--include-drafts]"]);
  }
} catch (error) {
  if (!(error instanceof AssetError)) throw error;
  console.error(error.message);
  process.exitCode = 1;
}
