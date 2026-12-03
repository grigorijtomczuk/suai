import Link from "next/link";

import { quests } from "@/app/data/quests";

export default function QuestsPage() {
  return (
    <main className="inner-page">
      <section className="page-intro container">
        <h1>Городские квесты</h1>
      </section>

      <section className="quest-grid container" aria-label="Каталог квестов">
        {quests.map((quest) => (
          <article className="quest-card" key={quest.id}>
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
            <Link className="secondary-link" href={`/quests/${quest.id}`}>
              Подробнее <span aria-hidden="true">→</span>
            </Link>
          </article>
        ))}
      </section>
    </main>
  );
}
