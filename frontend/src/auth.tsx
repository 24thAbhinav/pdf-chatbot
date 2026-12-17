import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { api } from './api';
import { AuthContext } from './auth-context';
import type { AuthState } from './auth-context';
import type { User } from './types';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(() => localStorage.getItem('token') !== null);

  useEffect(() => {
    if (!localStorage.getItem('token')) return;
    api.get('/me')
      .then((response) => setUser(response.data.data))
      .catch(() => localStorage.removeItem('token'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    const onLogout = () => setUser(null);
    window.addEventListener('auth:logout', onLogout);
    return () => window.removeEventListener('auth:logout', onLogout);
  }, []);

  const authenticate = async (
    path: '/auth/login' | '/auth/register',
    email: string,
    password: string
  ) => {
    const response = await api.post(path, { email, password });
    localStorage.setItem('token', response.data.data.token);
    setUser(response.data.data.user);
  };

  const value: AuthState = {
    user,
    loading,
    login: (email, password) => authenticate('/auth/login', email, password),
    register: (email, password) => authenticate('/auth/register', email, password),
    logout: () => {
      localStorage.removeItem('token');
      setUser(null);
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
