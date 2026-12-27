import type { ReactNode } from 'react';
import styles from './Panel.module.css';

interface PanelProps {
  /** Visible heading; also names the region for screen readers. */
  title: string;
  /** Optional element shown at the right of the heading, such as a status badge. */
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** A titled card that is also a labelled landmark region. */
export function Panel({ title, aside, className, children }: PanelProps) {
  const headingId = `panel-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  return (
    <section
      className={[styles.root, className].filter(Boolean).join(' ')}
      aria-labelledby={headingId}
    >
      <header className={styles.header}>
        <h2 id={headingId} className={styles.title}>
          {title}
        </h2>
        {aside}
      </header>
      {children}
    </section>
  );
}
