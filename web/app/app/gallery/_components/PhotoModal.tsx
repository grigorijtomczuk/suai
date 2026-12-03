"use client";

import Image from "next/image";
import Link from "next/link";
import type { Quest } from "@/app/data/quests";
import { useDemoAuth } from "@/app/providers/DemoAuthProvider";
import Modal from "@/app/ui/Modal";
import styles from "./PhotoModal.module.css";

export default function PhotoModal({ quest, favorite, onToggle, onClose }: {
  quest: Quest;
  favorite: boolean;
  onToggle: () => void;
  onClose: () => void;
}) {
  const { user } = useDemoAuth();
  return (
    <Modal titleId="quest-photo-title" className={styles.dialog} onClose={onClose}>
      <div className={styles.panel}>
        <div className={styles.heading}>
          <h2 id="quest-photo-title">{quest.title}</h2>
          <button type="button" className="ghost-button" data-initial-focus onClick={onClose}>Закрыть</button>
        </div>
        <Image src={quest.image} alt={quest.imageAlt} width={960} height={640}
          sizes="(max-width: 760px) 100vw, 700px" className={styles.photo} />
        <p>{quest.summary}</p>
        <p className={styles.address}>{quest.address}</p>
        <div className={styles.actions}>
          <Link className="secondary-link" href={`/quests/${quest.id}`}>О квесте</Link>
          {user ? (
            <button type="button" className="primary-button" onClick={onToggle}>
              {favorite ? "Убрать из избранного" : "В избранное"}
            </button>
          ) : <Link className="primary-link" href="/auth/login">Войти для избранного</Link>}
        </div>
        {user && (
          <p className={styles.note} role="status">
            {favorite && "Квест в избранном. "}Избранное сбросится после обновления страницы.
          </p>
        )}
      </div>
    </Modal>
  );
}
