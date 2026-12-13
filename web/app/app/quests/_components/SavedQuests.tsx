"use client";

import Link from "next/link";
import QuestCard from "./QuestCard";
import { useQuests } from "./useQuests";
import styles from "./QuestCatalog.module.css";

export default function SavedQuests() {
  const { state, changes, retry, toggleFavorite } = useQuests();
  const saved = state.status === "ready" ? state.quests.filter((quest) => quest.isFavorite) : [];

  return (
    <section className={`container ${styles.savedSection}`} aria-labelledby="saved-quests-title">
      <h2 id="saved-quests-title">Избранные квесты</h2>
      {state.status === "loading" && <p role="status">Загружаем избранное…</p>}
      {state.status === "error" && (
        <div className={styles.feedback}>
          <p role="alert">Не удалось загрузить избранное.</p>
          <button type="button" className="ghost-button" onClick={retry}>Повторить</button>
        </div>
      )}
      {state.status === "ready" && saved.length === 0 && (
        <div className={styles.feedback}>
          <p role="status">У вас пока нет избранных квестов.</p>
          <Link className="text-link" href="/quests">Открыть каталог</Link>
        </div>
      )}
      {saved.length > 0 && (
        <div className={styles.grid}>
          {saved.map((quest) => (
            <QuestCard key={quest.id} quest={quest}
              sizes="(min-width: 1228px) 374px, (min-width: 1024px) 30vw, (min-width: 580px) 46vw, 100vw"
              pending={changes[quest.id]?.pending} error={changes[quest.id]?.error}
              onToggle={() => void toggleFavorite(quest)} />
          ))}
        </div>
      )}
    </section>
  );
}
