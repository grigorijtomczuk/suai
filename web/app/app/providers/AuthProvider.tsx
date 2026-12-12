"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { UserDTO } from "@/app/lib/contracts";

type AuthResponse = { user?: UserDTO | null; error?: string; errors?: string[] };
type Session = { user: UserDTO; status: "authenticated" } | { user: null; status: "loading" | "guest" };
type AuthContextValue = {
  user: UserDTO | null;
  status: Session["status"];
  refresh: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string, confirmPassword: string) => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export default function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>({ user: null, status: "loading" });
  const revision = useRef(0);

  // Поздний ответ проверки сессии не должен отменять новый вход или выход.
  const refresh = useCallback(async (signal?: AbortSignal) => {
    const request = ++revision.current;
    let user: UserDTO | null = null;
    try {
      const response = await fetch("/api/auth/me", { cache: "no-store", signal });
      if (response.ok) user = (await response.json() as AuthResponse).user ?? null;
    } catch {
      // Публичные страницы остаются доступными при ошибке проверки профиля.
    }
    if (!signal?.aborted && request === revision.current) {
      setSession(user ? { user, status: "authenticated" } : { user: null, status: "guest" });
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void refresh(controller.signal);
    return () => controller.abort();
  }, [refresh]);

  async function authenticate(action: "login" | "register", fields: Record<string, string>) {
    const response = await fetch(`/api/auth/${action}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(fields),
    }).catch(() => {
      throw new Error("Не удалось связаться с QuestCity. Попробуйте ещё раз.");
    });
    const data = await response.json().catch(() => null) as AuthResponse | null;
    if (!response.ok || !data?.user) {
      throw new Error(data?.errors?.join(" ") || data?.error || "Попробуйте ещё раз.");
    }
    revision.current++;
    setSession({ user: data.user, status: "authenticated" });
  }

  async function logout() {
    const response = await fetch("/api/auth/logout", { method: "POST" });
    if (!response.ok) throw new Error("Не удалось выйти. Попробуйте ещё раз.");
    revision.current++;
    setSession({ user: null, status: "guest" });
  }

  return (
    <AuthContext.Provider value={{
      ...session, refresh, logout,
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
