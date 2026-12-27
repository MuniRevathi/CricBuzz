import { useState, type FormEvent } from 'react';
import { Panel, StatusMessage } from '../../../../shared/components';
import { errorMessage } from '../../../../shared/services';
import { askMatch } from '../../data-sources/api';
import styles from './AskPanel.module.css';

const SUGGESTIONS = [
  'Who is the top scorer?',
  "What's the score?",
  'What is the run rate?',
  'Who is batting now?',
];
const MAX_LENGTH = 300;

interface Exchange {
  question: string;
  answer: string;
}

interface AskPanelProps {
  matchId: string;
}

/** Answers questions from the stored match data only, and refuses what it cannot answer. */
export function AskPanel({ matchId }: AskPanelProps) {
  const [question, setQuestion] = useState('');
  const [exchange, setExchange] = useState<Exchange>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const ask = async (text: string) => {
    const trimmed = text.trim();
    if (trimmed === '') {
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      setExchange({ question: trimmed, answer: await askMatch(matchId, trimmed) });
      setQuestion('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void ask(question);
  };

  return (
    <Panel title="Ask the match">
      <form className={styles.form} onSubmit={submit}>
        <label htmlFor="ask-input" className="visually-hidden">
          Your question
        </label>
        <input
          id="ask-input"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={MAX_LENGTH}
          placeholder="e.g. Who is the top scorer?"
          autoComplete="off"
        />
        <button type="submit" className="btn btn-primary" disabled={busy || question.trim() === ''}>
          Ask
        </button>
      </form>
      <div className={styles.suggestions}>
        {SUGGESTIONS.map((suggestion) => (
          <button
            key={suggestion}
            type="button"
            className={styles.chip}
            onClick={() => void ask(suggestion)}
            disabled={busy}
          >
            {suggestion}
          </button>
        ))}
      </div>
      {busy && <StatusMessage kind="loading" message="Checking the scorecard…" />}
      {error !== undefined && <StatusMessage kind="error" message={error} />}
      {exchange !== undefined && !busy && (
        <div className={styles.answer} aria-live="polite">
          <p className={styles.question}>{exchange.question}</p>
          <p className={styles.reply}>{exchange.answer}</p>
        </div>
      )}
    </Panel>
  );
}
