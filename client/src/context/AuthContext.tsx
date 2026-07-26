import { createContext, useContext, useState, useCallback, type ReactNode } from 'react';
import axios from 'axios';

const API_BASE = '/api';

interface User {
  id: string;
  email: string;
  name: string;
  role: 'ADMIN' | 'OPERATOR' | 'VENDOR';
  eventId: string | null;
}

interface AuthState {
  token: string | null;
  user: User | null;
}

interface AuthContextType extends AuthState {
  login: (email: string, password: string) => Promise<User>;
  logout: () => void;
  purgeSession: () => void;
  isAuthenticated: boolean;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>(() => {
    const token = sessionStorage.getItem('token');
    const userRaw = sessionStorage.getItem('user');
    return {
      token,
      user: userRaw ? JSON.parse(userRaw) : null,
    };
  });

  const login = useCallback(async (email: string, password: string) => {
    const { data } = await axios.post(`${API_BASE}/auth/login`, { email, password });
    const token = data.token;

    const { data: userData } = await axios.get(`${API_BASE}/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    setState({ token, user: userData });
    sessionStorage.setItem('token', token);
    sessionStorage.setItem('user', JSON.stringify(userData));

    return userData;
  }, []);

  const logout = useCallback(() => {
    setState({ token: null, user: null });
    sessionStorage.removeItem('token');
    sessionStorage.removeItem('user');
  }, []);

  const purgeSession = useCallback(() => {
    sessionStorage.clear();
    setState({ token: null, user: null });
    window.location.reload();
  }, []);

  return (
    <AuthContext.Provider
      value={{ ...state, login, logout, purgeSession, isAuthenticated: !!state.token }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
