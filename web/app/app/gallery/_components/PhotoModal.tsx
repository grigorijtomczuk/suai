"use client";

import Image from "next/image";
import Link from "next/link";
import type { QuestDTO } from "@/app/lib/contracts";
import { useAuth } from "@/app/providers/AuthProvider";
import Modal from "@/app/ui/Modal";
import styles from "./PhotoModal.module.css";

export default function PhotoModal({
	quest,
	pending,
	error,
	onToggle,
	onClose,
}: {
	quest: QuestDTO;
	pending: boolean;
	error: string;
	onToggle: () => void;
	onClose: () => void;
}) {
	const { user } = useAuth();
	return (
		<Modal titleId="quest-photo-title" className={styles.dialog} onClose={onClose}>
			<div className={styles.panel}>
				<div className={styles.heading}>
					<h2 id="quest-photo-title">{quest.title}</h2>
					<button type="button" className="ghost-button" data-initial-focus onClick={onClose}>
						Закрыть
					</button>
				</div>
				<Image
					src={quest.image}
					alt={quest.imageAlt}
					width={960}
					height={640}
					sizes="(max-width: 760px) 100vw, 700px"
					className={styles.photo}
				/>
				<p>{quest.summary}</p>
				<p className={styles.address}>{quest.address}</p>
				<div className={styles.actions}>
					<Link className="secondary-link" href={`/quests/${quest.slug}`}>
						О квесте
					</Link>
					{user ? (
						<button type="button" className="primary-button" onClick={onToggle} disabled={pending}>
							{pending ? "Сохраняем…" : quest.isFavorite ? "Убрать из избранного" : "В избранное"}
						</button>
					) : (
						<Link className="primary-link" href="/auth/login">
							Войти для сохранения
						</Link>
					)}
				</div>
				{user && quest.isFavorite && (
					<p className={styles.note} role="status">
						Квест в избранном.
					</p>
				)}
				{user && error && <p className="form-error" role="alert">{error}</p>}
			</div>
		</Modal>
	);
}
