/** 손맛을 정하는 수치. 단위는 px, 초. 규칙 코드에는 숫자를 직접 쓰지 않는다. */
export const MODES = ['magnet', 'push', 'trail'] as const;
export type Mode = (typeof MODES)[number];

export const TUNING = {
  stepSeconds: 1 / 60,
  world: { size: 4000, itemCount: 10_000, cell: 32, clusterCount: 70, clusterShare: 0.6, clusterSpread: 120, startClear: 90 },
  player: { radius: 17, speed: 235, response: 14 },
  /** share는 합이 1. drag가 클수록 늦게 끌려온다. */
  sizes: [
    { radius: 7, share: 0.72, drag: 1 },
    { radius: 11, share: 0.23, drag: 1.35 },
    { radius: 19, share: 0.05, drag: 2 },
  ],
  rareChance: 1 / 150,
  pull: { startSpeed: 90, acceleration: 1900, maxSpeed: 950, recoil: 70, recoilSeconds: 0.07 },
  magnet: { range: 64 },
  push: { reach: 30, zoneBase: 34, zonePerRoot: 5.2, zoneMax: 104, grip: 0.985, gather: 1.6, turnRate: 7, scoopMargin: 26, minScoop: 62, spread: 0.48 },
  trail: { range: 44, capacity: 200, perRow: 5, spacing: 13, lead: 30, follow: 16, slowdownAtFull: 0.25, unloadPerSecond: 110 },
  depot: { radius: 46, reach: 86, inset: 1000 },
} as const;
