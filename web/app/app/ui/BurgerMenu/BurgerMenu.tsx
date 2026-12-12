"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/app/providers/AuthProvider";
import Modal from "@/app/ui/Modal";
import styles from "./styles.module.css";

const links = [
  ["/start", "Главная"],
  ["/quests", "Квесты"],
  ["/gallery", "Фотогалерея"],
  ["/about", "О сервисе"],
  ["/cabinet", "Кабинет"],
];

export default function BurgerMenu() {
  const pathname = usePathname();
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  const open = openedOn === pathname;
  const { user, logout, status } = useAuth();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const close = () => setOpenedOn(null);

  async function handleLogout() {
    setPending(true);
    setError("");
    try {
      await logout();
      close();
    } catch {
      setError("Не удалось выйти. Попробуйте ещё раз.");
    } finally {
      setPending(false);
    }
  }

  return (
    <header className="app-header">
      <div className={`container ${styles.bar}`}>
        <Link className="brand" href="/start" aria-label="QuestCity — на главную">
          Quest<span>City</span>
        </Link>
        <Link className={styles.quickLink} href="/gallery" aria-current={pathname === "/gallery" ? "page" : undefined}>
          Фотогалерея
        </Link>
        <button className={styles.trigger} type="button" aria-expanded={open}
          aria-controls="site-menu" onClick={() => setOpenedOn(pathname)}>
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <path d="M2 5h16M2 10h16M2 15h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
          Меню
        </button>
      </div>
      {open ? (
        <Modal id="site-menu" titleId="site-menu-title" className={styles.dialog} onClose={close}>
          <div className={styles.panel}>
            <div className={styles.heading}>
              <h2 id="site-menu-title">Меню</h2>
              <button type="button" className="ghost-button" data-initial-focus onClick={close}>Закрыть</button>
            </div>
            <nav aria-label="Основная навигация" className={styles.links}>
              {links.map(([href, label]) => (
                <Link key={href} href={href} onClick={close} aria-current={
                  pathname === href ? "page" : pathname.startsWith(`${href}/`) ? "location" : undefined
                }>{label}</Link>
              ))}
            </nav>
            <div className={styles.account}>
              {status === "loading" ? <span role="status">Загружаем профиль…</span> : user ? (
                <>
                  <strong>{user.name}</strong>
                  <button type="button" className="ghost-button" onClick={handleLogout} disabled={pending}>{pending ? "Выходим…" : "Выйти"}</button>
                </>
              ) : (
                <Link className="primary-link" href="/auth/login" onClick={close}
                  aria-current={pathname === "/auth/login" ? "page" : undefined}>Войти</Link>
              )}
            </div>
            {error && <p className="form-error" role="alert">{error}</p>}
          </div>
        </Modal>
      ) : <div id="site-menu" hidden />}
    </header>
  );
}
