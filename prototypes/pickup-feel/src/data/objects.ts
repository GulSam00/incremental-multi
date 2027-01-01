/**
 * 그림의 원본. 모양과 '무슨 색 자리인지'만 적고, 실제 색과 질감은 화풍(render/skins)이 정한다.
 * 그래서 물건을 하나 더하면 모든 화풍에 함께 생기고, 화풍을 더해도 물건을 다시 그리지 않는다.
 * 좌표는 중심이 0, 가장자리가 ±1.
 */
export const COLOR_SLOTS = ['red', 'blue', 'yellow', 'green', 'cream', 'dark', 'metal', 'gold'] as const;
export type ColorSlot = (typeof COLOR_SLOTS)[number];

export type Part =
  | { readonly kind: 'rect'; readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly round: number; readonly color: ColorSlot }
  | { readonly kind: 'oval'; readonly x: number; readonly y: number; readonly rx: number; readonly ry: number; readonly color: ColorSlot }
  | { readonly kind: 'poly'; readonly points: readonly number[]; readonly color: ColorSlot }
  | { readonly kind: 'line'; readonly points: readonly number[]; readonly width: number; readonly color: ColorSlot };

export interface Drawing { readonly name: string; readonly parts: readonly Part[] }

/** 왼쪽 위 모서리와 크기로 적는다. */
const rect = (color: ColorSlot, x: number, y: number, w: number, h: number, round = 0): Part => ({ kind: 'rect', color, x, y, w, h, round });
const oval = (color: ColorSlot, x: number, y: number, rx: number, ry = rx): Part => ({ kind: 'oval', color, x, y, rx, ry });
const poly = (color: ColorSlot, ...points: number[]): Part => ({ kind: 'poly', color, points });
const line = (color: ColorSlot, width: number, ...points: number[]): Part => ({ kind: 'line', color, width, points });

