"use client";

import Image from "next/image";
import Link from "next/link";
import type { Quest } from "@/app/data/quests";
import { useAuth } from "@/app/providers/AuthProvider";
import Modal from "@/app/ui/Modal";
import styles from "./PhotoModal.module.css";

export default function PhotoModal({
	quest,
	favorite,
	pending,
	loadingFailed,
	error,
	onRetry,
	onToggle,
	onClose,
}: {
	quest: Quest;
	favorite: boolean;
	pending: boolean;
	loadingFailed: boolean;
	error: string;
	onRetry: () => void;
	onToggle: () => void;
	onClose: () => void;
}) {
	const { user, loading } = useAuth();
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
					<Link className="secondary-link" href={`/quests/${quest.id}`}>
						О квесте
					</Link>
					{loading ? <span role="status">Загружаем профиль…</span> : user ? (
						<button type="button" className="primary-button" onClick={loadingFailed ? onRetry : onToggle} disabled={pending}>
							{pending ? "Загрузка…" : loadingFailed ? "Повторить загрузку" : favorite ? "Убрать из избранного" : "В избранное"}
						</button>
					) : (
						<Link className="primary-link" href="/auth/login">
							Войти для сохранения
						</Link>
					)}
				</div>
				{user && favorite && (
					<p className={styles.note} role="status">
						Квест в избранном.
					</p>
				)}
				{user && loadingFailed && <p className="form-error" role="alert">Не удалось загрузить избранное.</p>}
				{user && error && <p className="form-error" role="alert">{error}</p>}
			</div>
		</Modal>
	);
}
