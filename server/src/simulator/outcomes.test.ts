import { describe, expect, it } from 'vitest';
import { OUTCOME_TABLE, pickOutcome } from './outcomes.js';

describe('OUTCOME_TABLE', () => {
  it('has weights that add up to exactly 100', () => {
    // arrange & act
    const total = OUTCOME_TABLE.reduce((sum, entry) => sum + entry.weight, 0);

    // assert
    expect(total).toBe(100);
  });

  it('only marks wides and no-balls as illegal, and gives them an extra', () => {
    // arrange & act & assert
    for (const { outcome } of OUTCOME_TABLE) {
      const isExtra = outcome.kind === 'wide' || outcome.kind === 'no-ball';
      expect(outcome.legal).toBe(!isExtra);
      expect(outcome.extras > 0).toBe(isExtra);
    }
  });

  it('never combines a wicket with runs or an extra', () => {
    // arrange & act & assert
    for (const { outcome } of OUTCOME_TABLE.filter((entry) => entry.outcome.wicket)) {
      expect(outcome).toMatchObject({ kind: 'wicket', batRuns: 0, extras: 0, legal: true });
    }
  });
});

describe('pickOutcome', () => {
  it('maps the lowest roll to the first entry and the highest to the last', () => {
    // arrange & act & assert
    expect(pickOutcome(0)).toEqual(OUTCOME_TABLE[0]?.outcome);
    expect(pickOutcome(0.999999)).toEqual(OUTCOME_TABLE.at(-1)?.outcome);
  });

  it('produces each outcome in proportion to its weight', () => {
    // arrange
    const steps = 10_000;
    const counts = new Map<string, number>();

    // act
    for (let step = 0; step < steps; step += 1) {
      const outcome = pickOutcome(step / steps);
      const key = JSON.stringify(outcome);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }

    // assert
    for (const { weight, outcome } of OUTCOME_TABLE) {
      expect(counts.get(JSON.stringify(outcome))).toBe(weight * (steps / 100));
    }
  });

  it.each([-0.1, 1, 2, Number.NaN])('rejects the roll %s', (roll) => {
    // arrange & act & assert
    expect(() => pickOutcome(roll)).toThrow(RangeError);
  });
});
