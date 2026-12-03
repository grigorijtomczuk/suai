"use client";

import Image from "next/image";
import { useCallback, useRef, useState } from "react";
import type { Quest } from "@/app/data/quests";
import PhotoModal from "./PhotoModal";
import PhotoMap from "./PhotoMap";
import styles from "./PlacesGallery.module.css";

export default function PlacesGallery({ quests }: { quests: Quest[] }) {
  const [selected, setSelected] = useState<Quest | null>(null);
  const [favorites, setFavorites] = useState(() => new Set<string>());
  const returnFocus = useRef<HTMLElement | null>(null);
  const mapHeading = useRef<HTMLHeadingElement>(null);

  const selectFromMap = useCallback((quest: Quest) => {
    returnFocus.current = mapHeading.current;
    setSelected(quest);
  }, []);

  function close() {
    setSelected(null);
    const target = returnFocus.current;
    requestAnimationFrame(() => target?.focus({ preventScroll: true }));
  }

  function toggleFavorite(id: string) {
    setFavorites((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <>
      <section className={`container ${styles.grid}`} aria-label="Фотографии квестов">
        {quests.map((quest) => (
          <button key={quest.id} type="button" className={styles.card}
            aria-haspopup="dialog"
            onClick={(event) => {
              returnFocus.current = event.currentTarget;
              setSelected(quest);
            }}>
            <Image className={styles.photo} src={quest.image} alt={quest.imageAlt}
              width={720} height={480} sizes="(max-width: 660px) 100vw, (max-width: 980px) 50vw, 33vw" />
            <span className={styles.copy}>
              <strong>{quest.title}</strong>
              <span>{quest.summary}</span>
            </span>
          </button>
        ))}
      </section>
      <section className={`container ${styles.mapSection}`} aria-labelledby="gallery-map-title">
        <h2 id="gallery-map-title" ref={mapHeading} tabIndex={-1}>Квесты на карте</h2>
        <PhotoMap quests={quests} onSelect={selectFromMap} />
      </section>
      {selected && (
        <PhotoModal quest={selected} favorite={favorites.has(selected.id)}
          onToggle={() => toggleFavorite(selected.id)} onClose={close} />
      )}
    </>
  );
}
