"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

type User = { id: string; name: string; email: string };
type AuthResponse = { user: User | null; errors?: string[] };
type AuthContextValue = {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string, confirmPassword: string) => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export default function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const revision = useRef(0);

  // Запрашиваем профиль по cookie при загрузке страницы; состояние UI не даёт прав доступа.
  useEffect(() => {
    const controller = new AbortController();
    const currentRevision = revision.current;
    fetch("/api/auth/me", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Не удалось загрузить профиль.");
        const data = await response.json() as AuthResponse;
        if (!controller.signal.aborted && revision.current === currentRevision) setUser(data.user);
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted && revision.current === currentRevision) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  async function authenticate(action: "login" | "register", fields: Record<string, string>) {
    const response = await fetch(`/api/auth/${action}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(fields),
    }).catch(() => {
      throw new Error("Не удалось связаться с QuestCity. Попробуйте ещё раз.");
    });
    const data = await response.json().catch(() => null) as AuthResponse | null;
    if (!response.ok || !data?.user) throw new Error(data?.errors?.join(" ") || "Попробуйте ещё раз.");
    revision.current++;
    setUser(data.user);
    setLoading(false);
  }

  async function logout() {
    const response = await fetch("/api/auth/logout", { method: "POST" });
    if (!response.ok) throw new Error("Не удалось выйти. Попробуйте ещё раз.");
    revision.current++;
    setUser(null);
    setLoading(false);
  }

  return (
    <AuthContext.Provider value={{
      user, loading, logout,
      login: (email, password) => authenticate("login", { email, password }),
      register: (name, email, password, confirmPassword) =>
        authenticate("register", { name, email, password, confirmPassword }),
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth должен использоваться внутри AuthProvider");
  return context;
}
