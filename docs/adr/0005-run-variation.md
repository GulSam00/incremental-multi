# ADR-0005: 회차 변주 생성 방식

- 상태: Proposed
- 날짜: 2026-12-27 (2026-12-28 수정: 제약을 선택사항으로 변경)
- 관련: [GDD 3장](../GDD.md), [ADR-0004](0004-play-modes-and-advantages.md)

## 맥락

기본 구조를 유지하면서 무한히 반복할 수 있어야 한다. 회차마다 전용 시스템을 만들면 제작비가 계속 늘고, 무작위로만 섞으면 불가능하거나 지루한 회차가 나온다.

제약은 선택사항이다(사용자 결정). 제약이 하나도 없는 회차도 정상적인 회차로 다뤄야 한다.

## 선택지

| 방식 | 판단 |
| --- | --- |
| 회차마다 직접 제작 | 품질은 높지만 무한 반복이 불가능 |
| 완전 무작위 | 싸지만 깨지는 조합을 막지 못함 |
| 제약을 직접 만들고 조합은 시드로 생성, 자동 검증 | 제안 |

## 결정

1. 회차는 장소, 물건 구성, 제약 0~3개, 강도, 목표량, 시드로 정의한다.
2. 제약은 `core`의 정해진 확장 지점만 바꾼다. 게임 규칙 곳곳에 제약별 조건문을 넣지 않는다.
3. 같은 시드와 입력이면 결과가 항상 같아야 한다. `core`에서 `Math.random`과 현재 시각을 직접 쓰지 않는다.
4. 의뢰는 서버가 발급한다. 유저가 원하는 의뢰가 나올 때까지 시드를 바꾸는 것을 막는다.
5. 의뢰(`RunOffer`)는 제약 후보만 제시하고, 유저가 0개 이상을 골라 회차(`RunDefinition`)를 시작한다. 서버는 고른 제약이 후보 안에 있고 중복되거나 충돌하지 않는지 확인한다. 시작한 뒤에는 바꿀 수 없다. 끝나기 직전에 제약을 걸어 보상만 받는 것을 막기 위해서다.
6. 시즌은 전원에게 같은 의뢰를 발급하는 것으로 구현한다. 제약 선택은 각자 한다.

### 데이터 형태

```ts
type ConstraintTag = "automation" | "tool" | "capacity" | "vision" | "physics";

interface RunModifiers {
  readonly robotsEnabled: boolean;
  readonly maxToolKinds: number | null; // null이면 제한 없음
  readonly manualRadiusMultiplier: number;
  readonly capacityUpgradesEnabled: boolean;
  readonly visionRadius: number | null; // null이면 전체 시야
}

interface Constraint {
  readonly id: string;
  readonly tags: readonly ConstraintTag[];
  readonly incompatibleWith: readonly string[];
  readonly apply: (modifiers: RunModifiers) => RunModifiers;
}

interface RunOffer {
  readonly offerId: string;
  readonly rulesVersion: number;
  readonly seed: number;
  readonly placeId: string;
  readonly itemMixId: string;
  readonly offeredConstraintIds: readonly string[]; // 고를 수 있는 후보, 강도에 따라 1~3개
  readonly intensity: number; // 1~20
  readonly targetCount: number; // 안전한 정수 범위 안의 값
}

interface RunDefinition {
  readonly offerId: string;
  readonly rulesVersion: number;
  readonly seed: number;
  readonly placeId: string;
  readonly itemMixId: string;
  readonly constraintIds: readonly string[]; // 유저가 고른 제약. 빈 배열이면 제약 없음. 정렬된 순서로 적용
  readonly intensity: number; // 1~20
  readonly targetCount: number; // 안전한 정수 범위 안의 값
}
```

정리는 추가하지 않을 수도 있는 부가 모드이므로 분류용 태그나 필드를 미리 넣지 않는다. 추가하기로 정하면 그때 별도 모듈로 만들고, `rulesVersion`을 올려 기존 저장과 구분한다.

## 자동 검증

봇이 화면 없이 조합을 플레이하고, 통과한 조합만 의뢰로 낸다. 유저가 후보 중 일부만 고를 수 있으므로 **제약 없음을 포함한 모든 부분집합**을 검사한다(후보 3개면 최대 8가지).

- 끝낼 수 있고, 기준 완료 시간의 0.7~1.5배 안에 끝난다.
- 5분 넘게 아무 구매나 선택도 없는 구간이 없다.
- 제약이 있을 때 가장 유리한 전략이 기본 회차와 다르다. 같으면 이름만 다른 제약으로 보고 다시 설계한다.
- 제약을 건 회차의 시간당 포인트가 제약 없는 회차의 1.0~1.5배 안에 있다. 낮으면 아무도 고르지 않고, 너무 높으면 사실상 필수가 된다. 범위는 플레이로 조정한다.

봇은 재미를 판정하지 못한다. 자동 검증은 깨진 조합을 거르고, 재미는 사람이 플레이해 확인한다.

## 결과

- 제약 하나를 추가하면 기존 장소 및 구성과 바로 조합된다.
- 규칙이 바뀌면 진행 중인 회차가 깨질 수 있어 `rulesVersion`을 저장하고 이전 버전으로 마치게 한다.
- 목표량이 장소별로 고정되어 큰 수 라이브러리가 필요 없다. 재화와 누적 개수가 안전한 정수(약 9,007조)를 넘지 않는지 테스트로 지킨다.

## 기각: 단계마다 목표량 10배

영구 보너스에 상한을 두면 곧 막힌다. 단순화한 모델(생산 시설 8종, 가격 증가율 1.15, 보너스 3배)로 계산하면 회차 길이가 다음과 같이 늘어난다. 수치는 실제 밸런스가 아니라 증가 추세를 보기 위한 것이다.

| 규칙 | 시작 | 이후 |
| --- | --- | --- |
| 단계마다 10배 | 55분 | 1단계 98분, 2단계 171분, 3단계 292분 |
| 강도마다 5% | 55분 | 강도 10에서 62분, 강도 20에서 69분 |

상한을 없애면 막히지는 않지만 보너스가 목표량 증가를 상쇄할 뿐이고, 제약의 의미가 사라진다.

## 다시 검토할 조건

사람 테스트에서 제약이 다른 회차를 "같은 게임의 반복"으로 느낄 때. 제약 수를 늘리기 전에 재능과 제약의 상호작용부터 고친다.

제약을 거의 고르지 않거나 거의 항상 고를 때. 선택으로서 의미가 없으므로 보상과 제약의 재미를 다시 본다.
