import Link from "next/link";

import { prisma } from "@/app/lib/prisma";

export const dynamic = "force-dynamic";

export default async function QuestsPage() {
  const quests = await prisma.quest.findMany({
    orderBy: [{ createdAt: "asc" }, { slug: "asc" }],
    select: { slug: true, genre: true, title: true, summary: true, difficulty: true, duration: true },
  });
  return (
    <main className="inner-page">
      <section className="page-intro container">
        <h1>Городские квесты</h1>
      </section>

      <section className="quest-grid container" aria-label="Каталог квестов">
        {!quests.length && <p>Квесты пока не добавлены.</p>}
        {quests.map((quest) => (
          <article className="quest-card" key={quest.slug}>
            <p className="tag">{quest.genre}</p>
            <h2>{quest.title}</h2>
            <p className="quest-card__summary">{quest.summary}</p>
            <dl className="quest-facts">
              <div>
                <dt>Сложность</dt>
                <dd>{quest.difficulty}</dd>
              </div>
              <div>
                <dt>Время</dt>
                <dd>{quest.duration} минут</dd>
              </div>
            </dl>
            <Link className="secondary-link" href={`/quests/${quest.slug}`}>
              Подробнее <span aria-hidden="true">→</span>
            </Link>
          </article>
        ))}
      </section>
    </main>
  );
}
