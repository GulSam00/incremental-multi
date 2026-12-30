import { z } from "zod";

export const CATEGORIES = ["item", "actor", "prop", "env", "icon"] as const;
export type Category = (typeof CATEGORIES)[number];

/** 크기 등급별 원본 캔버스 한 변(px). 화면에서도 이 비율을 지켜야 선 굵기와 모서리가 어긋나지 않는다. */
export const TIER_SIZE = { icon: 24, S: 48, M: 96, L: 192, XL: 384 } as const;

/** 배포해도 되는 라이선스만 둔다. 추가하려면 docs/art/ASSETS.md의 표도 함께 고친다. */
export const ALLOWED_LICENSES = ["project", "CC0-1.0", "MIT", "ISC", "CC-BY-4.0", "CC-BY-3.0"] as const;
export const ATTRIBUTION_LICENSES: readonly string[] = ["MIT", "ISC", "CC-BY-4.0", "CC-BY-3.0"];

const hex = z.string().regex(/^#[0-9a-f]{6}$/, "색은 소문자 6자리 hex로 적습니다");

export const paletteSchema = z.object({
  ramps: z.record(z.string(), z.strictObject({
    light: hex,
    base: hex,
    shade: hex,
    reservedFor: z.array(z.enum(CATEGORIES)).optional(),
    note: z.string().optional(),
  })),
});
export type Palette = z.infer<typeof paletteSchema>;

const sha256 = z.string().regex(/^[0-9a-f]{64}$/);

const originSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("human"), author: z.string().min(1) }),
  z.strictObject({ kind: z.literal("ai"), tool: z.string().min(1), method: z.string().min(1) }),
  z.strictObject({
    kind: z.literal("external"),
    author: z.string().min(1),
    url: z.url(),
    version: z.string().min(1),
    licenseFile: z.string().min(1),
    /** 내려받은 파일의 해시. 출처 표기 없이 고친 파일을 잡아낸다. */
    sha256,
  }),
]);

const assetSchema = z.strictObject({
  id: z.string().regex(/^(item|actor|prop|env|icon)\/[a-z0-9]+(-[a-z0-9]+)*$/, "id는 분류/소문자-이름 형식입니다"),
  name: z.string().min(1),
  tier: z.enum(["icon", "S", "M", "L", "XL"]),
  file: z.string().min(1),
  license: z.enum(ALLOWED_LICENSES),
  /** draft: 시안. approved: 게임에 넣기로 승인됨. retired: 더 쓰지 않지만 id를 재사용하지 않으려고 남김 */
  status: z.enum(["draft", "approved", "retired"]),
  origin: originSchema,
}).superRefine((asset, ctx) => {
  if ((asset.tier === "icon") !== asset.id.startsWith("icon/")) {
    ctx.addIssue({ code: "custom", message: "icon 분류와 icon 등급은 함께 써야 합니다" });
  }
  if (asset.origin.kind === "external" && asset.license === "project") {
    ctx.addIssue({ code: "custom", message: "외부 에셋에는 원래 라이선스를 적어야 합니다" });
  }
});
export type Asset = z.infer<typeof assetSchema>;

export const catalogSchema = z.strictObject({ version: z.literal(1), assets: z.array(assetSchema) });
export type Catalog = z.infer<typeof catalogSchema>;

export const categoryOf = (asset: Asset): Category => {
  const category = CATEGORIES.find((c) => asset.id.startsWith(`${c}/`));
  if (!category) throw new Error(`분류를 알 수 없는 id: ${asset.id}`);
  return category;
};
