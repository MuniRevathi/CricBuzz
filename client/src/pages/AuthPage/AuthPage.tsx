import { useNavigate } from 'react-router-dom';
import { AuthForm } from '../../features/auth';

/** Sign in or create an account, then return to the match. */
export function AuthPage() {
  const navigate = useNavigate();
  return <AuthForm onDone={() => navigate('/')} />;
}