/** 크기 단계마다 같은 수를 둔다. 순서는 tuning.ts의 sizes와 같다. */
export const SHAPES_PER_SIZE = 6;
export const OBJECTS: readonly (readonly Drawing[])[] = [
  [
    { name: '음료 캔', parts: [rect('red', -0.55, -0.9, 1.1, 1.8, 0.2), rect('metal', -0.55, -0.95, 1.1, 0.28, 0.1), rect('cream', -0.55, -0.15, 1.1, 0.45)] },
    { name: '병뚜껑', parts: [oval('yellow', 0, 0, 0.85), oval('cream', 0, 0, 0.45)] },
    { name: '종이컵', parts: [poly('cream', -0.75, -0.8, 0.75, -0.8, 0.5, 0.95, -0.5, 0.95), poly('green', -0.66, -0.2, 0.66, -0.2, 0.58, 0.4, -0.58, 0.4)] },
    { name: '건전지', parts: [rect('metal', -0.22, -1, 0.44, 0.3), rect('dark', -0.48, -0.78, 0.96, 1.7, 0.12), rect('yellow', -0.48, -0.78, 0.96, 0.6, 0.12)] },
    { name: '유리병', parts: [rect('green', -0.5, -0.25, 1, 1.2, 0.25), rect('green', -0.2, -0.95, 0.4, 0.9, 0.08), rect('cream', -0.5, 0.15, 1, 0.42)] },
    { name: '편지 봉투', parts: [rect('cream', -0.95, -0.62, 1.9, 1.24, 0.06), line('red', 0.14, -0.9, -0.55, 0, 0.15, 0.9, -0.55)] },
  ],
  [
    { name: '라디오', parts: [line('dark', 0.09, 0.45, -0.5, 0.85, -1), rect('red', -0.98, -0.55, 1.96, 1.3, 0.18), oval('dark', -0.42, 0.12, 0.4), oval('metal', -0.42, 0.12, 0.2), rect('cream', 0.14, -0.3, 0.66, 0.32), oval('cream', 0.32, 0.4, 0.13), oval('cream', 0.66, 0.4, 0.13)] },
    { name: '머그컵', parts: [line('blue', 0.2, 0.5, -0.35, 0.92, -0.3, 0.92, 0.35, 0.5, 0.4), rect('blue', -0.8, -0.75, 1.35, 1.6, 0.2), rect('cream', -0.66, -0.66, 1.07, 0.24, 0.12), oval('cream', -0.12, 0.25, 0.28)] },
    { name: '펼친 우산', parts: [poly('yellow', 0.95, 0.39, 0.39, 0.95, -0.39, 0.95, -0.95, 0.39, -0.95, -0.39, -0.39, -0.95, 0.39, -0.95, 0.95, -0.39), poly('red', 0, 0, 0.95, 0.39, 0.39, 0.95), poly('red', 0, 0, -0.39, 0.95, -0.95, 0.39), poly('red', 0, 0, -0.95, -0.39, -0.39, -0.95), poly('red', 0, 0, 0.39, -0.95, 0.95, -0.39), oval('dark', 0, 0, 0.1)] },
    { name: '공', parts: [oval('cream', 0, 0, 0.92), poly('dark', 0, -0.36, 0.34, -0.11, 0.21, 0.29, -0.21, 0.29, -0.34, -0.11), line('dark', 0.09, 0, -0.36, 0, -0.88), line('dark', 0.09, 0.34, -0.11, 0.84, -0.28), line('dark', 0.09, 0.21, 0.29, 0.5, 0.72), line('dark', 0.09, -0.21, 0.29, -0.5, 0.72), line('dark', 0.09, -0.34, -0.11, -0.84, -0.28)] },
    { name: '프라이팬', parts: [rect('red', 0.35, -0.14, 0.64, 0.28, 0.12), oval('dark', -0.3, 0, 0.68), oval('metal', -0.3, 0, 0.48)] },
    { name: '화분', parts: [oval('green', -0.35, -0.5, 0.4, 0.3), oval('green', 0.38, -0.55, 0.4, 0.3), oval('green', 0, -0.7, 0.28, 0.3), poly('red', -0.55, 0, 0.55, 0, 0.4, 0.95, -0.4, 0.95), rect('red', -0.68, -0.18, 1.36, 0.34, 0.06)] },
  ],
  [
    { name: '타이어', parts: [oval('dark', 0, 0, 0.98), oval('metal', 0, 0, 0.56), oval('dark', 0, 0, 0.2), line('dark', 0.1, -0.5, 0, 0.5, 0), line('dark', 0.1, 0, -0.5, 0, 0.5)] },
    { name: '의자', parts: [line('dark', 0.12, -0.55, 0.3, -0.62, 1), line('dark', 0.12, 0.55, 0.3, 0.62, 1), rect('yellow', -0.6, -1, 1.2, 0.85, 0.2), rect('yellow', -0.75, 0.05, 1.5, 0.38, 0.14), line('dark', 0.1, -0.35, -0.15, -0.35, 0.08), line('dark', 0.1, 0.35, -0.15, 0.35, 0.08)] },
    { name: '텔레비전', parts: [line('dark', 0.07, -0.05, -0.6, -0.5, -1), line('dark', 0.07, 0.05, -0.6, 0.5, -1), rect('blue', -1, -0.62, 2, 1.45, 0.16), rect('cream', -0.84, -0.45, 1.25, 1.1, 0.22), oval('yellow', 0.7, -0.22, 0.14), oval('yellow', 0.7, 0.14, 0.14), rect('dark', 0.56, 0.42, 0.3, 0.1)] },
    { name: '욕조', parts: [rect('cream', -1, -0.62, 2, 1.24, 0.5), rect('blue', -0.8, -0.43, 1.6, 0.86, 0.38), oval('dark', 0.5, 0, 0.1), rect('metal', 0.72, -0.14, 0.27, 0.28, 0.06)] },
    { name: '여행 가방', parts: [line('dark', 0.13, -0.3, -0.6, -0.3, -0.92, 0.3, -0.92, 0.3, -0.6), rect('green', -0.95, -0.62, 1.9, 1.45, 0.16), rect('dark', -0.62, -0.62, 0.18, 1.45), rect('dark', 0.44, -0.62, 0.18, 1.45), rect('yellow', -0.24, -0.05, 0.48, 0.38, 0.04)] },
    { name: '안전 고깔', parts: [rect('dark', -0.92, 0.62, 1.84, 0.32, 0.08), poly('red', -0.16, -1, 0.16, -1, 0.62, 0.66, -0.62, 0.66), poly('cream', -0.29, -0.45, 0.29, -0.45, 0.43, 0.05, -0.43, 0.05)] },
  ],
];

