// Readonly не позволяет компоненту изменять полученные свойства.
type FeatureCardProps = Readonly<{
  title: string;
  description: string;
  tone: "accent" | "coral" | "plain";
}>;

export default function FeatureCard({
  title,
  description,
  tone,
}: FeatureCardProps) {
  return (
    // Article сохраняет смысл карточки как самостоятельного материала.
    <article className={`feature-card feature-card--${tone}`}>
      <h3>{title}</h3>
      <p>{description}</p>
    </article>
  );
}
