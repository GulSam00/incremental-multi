/** 손맛과 성장을 정하는 수치. 단위는 px, 초. 규칙 코드에는 숫자를 직접 쓰지 않는다. */
export const MODES = ['direct', 'trail'] as const;
/** direct는 주우면 바로 획득, trail은 꼬리에 매달았다가 수거함에서 획득. */
export type Mode = (typeof MODES)[number];

export const UPGRADES = ['range', 'speed', 'helper', 'capacity'] as const;
export type Upgrade = (typeof UPGRADES)[number];
export type Levels = Record<Upgrade, number>;

export const TUNING = {
  stepSeconds: 1 / 60,
  goal: 40_000,
  world: { size: 4000, itemCount: 8_000, cell: 64, clusterCount: 75, clusterShare: 0.6, clusterSpread: 125, startClear: 60, respawnSeconds: 15, respawnDistance: 800 },
  player: { radius: 17, response: 14 },
  /** share는 합이 1. drag가 클수록 늦게 끌려온다. value는 코인. */
  sizes: [
    { radius: 7, share: 0.72, drag: 1, value: 1 },
    { radius: 11, share: 0.23, drag: 1.35, value: 3 },
    { radius: 19, share: 0.05, drag: 2, value: 10 },
  ],
  rare: { chance: 1 / 150, value: 40 },
  pull: { startSpeed: 90, acceleration: 1900, maxSpeed: 950, recoil: 70, recoilSeconds: 0.07 },
  trail: { spacing: 13, lead: 30, follow: 16, slowdownAtFull: 0.1, unloadPerSecond: 110, rowsAtFull: 26 },
  helper: { reach: 20, speedRatio: 1.5, leash: 210, radius: 8 },
  /** 수거함은 격자로 놓는다. */
  depot: { radius: 46, reach: 90, perSide: 4 },
  upgrades: {
    range: { base: 26, growth: 1.14, cost: 25, costGrowth: 1.74, max: 14 },
    speed: { base: 125, growth: 1.06, cost: 40, costGrowth: 1.74, max: 12 },
    helper: { base: 0, growth: 1, cost: 250, costGrowth: 2.3, max: 6 },
    capacity: { base: 30, growth: 1.34, cost: 30, costGrowth: 1.7, max: 12 },
  },
} as const;

export const noLevels = (): Levels => ({ range: 0, speed: 0, helper: 0, capacity: 0 });

/** 성장 전후를 바로 비교하는 출발점. 봇이 그 무렵 도달한 단계를 옮긴 값이며 정확한 시각은 사람마다 다르다. */
export interface Preset { readonly name: string; readonly levels: Levels; readonly coins: number; readonly collected: number }
export const PRESETS = {
  start: { name: '시작', levels: noLevels(), coins: 0, collected: 0 },
  middle: { name: '5분쯤', levels: { range: 7, speed: 6, helper: 2, capacity: 6 }, coins: 300, collected: 4_000 },
  late: { name: '20분쯤', levels: { range: 10, speed: 10, helper: 5, capacity: 10 }, coins: 5_000, collected: 33_000 },
} satisfies Record<string, Preset>;
export type PresetName = keyof typeof PRESETS;
