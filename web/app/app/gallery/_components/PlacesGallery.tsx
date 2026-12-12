"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { QuestDTO } from "@/app/lib/contracts";
import { useAuth } from "@/app/providers/AuthProvider";
import PhotoModal from "./PhotoModal";
import PhotoMap from "./PhotoMap";
import styles from "./PlacesGallery.module.css";

// Контейнер 1180 px, поля 16/24 px, шаг сетки 20 px, контур карточки 6 px.
const photoSizes = [
  "(width < 532px) calc(100vw - 38px)",
  "(width <= 560px) calc((100vw - 52px) / 2 - 6px)",
  "(width < 808px) calc((100vw - 68px) / 2 - 6px)",
  "(width < 1228px) calc((100vw - 88px) / 3 - 6px)",
  "374px",
].join(", ");

type GalleryState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; quests: QuestDTO[] };

type FavoriteChange = { pending: boolean; error?: string };

export default function PlacesGallery() {
  const { user, status } = useAuth();
  if (status === "loading") return <p className="container" role="status">Загружаем квесты…</p>;
  // Ответ персонализирован, поэтому при смене аккаунта загружаем его заново.
  return <Gallery key={user?.id ?? "guest"} />;
}

function Gallery() {
  const { user, refresh } = useAuth();
  const [gallery, setGallery] = useState<GalleryState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [changes, setChanges] = useState<Record<string, FavoriteChange>>({});
  const returnFocus = useRef<HTMLElement | null>(null);
  const mapHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    async function loadQuests() {
      try {
        const response = await fetch("/api/quests", { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error("Quest request failed");
        const { quests } = await response.json() as { quests: QuestDTO[] };
        if (!Array.isArray(quests)) throw new Error("Invalid quest response");
        if (!controller.signal.aborted) setGallery({ status: "ready", quests });
      } catch {
        if (!controller.signal.aborted) setGallery({ status: "error" });
      }
    }
    void loadQuests();
    return () => controller.abort();
  }, [attempt]);

  const selectFromMap = useCallback((slug: string) => {
    returnFocus.current = mapHeading.current;
    setSelectedSlug(slug);
  }, []);

  function close() {
    setSelectedSlug(null);
    const target = returnFocus.current;
    requestAnimationFrame(() => target?.focus({ preventScroll: true }));
  }

  async function toggleFavorite(quest: QuestDTO) {
    if (!user || changes[quest.id]?.pending) return;
    const favorite = !quest.isFavorite;
    setChanges((previous) => ({ ...previous, [quest.id]: { pending: true } }));
    let error: string | undefined;
    try {
      const response = await fetch(`/api/favorites/${encodeURIComponent(quest.slug)}`, {
        method: favorite ? "POST" : "DELETE",
      });
      if (response.status === 401) {
        await refresh();
        error = "Войдите в профиль снова.";
      } else if (response.ok) {
        // Меняем отметку только после ответа сервера и только у выбранного квеста.
        setGallery((current) => current.status === "ready" ? {
          status: "ready",
          quests: current.quests.map((item) => item.id === quest.id
            ? { ...item, isFavorite: favorite } : item),
        } : current);
      } else {
        const body = await response.json().catch(() => null) as { error?: string } | null;
        error = body?.error || "Не удалось обновить избранное. Попробуйте ещё раз.";
      }
    } catch {
      error = "Не удалось обновить избранное. Попробуйте ещё раз.";
    } finally {
      setChanges((previous) => ({ ...previous, [quest.id]: { pending: false, error } }));
    }
  }

  if (gallery.status === "loading") return <p className="container" role="status">Загружаем квесты…</p>;
  if (gallery.status === "error") return (
    <section className={`container ${styles.feedback}`} aria-label="Загрузка галереи">
      <p role="alert">Не удалось загрузить квесты.</p>
      <button className="primary-button" type="button" onClick={() => {
        setGallery({ status: "loading" });
        setAttempt((previous) => previous + 1);
      }}>Повторить</button>
    </section>
  );
  const { quests } = gallery;
  if (!quests.length) return <p className="container" role="status">Квесты пока не добавлены.</p>;
  const selected = quests.find(({ slug }) => slug === selectedSlug);

  return (
    <>
      <section className={`container ${styles.grid}`} aria-label="Фотографии квестов">
        {quests.map((quest, index) => {
          const change = changes[quest.id];
          return (
            <article key={quest.id} className={styles.card}>
              <button type="button" className={styles.openCard} aria-haspopup="dialog"
                onClick={(event) => {
                  returnFocus.current = event.currentTarget;
                  setSelectedSlug(quest.slug);
                }}>
                <span className={styles.photo}>
                  <Image src={quest.image} alt={quest.imageAlt}
                    fill sizes={photoSizes} loading={index === 0 ? "eager" : "lazy"}
                    fetchPriority={index === 0 ? "high" : undefined} />
                </span>
                <span className={styles.copy}>
                  <strong>{quest.title}</strong>
                  <span>{quest.summary}</span>
                </span>
              </button>
              <div className={styles.cardAction}>
                {user ? (
                  <button type="button" className="ghost-button" disabled={change?.pending}
                    aria-label={`${quest.isFavorite ? "Убрать из избранного" : "В избранное"}: ${quest.title}`}
                    onClick={() => void toggleFavorite(quest)}>
                    {change?.pending ? "Сохраняем…" : quest.isFavorite ? "В избранном" : "В избранное"}
                  </button>
                ) : <Link className="ghost-button" href="/auth/login">Войти для сохранения</Link>}
                {change?.error && selectedSlug !== quest.slug &&
                  <p className="form-error" role="alert">{change.error}</p>}
              </div>
            </article>
          );
        })}
      </section>
      <section className={`container ${styles.mapSection}`} aria-labelledby="gallery-map-title">
        <h2 id="gallery-map-title" ref={mapHeading} tabIndex={-1}>Квесты на карте</h2>
        <PhotoMap quests={quests} onSelect={selectFromMap} />
      </section>
      {selected && (
        <PhotoModal quest={selected} pending={changes[selected.id]?.pending ?? false}
          error={changes[selected.id]?.error ?? ""}
          onToggle={() => void toggleFavorite(selected)} onClose={close} />
      )}
    </>
  );
}
