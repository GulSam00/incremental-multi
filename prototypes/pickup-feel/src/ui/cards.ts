import type { Progress } from '../core/progress';
import { statAt } from '../core/progress';
import { TUNING, UPGRADES, type Mode, type Upgrade } from '../data/tuning';

const TEXT: Readonly<Record<Upgrade, { name: string; show: (value: number) => string }>> = {
  range: { name: '줍는 범위', show: (value) => `${Math.round(value)}` },
  speed: { name: '이동 속도', show: (value) => `${Math.round(value)}` },
  helper: { name: '도우미', show: (value) => `${value}` },
  capacity: { name: '매다는 양', show: (value) => `${Math.round(value)}` },
};
export const upgradeName = (upgrade: Upgrade): string => TEXT[upgrade].name;

interface Card { readonly button: HTMLButtonElement; readonly change: HTMLElement; readonly cost: HTMLElement; readonly bar: HTMLElement }

/** 강화 카드. 지금 값 → 산 뒤의 값, 가격, 얼마나 모였는지를 보여준다. */
export class UpgradeCards {
  private readonly cards = new Map<Upgrade, Card>();

  constructor(parent: HTMLElement, onBuy: (upgrade: Upgrade) => void) {
    for (const upgrade of UPGRADES) {
      const make = (tag: 'strong' | 'span' | 'i', className: string): HTMLElement => Object.assign(document.createElement(tag), { className });
      const button = Object.assign(document.createElement('button'), { type: 'button', id: `buy-${upgrade}` });
      const name = Object.assign(make('span', 'name'), { textContent: TEXT[upgrade].name });
      const change = make('strong', 'change');
      const cost = make('span', 'cost');
      const bar = make('i', 'bar');
      button.append(bar, name, change, cost);
      button.addEventListener('click', () => onBuy(upgrade));
      parent.append(button);
      this.cards.set(upgrade, { button, change, cost, bar });
    }
  }

  show(progress: Progress, mode: Mode): void {
    for (const [upgrade, card] of this.cards) {
      const level = progress.levels[upgrade];
      const full = level >= TUNING.upgrades[upgrade].max;
      const cost = progress.cost(upgrade);
      const ready = progress.available(upgrade) && progress.coins >= cost;
      const { show } = TEXT[upgrade];
      card.button.hidden = upgrade === 'capacity' && mode !== 'trail';
      card.button.classList.toggle('ready', ready);
      // disabled로 막으면 초점이 사라지므로, 상태만 알리고 구매 규칙이 거절한다.
      card.button.setAttribute('aria-disabled', String(!ready));
      setText(card.change, full ? show(statAt(upgrade, level)) : `${show(statAt(upgrade, level))} → ${show(statAt(upgrade, level + 1))}`);
      setText(card.cost, full ? '최대' : `${formatNumber(cost)}코인`);
      card.bar.style.transform = `scaleX(${full ? 0 : Math.min(1, progress.coins / cost).toFixed(3)})`;
    }
  }
}

export function setText(element: HTMLElement, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

/** 좁은 카드에서 넘치지 않게 1만부터 줄여 쓴다. */
export function formatNumber(value: number): string {
  const whole = Math.floor(value);
  return whole < 10_000 ? whole.toLocaleString('ko-KR') : `${(Math.floor(whole / 1000) / 10).toLocaleString('ko-KR')}만`;
}
