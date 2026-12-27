import { initialsOf } from '../../utils';
import styles from './Avatar.module.css';

const TONES = 6;

type Size = 'sm' | 'md' | 'lg';

interface AvatarProps {
  name: string;
  /** Stable key for the colour, usually the user id, so a person keeps their colour. */
  seed?: string;
  size?: Size;
}

const toneOf = (seed: string): number => {
  let hash = 0;
  for (const char of seed) {
    hash = (hash * 31 + char.charCodeAt(0)) % 1_000_003;
  }
  return hash % TONES;
};

/** A coloured circle with initials. Decorative: the name is always shown or labelled nearby. */
export function Avatar({ name, seed = name, size = 'md' }: AvatarProps) {
  return (
    <span
      className={`${styles.root} ${styles[size]} ${styles[`tone${toneOf(seed)}`]}`}
      aria-hidden="true"
    >
      {initialsOf(name)}
    </span>
  );
}
