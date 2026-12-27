import { useDispatch, useSelector } from 'react-redux';
import type { User } from '../../../shared/types';
import { selectAuth, signedOut } from '../state/slice';

export interface UseAuth {
  token?: string;
  user?: User;
  isAdmin: boolean;
  signOut: () => void;
}

/** The current session and a sign-out action. */
export function useAuth(): UseAuth {
  const dispatch = useDispatch();
  const { token, user } = useSelector(selectAuth);
  return {
    token,
    user,
    isAdmin: user?.role === 'admin',
    signOut: () => {
      dispatch(signedOut());
    },
  };
}
