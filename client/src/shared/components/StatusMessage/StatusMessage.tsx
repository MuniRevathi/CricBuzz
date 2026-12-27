import styles from './StatusMessage.module.css';

type Kind = 'loading' | 'empty' | 'error';

interface StatusMessageProps {
  kind: Kind;
  message: string;
  /** Shown as a button next to an error, for example "Try again". */
  onRetry?: () => void;
}

/**
 * One shared look for loading, empty and error states. Errors use role="alert" so a
 * screen reader announces them; loading uses role="status".
 */
export function StatusMessage({ kind, message, onRetry }: StatusMessageProps) {
  return (
    <div className={`${styles.root} ${styles[kind]}`} role={kind === 'error' ? 'alert' : 'status'}>
      {kind === 'loading' && <span className={styles.spinner} aria-hidden="true" />}
      <span>{message}</span>
      {onRetry !== undefined && (
        <button type="button" className={styles.retry} onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}
