"use client";

import { useCallback, useRef, useState } from "react";
import { useAuth } from "@/app/providers/AuthProvider";
import PhotoModal from "./PhotoModal";
import PhotoMap from "./PhotoMap";
import QuestCard from "./QuestCard";
import { useQuests } from "./useQuests";
import styles from "./QuestCatalog.module.css";

const photoSizes = "(min-width: 1228px) 328px, (min-width: 1024px) 28vw, (min-width: 580px) 46vw, 100vw";

export default function QuestCatalog() {
  const { user, status } = useAuth();
  if (status === "loading") return <p className="container" role="status">Загружаем квесты…</p>;
  // При смене профиля персональные отметки загружаются заново.
  return <Catalog key={user?.id ?? "guest"} />;
}

function Catalog() {
  const { state, changes, retry, toggleFavorite } = useQuests();
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const mapHeading = useRef<HTMLHeadingElement>(null);

  const selectFromMap = useCallback((slug: string) => {
    returnFocus.current = mapHeading.current;
    setSelectedSlug(slug);
  }, []);

  function close() {
    setSelectedSlug(null);
    const target = returnFocus.current;
    requestAnimationFrame(() => target?.focus({ preventScroll: true }));
  }

  if (state.status === "loading") return <p className="container" role="status">Загружаем квесты…</p>;
  if (state.status === "error") return (
    <section className={`container ${styles.feedback}`} aria-label="Загрузка каталога">
      <p role="alert">Не удалось загрузить квесты.</p>
      <button className="primary-button" type="button" onClick={retry}>Повторить</button>
    </section>
  );
  const { quests } = state;
  if (!quests.length) return <p className="container" role="status">Квесты пока не добавлены.</p>;
  const selected = quests.find(({ slug }) => slug === selectedSlug);

  return (
    <div className={`container ${styles.layout}`}>
      <section className={styles.grid} aria-label="Каталог квестов">
        {quests.map((quest, index) => (
          <QuestCard key={quest.id} quest={quest} sizes={photoSizes} priority={index < 2}
            pending={changes[quest.id]?.pending}
            error={selectedSlug === quest.slug ? undefined : changes[quest.id]?.error}
            onOpen={(event) => {
              returnFocus.current = event.currentTarget;
              setSelectedSlug(quest.slug);
            }}
            onToggle={() => void toggleFavorite(quest)} />
        ))}
      </section>
      <section className={styles.mapSection} aria-labelledby="gallery-map-title">
        <h2 id="gallery-map-title" ref={mapHeading} tabIndex={-1}>Квесты на карте</h2>
        <PhotoMap quests={quests} onSelect={selectFromMap} />
      </section>
      {selected && (
        <PhotoModal quest={selected} pending={changes[selected.id]?.pending ?? false}
          error={changes[selected.id]?.error ?? ""}
          onToggle={() => void toggleFavorite(selected)} onClose={close} />
      )}
    </div>
  );
}
