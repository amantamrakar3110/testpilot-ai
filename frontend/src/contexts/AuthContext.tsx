import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { api } from '../services/api';
import { User } from '../types';

interface AuthContextValue {
  user: User | null;
  token: string | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: { name: string; email: string; password: string; jobTitle?: string }) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  setUser: React.Dispatch<React.SetStateAction<User | null>>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('tp_token'));
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    let activeToken = localStorage.getItem('tp_token');
    if (supabase) {
      const { data } = await supabase.auth.getSession();
      if (data.session?.access_token) {
        activeToken = data.session.access_token;
        localStorage.setItem('tp_token', activeToken);
      } else if (!activeToken) {
        setUser(null);
        setToken(null);
        setLoading(false);
        return;
      }
    }

    if (!activeToken) {
      setUser(null);
      setLoading(false);
      return;
    }

    try {
      const res = await api.get('/auth/me');
      setUser(res.data.data.user);
      setToken(activeToken);
    } catch {
      localStorage.removeItem('tp_token');
      setToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();

    if (!supabase) return;
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.access_token) {
        localStorage.setItem('tp_token', session.access_token);
        setToken(session.access_token);
      } else {
        localStorage.removeItem('tp_token');
        setToken(null);
        setUser(null);
      }
    });

    return () => {
      sub.subscription.unsubscribe();
    };
  }, [refreshUser]);

  const login = async (email: string, password: string) => {
    if (supabase) {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error || !data.session) {
        throw new Error(error?.message || 'Failed to sign in');
      }
      localStorage.setItem('tp_token', data.session.access_token);
      setToken(data.session.access_token);
      const res = await api.get('/auth/me');
      setUser(res.data.data.user);
      return;
    }

    const res = await api.post('/auth/login', { email, password });
    const { token: jwtToken, user: loggedInUser } = res.data.data;
    localStorage.setItem('tp_token', jwtToken);
    setToken(jwtToken);
    setUser(loggedInUser);
  };

  const register = async (payload: { name: string; email: string; password: string; jobTitle?: string }) => {
    if (supabase) {
      const { data, error } = await supabase.auth.signUp({
        email: payload.email,
        password: payload.password,
        options: {
          data: {
            name: payload.name,
            jobTitle: payload.jobTitle || 'QA Automation Engineer',
            role: 'qa_engineer',
            themePreference: 'dark'
          }
        }
      });
      if (error) {
        throw new Error(error.message);
      }
      if (!data.session) {
        throw new Error('Account created! Please check your email inbox to verify your address before signing in.');
      }
      localStorage.setItem('tp_token', data.session.access_token);
      setToken(data.session.access_token);
      const res = await api.get('/auth/me');
      setUser(res.data.data.user);
      return;
    }

    const res = await api.post('/auth/register', payload);
    const { token: jwtToken, user: createdUser } = res.data.data;
    localStorage.setItem('tp_token', jwtToken);
    setToken(jwtToken);
    setUser(createdUser);
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // ignore network errors on logout
    }
    if (supabase) {
      await supabase.auth.signOut().catch(() => undefined);
    }
    localStorage.removeItem('tp_token');
    setToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, token, loading, login, register, logout, refreshUser, setUser }}>
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
