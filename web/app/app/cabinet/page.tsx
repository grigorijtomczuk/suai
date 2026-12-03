"use client";

import Link from "next/link";

import { useDemoAuth } from "@/app/providers/DemoAuthProvider";

// Кабинет сам выбирает, что показать гостю и вошедшему пользователю.
export default function CabinetPage() {
  const { user, logout } = useDemoAuth();

  if (!user) {
    return (
      <main className="inner-page cabinet-page">
        <section className="page-intro container">
          <h1>Сначала войдите в профиль</h1>
        </section>

        <section className="profile-card profile-card--guest container">
          <Link className="primary-link" href="/auth/login">
            Войти <span aria-hidden="true">→</span>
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
            К квестам <span aria-hidden="true">→</span>
          </Link>
          <button className="ghost-button" type="button" onClick={logout}>
            Выйти
          </button>
        </div>
      </section>
    </main>
  );
}
