import Link from "next/link";
import { notFound } from "next/navigation";

import { prisma } from "@/app/lib/prisma";

export default async function QuestPage({ params }: { params: Promise<{ id: string }> }) {
	// В актуальном App Router params является Promise и читается через await.
	const { id } = await params;
	const quest = await prisma.quest.findUnique({
		where: { slug: id },
		select: { genre: true, title: true, summary: true, difficulty: true, duration: true, teamSize: true, address: true },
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
				<Link className="secondary-link" href="/quests">
					<span aria-hidden="true">←</span> Вернуться к каталогу
				</Link>
			</section>
		</main>
	);
}
