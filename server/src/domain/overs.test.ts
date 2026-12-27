import { describe, expect, it } from 'vitest';
import { deliveryLabel, deliveryPosition, formatOvers } from './overs.js';

describe('formatOvers', () => {
  it.each([
    [0, '0.0'],
    [1, '0.1'],
    [5, '0.5'],
    [6, '1.0'],
    [23, '3.5'],
    [24, '4.0'],
  ])('formats %i legal balls as %s', (legalBalls, expected) => {
    // arrange & act & assert
    expect(formatOvers(legalBalls)).toBe(expected);
  });

  it.each([-1, 1.5, Number.NaN])('rejects %s legal balls', (legalBalls) => {
    // arrange & act & assert
    expect(() => formatOvers(legalBalls)).toThrow(RangeError);
  });
});

describe('deliveryPosition', () => {
  it('puts the first legal ball at over 1, ball 1', () => {
    // arrange & act & assert
    expect(deliveryPosition(0, true)).toEqual({ over: 1, ball: 1 });
  });

  it('puts the sixth legal ball at over 1, ball 6', () => {
    // arrange & act & assert
    expect(deliveryPosition(5, true)).toEqual({ over: 1, ball: 6 });
  });

  it('starts over 2 on the seventh legal ball', () => {
    // arrange & act & assert
    expect(deliveryPosition(6, true)).toEqual({ over: 2, ball: 1 });
  });

  it('keeps an illegal delivery in the current over without advancing the ball', () => {
    // arrange & act & assert
    expect(deliveryPosition(0, false)).toEqual({ over: 1, ball: 0 });
    expect(deliveryPosition(3, false)).toEqual({ over: 1, ball: 3 });
  });

  it('places an illegal delivery bowled after a completed over in the next over', () => {
    // arrange & act & assert
    expect(deliveryPosition(6, false)).toEqual({ over: 2, ball: 0 });
  });

  it('rejects a negative or fractional legal-ball count', () => {
    // arrange & act & assert
    expect(() => deliveryPosition(-1, true)).toThrow(RangeError);
    expect(() => deliveryPosition(2.5, true)).toThrow(RangeError);
  });
});

describe('deliveryLabel', () => {
  it('labels legal balls as completed-overs.ball', () => {
    // arrange & act & assert
    expect(deliveryLabel({ over: 4, ball: 3, legal: true })).toBe('3.3');
    expect(deliveryLabel({ over: 1, ball: 1, legal: true })).toBe('0.1');
    expect(deliveryLabel({ over: 5, ball: 6, legal: true })).toBe('4.6');
  });

  it('gives an extra the number of the ball being attempted', () => {
    // arrange: 3.3 legal, then a no-ball, then the next legal ball (the reported over)
    const sequence = [
      { over: 4, ball: 3, legal: true },
      { over: 4, ball: 3, legal: false },
      { over: 4, ball: 4, legal: true },
    ];

    // act & assert
    expect(sequence.map(deliveryLabel)).toEqual(['3.3', '3.4', '3.4']);
  });

  it('labels a wide at the start of an over as ball 1, never x.0', () => {
    // arrange & act & assert
    expect(deliveryLabel({ over: 5, ball: 0, legal: false })).toBe('4.1');
  });
});
