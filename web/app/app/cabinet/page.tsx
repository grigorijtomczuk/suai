"use client";

import FormError from "@/app/ui/FormError";
import { IconArrowRight } from "@tabler/icons-react";
import Link from "next/link";
import { useState } from "react";

import SavedQuests from "@/app/quests/_components/SavedQuests";
import { useAuth } from "@/app/providers/AuthProvider";

// Кабинет сам выбирает, что показать гостю и вошедшему пользователю.
export default function CabinetPage() {
  const { user, logout, status } = useAuth();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function handleLogout() {
    setPending(true);
    setError("");
    try {
      await logout();
    } catch {
      setError("Не удалось выйти. Попробуйте ещё раз.");
    } finally {
      setPending(false);
    }
  }

  if (status === "loading") return (
    <main className="inner-page cabinet-page">
      <section className="page-intro container">
        <h1 role="status">Загружаем профиль…</h1>
      </section>
    </main>
  );

  if (!user) {
    return (
      <main className="inner-page cabinet-page">
        <section className="page-intro container">
          <h1>Сначала войдите в профиль</h1>
        </section>

        <section className="profile-card profile-card--guest container">
          <Link className="primary-link" href="/auth/login">
            Войти <IconArrowRight size={20} aria-hidden="true" />
          </Link>
          <p className="auth-switch">
            Ещё нет профиля?{" "}
            <Link href="/auth/register">Создать профиль</Link>
          </p>
        </section>
      </main>
    );
  }

  return (
    <main className="inner-page cabinet-page">
      <section className="page-intro container">
        <h1>Рады видеть, {user.name}!</h1>
      </section>

      <section className="profile-card container" aria-label="Профиль">
        <dl className="profile-data">
          <div>
            <dt>Имя</dt>
            <dd>{user.name}</dd>
          </div>
          <div>
            <dt>Email</dt>
            <dd>{user.email}</dd>
          </div>
        </dl>
        <div className="profile-actions">
          <Link className="primary-link" href="/quests">
            К квестам <IconArrowRight size={20} aria-hidden="true" />
          </Link>
          <button className="ghost-button" type="button" onClick={handleLogout} disabled={pending}>
            {pending ? "Выходим…" : "Выйти"}
          </button>
        </div>
        {error && <FormError>{error}</FormError>}
      </section>
      <SavedQuests key={user.id} />
    </main>
  );
}
