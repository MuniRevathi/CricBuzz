import { useEffect, type RefObject } from 'react';

/**
 * While `open`, calls `onClose(true)` on Escape and `onClose(false)` on a click outside
 * `containerRef`. The flag tells the caller whether to return focus to the trigger.
 */
export function useDismiss(
  open: boolean,
  containerRef: RefObject<HTMLElement | null>,
  onClose: (returnFocus: boolean) => void,
): void {
  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose(true);
      }
    };
    const onPointer = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        onClose(false);
      }
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open, containerRef, onClose]);
}
