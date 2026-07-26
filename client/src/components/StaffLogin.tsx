import { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function StaffLogin() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const roleError = (location.state as any)?.error === 'unauthorized_role';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const user = await login(email, password);
      if (user.role === 'ADMIN') navigate('/staff/admin');
      else if (user.role === 'VENDOR') navigate('/staff/vendor');
      else navigate('/staff/operator');
    } catch (err: any) {
      setError(err?.response?.data?.error || err.message || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="staff-terminal">
      <div className="staff-login-form">
        <h1>Staff Login</h1>
        {roleError && (
          <div
            className="staff-card"
            style={{ borderColor: 'var(--staff-error)', marginBottom: '1rem', padding: '0.75rem' }}
          >
            <p style={{ color: 'var(--staff-error)', fontSize: '0.875rem', margin: 0 }}>
              You do not have permission to access that page. Log in with an account that has the
              required role.
            </p>
          </div>
        )}
        <form className="card" onSubmit={handleSubmit}>
          <div>
            <label
              style={{
                display: 'block',
                color: 'var(--text-secondary)',
                fontSize: '0.875rem',
                marginBottom: '0.375rem',
              }}
            >
              Email
            </label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <div>
            <label
              style={{
                display: 'block',
                color: 'var(--text-secondary)',
                fontSize: '0.875rem',
                marginBottom: '0.375rem',
              }}
            >
              Password
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
          {error && <p style={{ color: 'var(--error)', fontSize: '0.875rem' }}>{error}</p>}
          <button type="submit" className="staff-btn staff-btn-primary" disabled={loading}>
            {loading ? 'Signing in...' : 'Sign In'}
          </button>
        </form>
      </div>
    </div>
  );
}
