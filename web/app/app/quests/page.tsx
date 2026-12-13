import QuestCatalog from "./_components/QuestCatalog";

export default function QuestsPage() {
  return (
    <main className="inner-page">
      <header className="page-intro container">
        <h1>Городские квесты</h1>
      </header>
      <QuestCatalog />
    </main>
  );
}
