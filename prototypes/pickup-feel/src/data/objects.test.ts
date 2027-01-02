import { describe, expect, it } from 'vitest';
import { KINDS, heaviness } from './kinds';
import { ARROW, RARE, SHOE, TRAINEE, TRUCK, WORKER, type Drawing, type Part } from './objects';
import { TUNING } from './tuning';

const all: readonly Drawing[] = [...KINDS.map((kind) => kind.drawing), RARE, WORKER, TRAINEE, SHOE, TRUCK, ARROW];
const LIMIT = 1.01;
/** 이보다 작으면 도트로 구웠을 때 무엇인지 알아볼 수 없다. */
const MIN_RADIUS = 11;

function corners(part: Part): readonly number[] {
  if (part.kind === 'rect') return [part.x, part.y, part.x + part.w, part.y + part.h];
  if (part.kind === 'oval') return [part.x - part.rx, part.y - part.ry, part.x + part.rx, part.y + part.ry];
  return part.points;
}

/** 그림 원본이 규격을 벗어나면 여기서 멈춘다. 색 자리와 조각 종류는 타입이 막는다. */
describe('그림 원본', () => {
  it('이름이 겹치지 않는다', () => {
    expect(new Set(all.map((drawing) => drawing.name)).size).toBe(all.length);
  });
  it.each(all.map((drawing) => [drawing.name, drawing] as const))('%s: 규격 안에 그리고 색은 일곱 가지까지만 쓴다', (_name, drawing) => {
    for (const value of drawing.parts.flatMap(corners)) expect(Math.abs(value)).toBeLessThanOrEqual(LIMIT);
    for (const part of drawing.parts) if (part.kind === 'poly' || part.kind === 'line') expect(part.points.length % 2).toBe(0);
    expect(new Set(drawing.parts.map((part) => part.color)).size).toBeLessThanOrEqual(7);
  });
});

describe('물건이 더해지는 순서', () => {
  it('한 종류로 시작하고, 뒤로 갈수록 무겁고 값지다', () => {
    expect(KINDS.filter((kind) => kind.unlockAt === 0)).toHaveLength(1);
    KINDS.slice(1).forEach((kind, index) => {
      const before = KINDS[index];
      expect(kind.unlockAt).toBeGreaterThan(before.unlockAt);
      expect(kind.weight).toBeGreaterThan(before.weight);
      expect(kind.value).toBeGreaterThan(before.value);
    });
    expect(heaviness(KINDS[0])).toBe(0);
    expect(heaviness(KINDS[KINDS.length - 1])).toBe(1);
  });
  it('모든 종류가 목표 전에 나오고, 알아볼 수 있는 크기다', () => {
    for (const kind of KINDS) {
      expect(kind.unlockAt).toBeLessThan(TUNING.goal);
      expect(kind.radius).toBeGreaterThanOrEqual(MIN_RADIUS);
    }
  });
});
