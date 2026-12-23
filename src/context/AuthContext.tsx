import React, { createContext, useContext, useState, useEffect } from 'react';

export interface AdminUser {
  id?: string;
  email: string;
  name: string;
  role: string; // 'Super Admin' | 'admin' | 'staff'
  access_type?: 'full' | 'strict';
  allowed_modules?: string[];
  loginAt: string;
}

interface LoginResult {
  success: boolean;
  requireOtp?: boolean;
  generatedOtp?: string;
  error?: string;
}

interface AuthContextType {
  isAuthenticated: boolean;
  isMasterAdmin: boolean;
  isAdminOrSuperAdmin: boolean;
  user: AdminUser | null;
  login: (email: string, pass: string, otp?: string) => Promise<LoginResult>;
  logout: () => void;
  updateAdminPassword: (newPass: string, currentPass?: string) => { success: boolean; error?: string };
  canAccessModule: (moduleId: string) => boolean;
}

const LEGACY_STORAGE_KEYS = [
  'counterpro_admin_auth_session',
  'counterpro_admin_custom_pwd',
  'counterpro_admin_logged_in',
  'counter365_admin_logged_in',
  'counterpro_crm_user_accounts',
];

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function clearLegacyStorage() {
  if (typeof window === 'undefined') return;
  try {
    LEGACY_STORAGE_KEYS.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore storage errors
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AdminUser | null>(null);

  useEffect(() => {
    let active = true;
    clearLegacyStorage();

    fetch('/api/auth/me', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
    })
      .then(async (res) => {
        if (!res.ok) return null;
        const data = await res.json();
        return data?.authenticated && data.user ? (data.user as AdminUser) : null;
      })
      .then((serverUser) => {
        if (active) setUser(serverUser);
      })
      .catch(() => {
        if (active) setUser(null);
      });

    return () => {
      active = false;
    };
  }, []);

  const isAuthenticated = !!user && typeof user === 'object' && typeof user.email === 'string';

  const normalizedRole = String(user?.role || '').trim().toLowerCase();
  const isMasterAdmin =
    !!user &&
    typeof user === 'object' &&
    normalizedRole === 'super admin';

  const isAdminOrSuperAdmin =
    !!user &&
    typeof user === 'object' &&
    (isMasterAdmin || normalizedRole === 'admin');

  const canAccessModule = (moduleId: string): boolean => {
    if (!user || typeof user !== 'object') return false;
    if (isMasterAdmin || user.access_type === 'full' || !user.access_type) return true;
    if (user.access_type === 'strict' && Array.isArray(user.allowed_modules)) {
      return user.allowed_modules.includes(moduleId);
    }
    return false;
  };

  const login = async (email: string, pass: string): Promise<LoginResult> => {
    const cleanEmail = email.trim().toLowerCase();
    const cleanPass = pass;

    if (!cleanEmail || !cleanPass) {
      return { success: false, error: 'Email and password are required.' };
    }

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ username: cleanEmail, password: cleanPass }),
      });

      const data = await res.json().catch(() => null);
      if (res.ok && data?.success && data.user) {
        clearLegacyStorage();
        setUser(data.user as AdminUser);
        return { success: true };
      }

      return {
        success: false,
        error: data?.message || data?.error || 'Invalid email or password.',
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Authentication service error.' };
    }
  };

  const logout = () => {
    setUser(null);
    clearLegacyStorage();
    if (typeof window !== 'undefined') {
      void fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
      }).catch(() => {
        // ignore network failure on logout cleanup
      });
    }
  };

  const updateAdminPassword = () => {
    return {
      success: false,
      error: 'Password changes from the browser are disabled. Update credentials on the server.',
    };
  };

  return (
    <AuthContext.Provider
      value={{
        isAuthenticated,
        isMasterAdmin,
        isAdminOrSuperAdmin,
        user,
        login,
        logout,
        updateAdminPassword,
        canAccessModule,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
