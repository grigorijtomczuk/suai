import type { Metadata } from "next";
import { quests } from "@/app/data/quests";
import PlacesGallery from "./_components/PlacesGallery";

export const metadata: Metadata = { title: "Фотогалерея | QuestCity" };

export default function GalleryPage() {
  return (
    <main className="inner-page">
      <header className="page-intro container">
        <h1>Фотогалерея квестов</h1>
      </header>
      <PlacesGallery quests={quests} />
    </main>
  );
}
