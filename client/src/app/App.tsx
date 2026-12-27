import { Provider } from 'react-redux';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { UserMenu, useAuth } from '../features/auth';
import { AuthPage, MatchPage } from '../pages';
import styles from './App.module.css';
import { store } from './store';

/** A stylised cricket ball: the brand mark. */
function LogoMark() {
  return (
    <svg className={styles.mark} viewBox="0 0 32 32" aria-hidden="true">
      <circle cx="16" cy="16" r="15" fill="currentColor" />
      <path
        d="M9 6.5c3.2 2.6 5 6 5 9.5s-1.8 6.9-5 9.5M23 6.5c-3.2 2.6-5 6-5 9.5s1.8 6.9 5 9.5"
        fill="none"
        stroke="#ffffff"
        strokeWidth="1.6"
        strokeDasharray="2 2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function Header() {
  const { user, signOut } = useAuth();
  const { pathname } = useLocation();
  return (
    <header className={styles.header}>
      <div className={styles.bar}>
        <Link to="/" className={styles.brand} aria-label="Krikbuzz Live, home">
          <LogoMark />
          <span className={styles.wordmark}>
            Krikbuzz <span className={styles.live}>Live</span>
          </span>
        </Link>
        <nav aria-label="Account" className={styles.account}>
          {user === undefined ? (
            pathname !== '/auth' && (
              <Link to="/auth" className="btn btn-primary">
                Sign in
              </Link>
            )
          ) : (
            <UserMenu user={user} onSignOut={signOut} />
          )}
        </nav>
      </div>
    </header>
  );
}

/** Top-level composition: store, router and the two pages. */
export function App() {
  return (
    <Provider store={store}>
      <BrowserRouter>
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        <Header />
        <main id="main" className={styles.main}>
          <Routes>
            <Route path="/" element={<MatchPage />} />
            <Route path="/auth" element={<AuthPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </BrowserRouter>
    </Provider>
  );
}
