"use client";

import FormError from "@/app/ui/FormError";
import { IconArrowRight } from "@tabler/icons-react";
import DialogCloseButton from "@/app/ui/DialogCloseButton";
import FavoriteControl from "./FavoriteControl";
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
					<DialogCloseButton onClose={onClose} />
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
						О квесте <IconArrowRight size={20} aria-hidden="true" />
					</Link>
					<FavoriteControl
						title={quest.title}
						favorite={quest.isFavorite}
						pending={pending}
						onToggle={onToggle}
					/>
				</div>
				{user && error && <FormError>{error}</FormError>}
			</div>
		</Modal>
	);
}
