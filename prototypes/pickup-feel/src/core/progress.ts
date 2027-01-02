import { TUNING, noLevels, type Levels, type Mode, type Upgrade } from '../data/tuning';

export interface Stats { range: number; speed: number; helper: number; capacity: number }

export function statAt(upgrade: Upgrade, level: number): number {
  const rule = TUNING.upgrades[upgrade];
  return upgrade === 'helper' ? rule.base + level : rule.base * rule.growth ** level;
}

export function statsFor(levels: Levels): Stats {
  return {
    range: statAt('range', levels.range),
    speed: statAt('speed', levels.speed),
    helper: statAt('helper', levels.helper),
    capacity: Math.round(statAt('capacity', levels.capacity)),
  };
}

/** 코인과 강화 단계. 화면을 모른다. */
export class Progress {
  coins = 0;
  constructor(readonly mode: Mode, readonly levels: Levels = noLevels()) {}

  available(upgrade: Upgrade): boolean {
    return (upgrade !== 'capacity' || this.mode === 'trail') && this.levels[upgrade] < TUNING.upgrades[upgrade].max;
  }

  cost(upgrade: Upgrade): number {
    const rule = TUNING.upgrades[upgrade];
    return Math.round(rule.cost * rule.costGrowth ** this.levels[upgrade]);
  }

  /** 살 수 없으면 아무것도 바꾸지 않고 false. 코인은 음수가 되지 않는다. */
  buy(upgrade: Upgrade): boolean {
    const cost = this.cost(upgrade);
    if (!this.available(upgrade) || this.coins < cost) return false;
    this.coins -= cost;
    this.levels[upgrade] += 1;
    return true;
  }
}
