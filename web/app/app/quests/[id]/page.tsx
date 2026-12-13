import { IconArrowLeft } from "@tabler/icons-react";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";

import { prisma } from "@/app/lib/prisma";
import DetailFavorite from "../_components/DetailFavorite";

export default async function QuestPage({ params }: { params: Promise<{ id: string }> }) {
	// В актуальном App Router params является Promise и читается через await.
	const { id } = await params;
	const quest = await prisma.quest.findUnique({
		where: { slug: id },
		select: {
			genre: true, title: true, summary: true, difficulty: true, duration: true,
			teamSize: true, address: true, image: true, imageAlt: true,
		},
	});

	if (!quest) {
		notFound();
	}

	return (
		<main className="inner-page quest-detail">
			<section className="page-intro container">
				<p className="tag">{quest.genre}</p>
				<h1>{quest.title}</h1>
				<p>{quest.summary}</p>
			</section>

			<div className="quest-detail__media container">
				<Image className="quest-detail__photo" src={quest.image} alt={quest.imageAlt}
					fill sizes="(min-width: 1228px) 1180px, 100vw" preload />
			</div>

			<section className="detail-panel container" aria-label="Параметры квеста">
				<dl className="detail-grid">
					<div>
						<dt>Сложность</dt>
						<dd>{quest.difficulty}</dd>
					</div>
					<div>
						<dt>Продолжительность</dt>
						<dd>{quest.duration} минут</dd>
					</div>
					<div>
						<dt>Команда</dt>
						<dd>{quest.teamSize}</dd>
					</div>
					<div>
						<dt>Адрес</dt>
						<dd>{quest.address}</dd>
					</div>
				</dl>
				<div className="quest-detail__actions">
					<DetailFavorite slug={id} title={quest.title} />
					<Link className="text-link" href="/quests">
						<IconArrowLeft size={20} aria-hidden="true" /> Вернуться к каталогу
					</Link>
				</div>
			</section>
		</main>
	);
}
