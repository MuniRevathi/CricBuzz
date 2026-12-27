import { StatusMessage } from '../../../../shared/components';
import { useAuthForm } from '../../hooks/useAuthForm';
import styles from './AuthForm.module.css';

interface AuthFormProps {
  /** Called after a successful sign-in, for example to go back to the match. */
  onDone: () => void;
}

const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;
const MAX_NAME_LENGTH = 100;

/** One form for both sign-in and account creation. */
export function AuthForm({ onDone }: AuthFormProps) {
  const form = useAuthForm(onDone);
  const { isSignup, fields } = form;

  return (
    <form className={styles.root} onSubmit={form.submit}>
      <div className={styles.heading}>
        <h1 className={styles.title}>{isSignup ? 'Create your account' : 'Welcome back'}</h1>
        <p className={styles.subtitle}>
          {isSignup
            ? 'Predict overs, chat with fans and climb the leaderboard.'
            : 'Sign in to predict and chat.'}
        </p>
      </div>
      {isSignup && (
        <label className={styles.field}>
          Name
          <input
            value={fields.name}
            onChange={(e) => form.setName(e.target.value)}
            required
            maxLength={MAX_NAME_LENGTH}
            autoComplete="name"
          />
        </label>
      )}
      <label className={styles.field}>
        Email
        <input
          type="email"
          value={fields.email}
          onChange={(e) => form.setEmail(e.target.value)}
          required
          autoComplete="email"
        />
      </label>
      <label className={styles.field}>
        Password
        <input
          type="password"
          value={fields.password}
          onChange={(e) => form.setPassword(e.target.value)}
          required
          minLength={isSignup ? MIN_PASSWORD_LENGTH : 1}
          maxLength={MAX_PASSWORD_LENGTH}
          autoComplete={isSignup ? 'new-password' : 'current-password'}
          aria-describedby={isSignup ? 'password-hint' : undefined}
        />
        {isSignup && (
          <span id="password-hint" className={styles.hint}>
            At least {MIN_PASSWORD_LENGTH} characters.
          </span>
        )}
      </label>
      {form.error !== undefined && <StatusMessage kind="error" message={form.error} />}
      <button type="submit" className="btn btn-primary" disabled={form.busy}>
        {form.busy ? 'Please wait…' : isSignup ? 'Create account' : 'Sign in'}
      </button>
      <button type="button" className={styles.link} onClick={form.toggleMode}>
        {isSignup ? 'Already have an account? Sign in' : 'New here? Create an account'}
      </button>
    </form>
  );
}
