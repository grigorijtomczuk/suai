import { NextResponse } from "next/server";
import type { QuestDTO } from "@/app/lib/contracts";
import { getCurrentUser } from "@/app/lib/current-user";
import { prisma } from "@/app/lib/prisma";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  try {
    const user = await getCurrentUser();
    const slug = new URL(request.url).searchParams.get("slug");
    const [quests, favorites] = await Promise.all([
      prisma.quest.findMany({
        where: slug === null ? undefined : { slug },
        orderBy: [{ createdAt: "asc" }, { slug: "asc" }],
        select: {
          id: true, slug: true, title: true, summary: true, address: true,
          genre: true, difficulty: true, duration: true,
          image: true, imageAlt: true, latitude: true, longitude: true,
        },
      }),
      user ? prisma.favoriteQuest.findMany({
        where: { userId: user.id },
        select: { questId: true },
      }) : [],
    ]);
    const favoriteIds = new Set(favorites.map(({ questId }) => questId));
    const result: QuestDTO[] = quests.map((quest) => ({
      ...quest,
      latitude: Number(quest.latitude),
      longitude: Number(quest.longitude),
      isFavorite: favoriteIds.has(quest.id),
    }));
    return NextResponse.json({ quests: result }, { headers });
  } catch {
    return NextResponse.json({ error: "Не удалось загрузить квесты." }, { status: 500, headers });
  }
}