/** 드물게 나오는 물건. */
export const RARE: Drawing = { name: '금 트로피', parts: [line('gold', 0.16, -0.5, -0.65, -0.92, -0.6, -0.8, -0.1, -0.35, 0), line('gold', 0.16, 0.5, -0.65, 0.92, -0.6, 0.8, -0.1, 0.35, 0), poly('gold', -0.58, -0.9, 0.58, -0.9, 0.42, 0, 0.12, 0.28, -0.12, 0.28, -0.42, 0), rect('gold', -0.13, 0.15, 0.26, 0.45), rect('dark', -0.5, 0.56, 1, 0.38, 0.06), oval('cream', 0, -0.45, 0.17)] };

/** 위에서 본 청소부. 오른쪽이 앞이다. 등에 멘 수거통으로 물건이 들어온다. */
export const WORKER: Drawing = { name: '청소부', parts: [
  oval('red', 0.02, 0, 0.36, 0.74),
  rect('cream', -0.32, -0.56, 0.68, 0.13), rect('cream', -0.32, 0.43, 0.68, 0.13),
  rect('green', -1, -0.56, 0.84, 1.12, 0.12), rect('dark', -0.88, -0.43, 0.6, 0.86, 0.06),
  oval('red', -0.68, -0.17, 0.16), oval('yellow', -0.5, 0.18, 0.18), oval('metal', -0.72, 0.2, 0.12), oval('cream', -0.46, -0.2, 0.13),
  oval('yellow', 0.44, 0, 0.3, 0.32), oval('yellow', 0.18, 0, 0.37), rect('dark', 0.3, -0.11, 0.17, 0.22, 0.04),
] };
export const TRAINEE: Drawing = { name: '후임 직원', parts: [
  oval('blue', -0.05, 0, 0.42, 0.88), rect('cream', -0.42, -0.66, 0.72, 0.16), rect('cream', -0.42, 0.5, 0.72, 0.16),
  oval('green', 0.42, 0, 0.36, 0.38), oval('green', 0.08, 0, 0.46),
] };
export const SHOE: Drawing = { name: '작업화', parts: [rect('dark', -0.9, -0.5, 1.8, 1, 0.45)] };
/** 위에서 본 수거차. 매달고 오기에서 짐을 부리는 곳. */
export const TRUCK: Drawing = { name: '수거차', parts: [
  rect('dark', -0.72, -0.62, 0.36, 1.24, 0.08), rect('dark', 0.5, -0.62, 0.3, 1.24, 0.08),
  rect('green', -1, -0.52, 1.42, 1.04, 0.06), rect('dark', -0.88, -0.4, 1.18, 0.8, 0.04),
  oval('red', -0.55, -0.1, 0.2), oval('yellow', -0.15, 0.13, 0.22), oval('metal', -0.62, 0.22, 0.14), rect('blue', -0.05, -0.3, 0.26, 0.26, 0.04),
  rect('red', 0.46, -0.48, 0.52, 0.96, 0.14), rect('metal', 0.72, -0.38, 0.14, 0.76, 0.05),
] };
