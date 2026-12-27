import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Avatar } from '../../../../shared/components';
import type { User } from '../../../../shared/types';
import { useDismiss } from '../../hooks/useDismiss';
import styles from './UserMenu.module.css';

interface UserMenuProps {
  user: User;
  onSignOut: () => void;
}

/**
 * Avatar button that opens the account menu. Escape or a click outside closes it, and focus
 * returns to the button so keyboard users never lose their place.
 */
export function UserMenu({ user, onSignOut }: UserMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const firstItemRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  const close = useCallback((returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) {
      triggerRef.current?.focus();
    }
  }, []);
  useDismiss(open, rootRef, close);

  // Move focus into the menu when it opens, so arrow-free keyboard use still works.
  useEffect(() => {
    if (open) {
      firstItemRef.current?.focus();
    }
  }, [open]);

  return (
    <div ref={rootRef} className={`${styles.root} ${open ? styles.open : ''}`}>
      <button
        ref={triggerRef}
        type="button"
        className={styles.trigger}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`Account menu for ${user.name}`}
        onClick={() => setOpen((value) => !value)}
      >
        <Avatar name={user.name} seed={user.id} size="sm" />
        <svg className={styles.chevron} viewBox="0 0 10 6" aria-hidden="true">
          <path
            d="M1 1l4 4 4-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      </button>
      {open && (
        <div id={menuId} className={styles.menu} role="menu" aria-label="Account">
          <div className={styles.identity}>
            <Avatar name={user.name} seed={user.id} size="lg" />
            <div className={styles.who}>
              <span className={styles.name}>{user.name}</span>
              <span className={styles.email}>{user.email}</span>
              <span className={styles.role}>{user.role}</span>
            </div>
          </div>
          <div className={styles.divider} role="separator" />
          <button
            ref={firstItemRef}
            type="button"
            role="menuitem"
            className={styles.item}
            onClick={() => {
              setOpen(false);
              onSignOut();
            }}
          >
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}
