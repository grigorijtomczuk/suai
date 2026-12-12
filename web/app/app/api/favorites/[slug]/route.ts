import { NextResponse } from "next/server";
import { getCurrentUser } from "@/app/lib/current-user";
import { prisma } from "@/app/lib/prisma";

type Context = { params: Promise<{ slug: string }> };

export async function POST(_request: Request, context: Context) {
  return changeFavorite(context, true);
}

export async function DELETE(_request: Request, context: Context) {
  return changeFavorite(context, false);
}

async function changeFavorite({ params }: Context, add: boolean) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Войдите в профиль." }, { status: 401 });
    const { slug } = await params;
    const quest = await prisma.quest.findUnique({ where: { slug }, select: { id: true } });
    if (!quest) return NextResponse.json({ error: "Квест не найден." }, { status: 404 });

    // UUID берём из базы, а пользователя — только из проверенной сессии.
    const link = { userId: user.id, questId: quest.id };
    if (add) {
      await prisma.favoriteQuest.upsert({
        where: { userId_questId: link }, create: link, update: {},
      });
      return NextResponse.json({ favorite: true }, { status: 201 });
    }

    const result = await prisma.favoriteQuest.deleteMany({ where: link });
    return NextResponse.json({ deleted: result.count });
  } catch {
    return NextResponse.json({ error: "Не удалось обновить избранное." }, { status: 500 });
  }
}
