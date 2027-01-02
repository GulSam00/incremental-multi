import { OBJECTS, type Drawing } from './objects';

/** 물건 한 종류의 규칙. 무거울수록 늦게 나오고, 천천히 끌려오고, 수당이 크다. */
export interface Kind {
  readonly drawing: Drawing;
  /** 이만큼 모으면 골목에 나타난다. */
  readonly unlockAt: number;
  /** kg. 끌려오는 속도를 정한다. */
  readonly weight: number;
  readonly value: number;
  /** 나오는 비율. 서로의 크기만 비교한다. */
  readonly share: number;
  /** 보이는 반지름(게임 좌표). */
  readonly radius: number;
}

/** 처음에는 한 종류만 나오고, 모을수록 무거운 것이 한 종류씩 더해진다. 수치는 모두 가정이다. */
export const KINDS: readonly Kind[] = [
  { drawing: OBJECTS.can, unlockAt: 0, weight: 0.1, value: 1, share: 10, radius: 11 },
  { drawing: OBJECTS.bottle, unlockAt: 200, weight: 0.4, value: 2, share: 6, radius: 12 },
  { drawing: OBJECTS.mug, unlockAt: 800, weight: 0.6, value: 3, share: 4, radius: 14 },
  { drawing: OBJECTS.pan, unlockAt: 2_000, weight: 1.5, value: 4, share: 3, radius: 16 },
  { drawing: OBJECTS.radio, unlockAt: 5_000, weight: 3, value: 6, share: 2.4, radius: 16 },
  { drawing: OBJECTS.pot, unlockAt: 10_000, weight: 5, value: 8, share: 2, radius: 16 },
  { drawing: OBJECTS.suitcase, unlockAt: 17_000, weight: 10, value: 12, share: 1.2, radius: 24 },
  { drawing: OBJECTS.tire, unlockAt: 26_000, weight: 15, value: 16, share: 1, radius: 25 },
  { drawing: OBJECTS.tv, unlockAt: 38_000, weight: 25, value: 22, share: 0.8, radius: 26 },
  { drawing: OBJECTS.bathtub, unlockAt: 52_000, weight: 60, value: 35, share: 0.6, radius: 30 },
];

/** 가장 가벼운 것 0, 가장 무거운 것 1. 소리의 높이와 튀는 양도 이 값을 쓴다. */
export const heaviness = (kind: Kind): number => Math.log(kind.weight / KINDS[0].weight) / Math.log(KINDS[KINDS.length - 1].weight / KINDS[0].weight);
