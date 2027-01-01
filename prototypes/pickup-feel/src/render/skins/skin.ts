import type { Drawing } from '../../data/objects';

export const SKIN_IDS = ['poster', 'pencil'] as const;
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
  /** unit은 그림에서 1이 몇 픽셀인지. seed가 같으면 손떨림도 같다. */
  readonly paint: (pen: CanvasRenderingContext2D, drawing: Drawing, unit: number, seed: number) => void;
  /** TILE 크기의 이어지는 바닥. */
  readonly paintGround: (pen: CanvasRenderingContext2D) => void;
}
