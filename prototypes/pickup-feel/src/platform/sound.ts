import type { WorldEvent } from '../core/world';

/** 연달아 주울수록 한 음씩 올라간다. 5음계라 겹쳐도 불협화음이 적다. */
const SCALE = [0, 2, 4, 7, 9] as const;
const TOP_NOTE = 17;

export class Sound {
  enabled = true;
  private context: AudioContext | undefined;
  private output: AudioNode | undefined;
  private streak = 0;
  private lastPickup = 0;
  private lastNote = 0;

  /** 브라우저는 사용자가 누른 순간에만 소리를 허용한다. 막히면 소리 없이 계속한다. */
  unlock(): void {
    try {
      if (this.context === undefined) {
        const context = new AudioContext();
        const limiter = context.createDynamicsCompressor();
        const volume = context.createGain();
        volume.gain.value = 0.5;
        volume.connect(limiter).connect(context.destination);
        this.context = context;
        this.output = volume;
      }
      if (this.context.state !== 'running') void this.context.resume().catch((error: unknown) => this.giveUp(error));
    } catch (error: unknown) {
      this.giveUp(error);
    }
  }

  private giveUp(error: unknown): void {
    console.warn('소리를 켤 수 없어 무음으로 진행합니다.', error);
  }

  react(events: readonly WorldEvent[]): void {
    const { context } = this;
    if (!this.enabled || context === undefined || context.state !== 'running') return;
    const now = context.currentTime;
    for (const event of events) {
      if (event.type === 'collect' || event.type === 'attach') {
        if (now - this.lastPickup > 0.45) this.streak = 0;
        this.lastPickup = now;
        if (event.rare) for (let step = 0; step < 4; step++) this.note(now + step * 0.06, 12 + step, 0.22, 'triangle', 0.3);
        // 한꺼번에 수십 개가 들어와도 귀가 아프지 않게 간격을 둔다.
        if (now - this.lastNote < 0.032) continue;
        this.lastNote = now;
        if (event.type === 'attach') this.note(now, 2 + (this.streak++ % 3), 0.05, 'square', 0.05);
        else this.note(now, Math.min(TOP_NOTE, Math.floor(this.streak++ / 2)) - Math.round(event.heavy * 6), 0.09 + event.heavy * 0.09, 'triangle', 0.2);
      } else if (event.type === 'unlock') {
        for (let step = 0; step < 3; step++) this.note(now + step * 0.1, 7 + step * 3, 0.35, 'triangle', 0.3);
      } else if (event.type === 'unload') {
        this.sweep(now, Math.min(1, event.count / 80));
      } else {
        this.note(now, -6, 0.16, 'square', 0.07);
      }
    }
  }

  /** 강화: 줍는 소리와 헷갈리지 않게 두 음이 겹쳐 올라간다. */
  upgraded(): void {
    const { context } = this;
    if (!this.enabled || context === undefined || context.state !== 'running') return;
    for (let step = 0; step < 3; step++) this.note(context.currentTime + step * 0.07, 5 + step * 2, 0.3, 'triangle', 0.28);
    this.sweep(context.currentTime, 0.6);
  }

  private note(at: number, step: number, length: number, wave: OscillatorType, loudness: number): void {
    const { context, output } = this;
    if (context === undefined || output === undefined) return;
    const octave = Math.floor(step / SCALE.length);
    const degree = SCALE[step - octave * SCALE.length];
    const pitch = 330 * 2 ** (octave + degree / 12);
    const voice = context.createOscillator();
    const gain = context.createGain();
    voice.type = wave;
    voice.frequency.setValueAtTime(pitch * 0.82, at);
    voice.frequency.exponentialRampToValueAtTime(pitch, at + 0.02);
    gain.gain.setValueAtTime(loudness, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + length);
    voice.connect(gain).connect(output);
    voice.start(at);
    voice.stop(at + length + 0.02);
  }

  private sweep(at: number, strength: number): void {
    const { context, output } = this;
    if (context === undefined || output === undefined) return;
    const voice = context.createOscillator();
    const gain = context.createGain();
    voice.frequency.setValueAtTime(90, at);
    voice.frequency.exponentialRampToValueAtTime(240 + strength * 260, at + 0.16);
    gain.gain.setValueAtTime(0.18 + strength * 0.3, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.24);
    voice.connect(gain).connect(output);
    voice.start(at);
    voice.stop(at + 0.26);
  }
}
