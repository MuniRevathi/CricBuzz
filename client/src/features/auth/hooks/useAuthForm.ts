import { useState, type FormEvent } from 'react';
import { useDispatch } from 'react-redux';
import { errorMessage } from '../../../shared/services';
import { login, signup } from '../data-sources/api';
import { signedIn } from '../state/slice';

export type AuthMode = 'login' | 'signup';

/** Form state and submission for both sign-in and account creation. */
export function useAuthForm(onDone: () => void) {
  const dispatch = useDispatch();
  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const isSignup = mode === 'signup';

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(undefined);
    setBusy(true);
    try {
      const session = isSignup ? await signup(email, password, name) : await login(email, password);
      dispatch(signedIn(session));
      onDone();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const toggleMode = () => {
    setMode(isSignup ? 'login' : 'signup');
    setError(undefined);
  };

  return {
    isSignup,
    fields: { name, email, password },
    setName,
    setEmail,
    setPassword,
    error,
    busy,
    submit,
    toggleMode,
  };
}
