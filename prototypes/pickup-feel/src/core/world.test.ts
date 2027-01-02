import { describe, expect, it } from 'vitest';
import { KINDS } from '../data/kinds';
import { MODES, TUNING } from '../data/tuning';
import { runBot } from './bot';
import { Progress, statsFor } from './progress';
import { World, type StepInput, type WorldEvent } from './world';

const STILL: StepInput = { moveX: 0, moveY: 0 };
const strong = statsFor({ range: 6, speed: 5, helper: 3, capacity: 5 });

function play(world: World, seconds: number): WorldEvent[] {
  const events: WorldEvent[] = [];
  for (let step = 0; step < seconds * 60; step++) {
    const turn = Math.sqrt(step) * 0.16;
    events.push(...world.step({ moveX: Math.cos(turn), moveY: Math.sin(turn) }));
  }
  return events;
}

describe.each(MODES)('%s', (mode) => {
  it('같은 시드와 입력이면 결과가 같다', () => {
    const runs = [0, 1].map(() => {
      const world = new World(mode, 7);
      world.stats = strong;
      play(world, 15);
      return world;
    });
    expect(runs[1].collected).toBe(runs[0].collected);
    expect(runs[1].x).toEqual(runs[0].x);
  });

  it('물건 수가 보존되고, 획득은 한 번씩만 세며, 주운 자리는 다시 채워진다', () => {
    const world = new World(mode, 7);
    world.stats = strong;
    const collected = play(world, 40).filter((event) => event.type === 'collect').length;
    expect(collected).toBe(world.collected);
    expect(collected + world.carried.length).toBeGreaterThan(0);
    for (let step = 0; step < 60 * 20; step++) world.step(STILL);
    let onFloor = 0;
    world.grid.forEachInRect(0, 0, world.size, world.size, () => onFloor++);
    expect(onFloor + world.carried.length).toBe(world.count);
    expect(world.x.every(Number.isFinite) && world.y.every(Number.isFinite)).toBe(true);
  });

  it('움직이면 저절로 모으고, 멈추면 더 모으지 않는다', () => {
    const world = new World(mode, 7);
    world.stats = strong;
    play(world, 5);
    const held = (): number => world.collected + world.carried.length + world.active.length;
    for (let step = 0; step < 120; step++) world.step(STILL);
    const settled = held();
    expect(settled).toBeGreaterThan(0);
    for (let step = 0; step < 300; step++) world.step(STILL);
    expect(held()).toBe(settled);
  });

  it('벽 밖으로 나가지 않는다', () => {
    const world = new World(mode, 1, 500);
    for (let step = 0; step < 2400; step++) world.step({ moveX: 1, moveY: 1 });
    expect(Math.max(world.player.x, world.player.y)).toBeLessThanOrEqual(world.size);
  });

  it('봇: 첫 강화 1분 이내, 목표까지 14~30분, 강화 간격은 2분 이내', () => {
    const { finishedAt, purchases } = runBot(mode, 20270101, 40 * 60);
    expect(purchases[0].second).toBeLessThan(60);
    expect(finishedAt ?? Infinity).toBeGreaterThan(14 * 60);
    expect(finishedAt ?? Infinity).toBeLessThan(30 * 60);
    const gaps = purchases.slice(1).map((purchase, index) => purchase.second - purchases[index].second);
    expect(Math.max(...gaps)).toBeLessThan(120);
  });
});

it('매달기: 한도를 넘지 않고, 수거함에 닿아야 획득한다', () => {
  const world = new World('trail', 3, TUNING.world.itemCount);
  const events = play(world, 60);
  expect(world.carried.length).toBeLessThanOrEqual(world.stats.capacity);
  if (!events.some((event) => event.type === 'unload')) expect(world.collected).toBe(0);
  expect(events.some((event) => event.type === 'attach')).toBe(true);
});

it('강화: 코인이 모자라면 그대로이고, 음수가 되지 않는다', () => {
  const progress = new Progress('direct');
  expect(progress.buy('range')).toBe(false);
  expect(progress.levels.range).toBe(0);
  progress.coins = progress.cost('range');
  expect(progress.buy('range')).toBe(true);
  expect(progress.coins).toBe(0);
  progress.coins = 1e9;
  expect(progress.buy('capacity')).toBe(false);
  while (progress.buy('range'));
  expect(progress.levels.range).toBe(TUNING.upgrades.range.max);
});

it('처음에는 한 종류만 나오고, 정해진 만큼 모으면 다음 종류가 더해진다', () => {
  const world = new World('direct', 5);
  expect(new Set(world.kind)).toEqual(new Set([0]));
  expect(world.rare.some((value) => value === 1)).toBe(false);
  world.stats = strong;
  const unlocks = play(world, 60).filter((event) => event.type === 'unlock');
  expect(world.collected).toBeGreaterThanOrEqual(KINDS[1].unlockAt);
  expect(unlocks.map((event) => event.kind)).toEqual(KINDS.slice(1).filter((kind) => kind.unlockAt <= world.collected).map((_, index) => index + 1));
  expect(Math.max(...world.kind)).toBe(world.unlocked - 1);
});

it('중간부터 시작하면 그때까지 열린 종류가 함께 나온다', () => {
  const world = new World('direct', 5, TUNING.world.itemCount, KINDS[3].unlockAt);
  expect(world.unlocked).toBe(4);
  expect(new Set(world.kind).size).toBe(4);
});
