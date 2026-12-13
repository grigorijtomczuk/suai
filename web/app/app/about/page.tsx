import { IconArrowRight } from "@tabler/icons-react";
import Link from "next/link";

// Массив позволяет выводить однотипные пункты без повторения разметки.
const selectionTips = [
  "Жанр и атмосфера",
  "Состав команды",
  "Уровень сложности",
  "Продолжительность",
  "Расположение",
];

export default function AboutPage() {
  return (
    <main className="about-page">
      <section className="about-hero container">
        <h1>О QuestCity</h1>
        <p className="about-lead">
          QuestCity — каталог городских квестов. Сравните жанр, сложность
          и длительность перед тем, как выбрать игру.
        </p>
      </section>

      {/* Карточки группируют преимущества и ориентиры для выбора квеста. */}
      <section className="about-grid container" aria-label="Преимущества сервиса">
        <article className="about-card about-card--wide">
          <h2>Что есть в каталоге</h2>
          <p>
            В карточке каждого квеста есть описание сюжета, адрес площадки
            и число игроков.
          </p>
        </article>

        <article className="about-card">
          <h2>Приключение для вашей компании</h2>
          <p>
            Для двоих подойдут «Полуночный архив» и «Дом часовщика».
            Если вас шестеро, присмотритесь к «Сигналу над Невой».
          </p>
        </article>

        <article className="about-card">
          <h2>На что обратить внимание</h2>
          <ul className="section-list">
            {/* Текст пункта уникален, поэтому используется как стабильный key. */}
            {selectionTips.map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </ul>
        </article>
      </section>

      <footer className="about-footer container">
        <Link className="primary-link" href="/quests">
          Смотреть квесты <IconArrowRight size={20} aria-hidden="true" />
        </Link>
      </footer>
    </main>
  );
}
