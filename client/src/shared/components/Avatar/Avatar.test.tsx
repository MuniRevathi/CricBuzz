import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { initialsOf } from '../../utils';
import { Avatar } from './Avatar';

describe('initialsOf', () => {
  it.each([
    ['Muni Revathi', 'MR'],
    ['Browser Fan', 'BF'],
    ['Aditya Ravi Patil', 'AP'],
    ['admin', 'A'],
    ['  spaced   name ', 'SN'],
    ['', '?'],
  ])('turns %j into %j', (name, expected) => {
    // arrange & act & assert
    expect(initialsOf(name)).toBe(expected);
  });
});

describe('Avatar', () => {
  it('shows the initials and hides itself from screen readers', () => {
    // arrange & act
    const { container } = render(<Avatar name="Muni Revathi" />);

    // assert
    const avatar = container.firstElementChild;
    expect(avatar).toHaveTextContent('MR');
    expect(avatar).toHaveAttribute('aria-hidden', 'true');
  });

  it('gives the same seed the same colour every time', () => {
    // arrange & act
    const first = render(<Avatar name="A" seed="user-1" />).container.firstElementChild?.className;
    const second = render(<Avatar name="Different" seed="user-1" />).container.firstElementChild
      ?.className;

    // assert
    expect(first).toBe(second);
  });
});
