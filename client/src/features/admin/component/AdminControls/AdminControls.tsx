import { useState } from 'react';
import { Panel, StatusMessage } from '../../../../shared/components';
import { apiRequest, errorMessage } from '../../../../shared/services';
import { endpoints } from '../../../../shared/constants';
import type { Ball } from '../../../../shared/types';
import styles from './AdminControls.module.css';

interface AdminControlsProps {
  matchId: string;
  token: string;
}

/** Shown to admins only. The server checks the role again on every request. */
export function AdminControls({ matchId, token }: AdminControlsProps) {
  const [message, setMessage] = useState<string>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const simulate = async (count: number) => {
    setBusy(true);
    setError(undefined);
    try {
      const { balls } = await apiRequest<{ balls: Ball[] }>(endpoints.simulate(matchId), {
        method: 'POST',
        body: { count },
        token,
      });
      setMessage(
        `Played ${balls.length} ball${balls.length === 1 ? '' : 's'} (up to seq ${balls.at(-1)?.seq ?? '-'}).`,
      );
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel title="Admin">
      <div className={styles.actions}>
        <button type="button" className="btn" disabled={busy} onClick={() => void simulate(1)}>
          Simulate 1 ball
        </button>
        <button type="button" className="btn" disabled={busy} onClick={() => void simulate(6)}>
          Simulate an over
        </button>
      </div>
      {message !== undefined && (
        <p className={styles.result} role="status">
          {message}
        </p>
      )}
      {error !== undefined && <StatusMessage kind="error" message={error} />}
    </Panel>
  );
}
