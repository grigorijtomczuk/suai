"use client";

import { useEffect, useRef, useState } from "react";
import type { QuestDTO } from "@/app/lib/contracts";
import { useAuth } from "@/app/providers/AuthProvider";

type QuestState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; quests: QuestDTO[] };

type FavoriteChange = { pending: boolean; error?: string };

export function useQuests(slug?: string) {
  const { user, refresh } = useAuth();
  const [state, setState] = useState<QuestState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [changes, setChanges] = useState<Record<string, FavoriteChange>>({});
  const pendingIds = useRef(new Set<string>());

  useEffect(() => {
    const controller = new AbortController();
    const url = slug ? `/api/quests?slug=${encodeURIComponent(slug)}` : "/api/quests";
    async function loadQuests() {
      try {
        const response = await fetch(url, { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error("Quest request failed");
        const { quests } = await response.json() as { quests: QuestDTO[] };
        if (!Array.isArray(quests)) throw new Error("Invalid quest response");
        if (!controller.signal.aborted) setState({ status: "ready", quests });
      } catch {
        if (!controller.signal.aborted) setState({ status: "error" });
      }
    }
    void loadQuests();
    return () => controller.abort();
  }, [attempt, slug]);

  function retry() {
    setState({ status: "loading" });
    setAttempt((previous) => previous + 1);
  }

  async function toggleFavorite(quest: QuestDTO) {
    if (!user || pendingIds.current.has(quest.id)) return;
    const favorite = !quest.isFavorite;
    pendingIds.current.add(quest.id);
    setChanges((previous) => ({ ...previous, [quest.id]: { pending: true } }));
    let error: string | undefined;
    try {
      const response = await fetch(`/api/favorites/${encodeURIComponent(quest.slug)}`, {
        method: favorite ? "POST" : "DELETE",
      });
      if (response.status === 401) {
        await refresh();
        error = "Войдите в профиль снова.";
      } else if (response.ok) {
        // Сервер подтвердил изменение только для этого квеста.
        setState((current) => current.status === "ready" ? {
          status: "ready",
          quests: current.quests.map((item) => item.id === quest.id
            ? { ...item, isFavorite: favorite } : item),
        } : current);
      } else {
        const body = await response.json().catch(() => null) as { error?: string } | null;
        error = body?.error || "Не удалось обновить избранное. Попробуйте ещё раз.";
      }
    } catch {
      error = "Не удалось обновить избранное. Попробуйте ещё раз.";
    } finally {
      pendingIds.current.delete(quest.id);
      setChanges((previous) => ({ ...previous, [quest.id]: { pending: false, error } }));
    }
  }

  return { state, changes, retry, toggleFavorite };
}
