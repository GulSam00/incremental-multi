import { XMLParser, XMLValidator } from "fast-xml-parser";
import type { Category, Palette } from "./schema.ts";

/** 허용 목록 방식이다. 그라데이션, 필터, 텍스트, 이미지, 스크립트는 목록에 없어서 막힌다. */
const ALLOWED_TAGS = new Set(["svg", "g", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon"]);
const ALLOWED_ATTRIBUTES = new Set([
  "xmlns", "viewBox", "width", "height", "transform", "fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin",
  "d", "x", "y", "rx", "ry", "cx", "cy", "r", "x1", "y1", "x2", "y2", "points",
]);

interface SvgRuleInput {
  readonly svg: string;
  readonly category: Category;
  readonly size: number;
  readonly palette: Palette;
}

interface XmlNode { readonly tag: string; readonly attributes: Readonly<Record<string, string>> }

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

function collectNodes(value: unknown): XmlNode[] {
  if (Array.isArray(value)) return value.flatMap(collectNodes);
  if (!isRecord(value)) return [];
  const rawAttributes = value[":@"];
  const attributes = isRecord(rawAttributes)
    ? Object.fromEntries(Object.entries(rawAttributes).map(([key, v]) => [key, String(v)]))
    : {};
  return Object.entries(value)
    .filter(([key]) => key !== ":@" && key !== "#text")
    .flatMap(([tag, children]) => [{ tag, attributes }, ...collectNodes(children)]);
}

const checkColor = (color: string, category: Category, palette: Palette): string | null => {
  if (color === "none") return null;
  if (category === "icon") return color === "currentColor" ? null : `아이콘 색은 currentColor여야 합니다: ${color}`;
  const entry = Object.entries(palette.ramps).find(([, r]) => r.light === color || r.base === color || r.shade === color);
  if (!entry) return `팔레트에 없는 색: ${color}`;
  const [name, ramp] = entry;
  return ramp.reservedFor && !ramp.reservedFor.includes(category)
    ? `${name} 색은 ${ramp.reservedFor.join(", ")} 전용입니다: ${color}`
    : null;
};

/** 규칙을 어긴 내용을 모두 돌려준다. 빈 배열이면 통과. */
export function checkSvg({ svg, category, size, palette }: SvgRuleInput): string[] {
  const valid = XMLValidator.validate(svg);
  if (valid !== true) return [`SVG 문법 오류: ${valid.err.msg} (${valid.err.line}번째 줄)`];

  const parser = new XMLParser({ preserveOrder: true, ignoreAttributes: false, attributeNamePrefix: "", parseAttributeValue: false });
  const nodes = collectNodes(parser.parse(svg));
  const root = nodes[0];
  if (root?.tag !== "svg") return ["최상위 요소가 svg가 아닙니다"];

  const problems = new Set<string>();
  if (root.attributes["viewBox"] !== `0 0 ${size} ${size}`) {
    problems.add(`viewBox는 "0 0 ${size} ${size}"여야 합니다: ${root.attributes["viewBox"] ?? "없음"}`);
  }
  // SVG는 fill을 생략하면 검정이 된다. 팔레트 밖의 검정이 몰래 들어오지 않게 막는다.
  const rootHasPaint = root.attributes["fill"] !== undefined;
  for (const { tag, attributes } of nodes) {
    if (!ALLOWED_TAGS.has(tag)) problems.add(`쓸 수 없는 요소: <${tag}>`);
    if (tag !== "svg" && tag !== "g" && !rootHasPaint && attributes["fill"] === undefined) problems.add(`<${tag}>에 fill이 없습니다`);
    for (const [name, value] of Object.entries(attributes)) {
      if (!ALLOWED_ATTRIBUTES.has(name) && !(category === "icon" && name === "class")) problems.add(`쓸 수 없는 속성: ${name}`);
      if (name === "fill" || name === "stroke") {
        const problem = checkColor(value, category, palette);
        if (problem) problems.add(problem);
      }
    }
  }
  return [...problems];
}
