import { NextResponse } from "next/server";
import { getCurrentUser } from "@/app/lib/current-user";
import { prisma } from "@/app/lib/prisma";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Войдите в профиль." }, { status: 401 });
  const favorites = await prisma.favoriteQuest.findMany({
    where: { userId: user.id },
    select: { quest: { select: { slug: true } } },
  });
  return NextResponse.json({ favorites: favorites.map(({ quest }) => quest.slug) },
    { headers: { "Cache-Control": "private, no-store" } });
}
