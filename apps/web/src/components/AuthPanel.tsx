import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../api/client';
import type { AuthResponse } from '../types';

interface AuthPanelProps {
  onAuthenticated: (auth: AuthResponse) => void;
}

export function AuthPanel({ onAuthenticated }: AuthPanelProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const auth =
        mode === 'login'
          ? await api.login({ email, password })
          : await api.register({ email, username, password });
      onAuthenticated(auth);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  const handleGuest = async () => {
    setError(null);
    setLoading(true);
    try {
      const auth = await api.createGuestSession();
      onAuthenticated(auth);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create guest session');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-wrapper">
      <div className="auth-card">
        <div className="stack" style={{ gap: '0.35rem' }}>
          <div className="brand-mark" style={{ fontSize: '1.25rem' }}>
            <span className="brand-dot" />
            <span>lookOut</span>
          </div>
          <p style={{ margin: 0, color: 'var(--ink-muted)', fontSize: '0.9rem' }}>
            Quiet, deduplicated feeds and keyword alerts.
          </p>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          disabled={loading}
          onClick={() => void handleGuest()}
        >
          {loading ? 'Starting workspace...' : 'Continue as Guest'}
        </button>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem',
            color: 'var(--ink-subtle)',
            fontSize: '0.78rem',
          }}
        >
          <span style={{ flex: 1, height: 1, background: 'var(--border)' }} />
          <span>or</span>
          <span style={{ flex: 1, height: 1, background: 'var(--border)' }} />
        </div>

        {error && (
          <div className="error-banner" role="alert" style={{ marginBottom: 0 }}>
            <span>{error}</span>
          </div>
        )}

        <form className="stack" onSubmit={(e) => void handleSubmit(e)}>
          <div className="field">
            <label htmlFor="auth-email">Email</label>
            <input
              id="auth-email"
              name="email"
              autoComplete="email"
              className="input"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
          </div>

          {mode === 'register' && (
            <div className="field">
              <label htmlFor="auth-username">Username</label>
              <input
                id="auth-username"
                name="username"
                autoComplete="username"
                className="input"
                type="text"
                required
                minLength={3}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="payas"
              />
            </div>
          )}

          <div className="field">
            <label htmlFor="auth-password">Password</label>
            <input
              id="auth-password"
              name="password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              className="input"
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
            />
          </div>

          <button type="submit" className="btn" disabled={loading}>
            {mode === 'login' ? 'Sign in' : 'Create account'}
          </button>
        </form>

        <button
          type="button"
          className="btn btn-ghost btn-sm"
          style={{ alignSelf: 'center', color: 'var(--ink-muted)' }}
          onClick={() => {
            setMode(mode === 'login' ? 'register' : 'login');
            setError(null);
          }}
        >
          {mode === 'login' ? 'Create an account' : 'Already have an account? Sign in'}
        </button>
      </div>
    </div>
  );
}
