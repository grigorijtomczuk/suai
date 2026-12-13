"use client";

import FormError from "@/app/ui/FormError";
import Image from "next/image";
import Link from "next/link";
import { useId, type MouseEvent } from "react";
import type { QuestDTO } from "@/app/lib/contracts";
import FavoriteControl from "./FavoriteControl";
import styles from "./QuestCatalog.module.css";

export default function QuestCard({ quest, sizes, priority, pending, error, onOpen, onToggle }: {
  quest: QuestDTO;
  sizes: string;
  priority?: boolean;
  pending?: boolean;
  error?: string;
  onOpen?: (event: MouseEvent<HTMLButtonElement>) => void;
  onToggle: () => void;
}) {
  const id = useId();
  const description = `${id}-meta ${id}-summary`;
  const contents = (
    <>
      <span className={styles.photo}>
        <Image src={quest.image} alt={quest.imageAlt}
          fill sizes={sizes} loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : undefined} />
      </span>
      <span className={styles.copy}>
        <span className={styles.cardMeta} id={`${id}-meta`}>{quest.genre} · {quest.duration} мин · {quest.difficulty}</span>
        <strong>{quest.title}</strong>
        <span id={`${id}-summary`}>{quest.summary}</span>
      </span>
    </>
  );

  return (
    <article className={styles.card}>
      {onOpen ? (
        <button type="button" className={styles.openCard} aria-haspopup="dialog"
          aria-label={quest.title} aria-describedby={description} onClick={onOpen}>{contents}</button>
      ) : (
        <Link className={styles.openCard} href={`/quests/${quest.slug}`}
          aria-label={quest.title} aria-describedby={description}>{contents}</Link>
      )}
      <FavoriteControl className={styles.cardFavorite} compact title={quest.title}
        favorite={quest.isFavorite} pending={pending} onToggle={onToggle} />
      {error && <FormError className={styles.cardError}>{error}</FormError>}
    </article>
  );
}
