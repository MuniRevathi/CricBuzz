import { describe, expect, it } from 'vitest';
import type { Ball } from '../contract/index.js';
import { makeBall } from '../test/factories.js';
import { isAcceptableLine } from './commentary.js';

const ball = (overrides: Partial<Ball>, score = { runs: 22, wickets: 4 }): Ball =>
  makeBall({
    batter: 'Rohit Verma',
    ...overrides,
    score: { innings: 1, team: 'HYD', overs: '2.3', legalBalls: 15, runRate: 0, ...score },
  });

const single = ball({ kind: 'run', runs: 1 });
const four = ball({ kind: 'run', runs: 4 });
const six = ball({ kind: 'run', runs: 6 });
const dot = ball({ kind: 'run', runs: 0 });
const wicket = ball({ kind: 'wicket', runs: 0, wicket: true });
const wide = ball({ kind: 'wide', legal: false, runs: 1, extras: 1 });

describe('isAcceptableLine: words must match what happened', () => {
  it.each([
    ['a six on a single', 'Rohit Verma smashes a six!', single],
    ['a wicket on a single', 'Rohit Verma has to depart!', single],
    ['"out" on a four', 'Rohit Verma is out!', four],
    ['a four on a six', 'Rohit Verma hits a four!', six],
    ['a boundary on a single', 'Rohit Verma finds the boundary!', single],
    ['a dot on a four', 'Rohit Verma blocks it for a dot.', four],
    ['a wide on a legal ball', 'That is called a wide!', single],
    ['runs instead of a wicket', 'Rohit Verma takes a single.', wicket],
    ['a wide described as a single', 'Rohit Verma takes a single.', wide],
  ])('rejects %s', (_label, line, delivery) => {
    // arrange & act & assert
    expect(isAcceptableLine(line, delivery)).toBe(false);
  });

  it.each([
    ['a single', 'Rohit Verma rotates the strike with 1 run!', single],
    ['a four', 'Rohit Verma crashes it to the fence for 4!', four],
    ['a six as a boundary', 'Rohit Verma clears the boundary for a massive six!', six],
    ['a dot', 'Rohit Verma defends solidly for a dot.', dot],
    ['a wicket', 'Oh no, Rohit Verma has to walk back!', wicket],
    ['a wide', 'A wide ball gifts an extra run to the total!', wide],
  ])('accepts %s', (_label, line, delivery) => {
    // arrange & act & assert
    expect(isAcceptableLine(line, delivery)).toBe(true);
  });
});

describe('isAcceptableLine: numbers must belong to this ball', () => {
  it('rejects a run count borrowed from the score (22/4 on a dot ball)', () => {
    // arrange & act & assert
    expect(isAcceptableLine('Rohit Verma hits 4!', dot)).toBe(false);
  });

  it('accepts the exact score', () => {
    // arrange & act & assert
    expect(isAcceptableLine('Rohit Verma takes 1, HYD move to 22/4.', single)).toBe(true);
  });

  it('accepts the score written the cricket way, "22 for 4"', () => {
    // arrange & act & assert
    expect(isAcceptableLine('Rohit Verma takes 1, HYD are 22 for 4.', single)).toBe(true);
  });

  it('does not read "blocks it out" or "out of" as a dismissal', () => {
    // arrange & act & assert
    expect(isAcceptableLine('Rohit Verma blocks it out for a dot.', dot)).toBe(true);
    expect(isAcceptableLine("Rohit Verma can't squeeze runs out of this dot ball.", dot)).toBe(
      true,
    );
  });

  it('rejects a different score', () => {
    // arrange & act & assert
    expect(isAcceptableLine('Rohit Verma takes 1, HYD move to 23/4.', single)).toBe(false);
  });

  it('rejects numbers written as words', () => {
    // arrange & act & assert
    expect(isAcceptableLine('HYD reach twenty-two for four.', single)).toBe(false);
  });
});

describe('isAcceptableLine: no invented details', () => {
  it.each([
    'Rohit Verma is bowled!',
    'Rohit Verma is given out!',
    'Rohit Verma gets off the mark with a single.',
    'Rohit Verma is underway with 1 run.',
    'Mumbai take 1 run.',
  ])('rejects %j', (line) => {
    // arrange
    const delivery = line.includes('bowled') || line.includes('given out') ? wicket : single;

    // act & assert
    expect(isAcceptableLine(line, delivery)).toBe(false);
  });
});
