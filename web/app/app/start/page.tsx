import Image from "next/image";
import Link from "next/link";

import FeatureCard from "@/app/ui/FeatureCard";

export default function StartPage() {
  return (
    <main>
      <section className="hero">
        <div className="hero__content container">
          <div className="hero__copy">
            <h1>
              Найдите квест,
              <span> который запомнится.</span>
            </h1>
            <p className="hero__description">
              Детективы, мистика и городские экспедиции в одном каталоге.
              Сравните сюжеты, сложность и формат — и выбирайте приключение на
              вечер.
            </p>
            <Link className="primary-link" href="/quests">
              Смотреть квесты <span aria-hidden="true">→</span>
            </Link>
          </div>

          <figure className="hero__visual">
            {/* Priority ускоряет загрузку изображения в первом экране. */}
            <Image
              src="/hero.jpg"
              alt="Команда участников разгадывает тайну квеста"
              fill
              priority
              sizes="(max-width: 820px) 100vw, 42vw"
            />
            <figcaption>Для друзей, пары или всей семьи</figcaption>
          </figure>
        </div>
      </section>

      <section className="features container" aria-labelledby="features-title">
        <div className="section-heading">
          <h2 id="features-title">Всё для выбора — в одном месте</h2>
          <p>
            Детектив, мистика или городское приключение — сравните варианты и
            найдите сценарий для своей команды.
          </p>
        </div>

        {/* Один компонент получает разные данные через типизированные props. */}
        <div className="feature-grid">
          <FeatureCard
            tone="accent"
            title="Каталог квестов"
            description="Сюжет, жанр и главные параметры каждого приключения на одной карточке."
          />
          <FeatureCard
            tone="coral"
            title="Параметры игры"
            description="Сравните сложность, длительность и размер команды."
          />
          <FeatureCard
            tone="plain"
            title="Личный кабинет"
            description="Войдите, чтобы открыть свой профиль."
          />
        </div>
      </section>

      <section className="mission container" aria-labelledby="mission-title">
        <h2 id="mission-title">
          Меньше времени на поиск. Больше — на впечатления.
        </h2>
        <p>
          Вся важная информация о квестах собрана рядом, чтобы выбор следующего
          приключения занимал минуты, а не вечер.
        </p>
      </section>

      <footer className="site-footer container">
        <p>QuestCity · городские квесты в одном месте</p>
        <Link className="text-link" href="/about">
          О сервисе <span aria-hidden="true">→</span>
        </Link>
      </footer>
    </main>
  );
}
