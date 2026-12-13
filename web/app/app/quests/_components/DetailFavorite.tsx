"use client";

import { useAuth } from "@/app/providers/AuthProvider";
import FavoriteControl from "./FavoriteControl";
import { useQuests } from "./useQuests";
import FormError from "@/app/ui/FormError";

export default function DetailFavorite({ slug, title }: { slug: string; title: string }) {
  const { user, status } = useAuth();
  if (status === "loading") return <p role="status">Загружаем избранное…</p>;
  if (!user) return <FavoriteControl title={title} />;
  return <SavedQuest key={`${user.id}:${slug}`} slug={slug} />;
}

function SavedQuest({ slug }: { slug: string }) {
  const { state, changes, retry, toggleFavorite } = useQuests(slug);
  if (state.status === "loading") return <p role="status">Загружаем избранное…</p>;
  if (state.status === "error") return (
    <>
      <FormError>Не удалось загрузить избранное.</FormError>
      <button type="button" className="ghost-button" onClick={retry}>Повторить</button>
    </>
  );

  const quest = state.quests[0];
  if (!quest) return <p role="status">Квест недоступен.</p>;
  const change = changes[quest.id];
  return (
    <>
      <FavoriteControl title={quest.title} favorite={quest.isFavorite}
        pending={change?.pending} onToggle={() => void toggleFavorite(quest)} />
      {change?.error && <FormError>{change.error}</FormError>}
    </>
  );
}
