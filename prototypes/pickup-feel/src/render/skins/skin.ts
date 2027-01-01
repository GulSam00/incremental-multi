import type { Drawing } from '../../data/objects';

export const SKIN_IDS = ['pixel', 'poster', 'pencil'] as const;
export type SkinId = (typeof SKIN_IDS)[number];

/** 바닥 무늬 한 칸의 크기(게임 좌표). 이 크기로 이어 붙인다. */
export const TILE = 800;

/** 화풍 하나. 규칙과 배치는 모르고, 같은 원본을 어떻게 칠할지만 안다. */
export interface Skin {
  readonly name: string;
  readonly outside: number;
  readonly ink: number;
  readonly accent: number;
  readonly paper: number;
  /** 줍는 범위와 집게의 색. */
  readonly reach: number;
  /** 도트 화풍에서 점 하나의 크기(게임 좌표). 있으면 그림을 실제 크기로 굽고 방향마다 따로 그린다. */
  readonly dot?: number;
  /** unit은 그림에서 1이 몇 픽셀인지. seed가 같으면 손떨림도 같다. angle은 그려 둘 방향. */
  readonly paint: (pen: CanvasRenderingContext2D, drawing: Drawing, unit: number, seed: number, angle: number) => void;
  /** TILE 크기의 이어지는 바닥. 도트 화풍은 TILE/dot 크기다. */
  readonly paintGround: (pen: CanvasRenderingContext2D) => void;
}
