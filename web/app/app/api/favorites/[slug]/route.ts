import { NextResponse } from "next/server";
import { getCurrentUser } from "@/app/lib/current-user";
import { prisma } from "@/app/lib/prisma";

type Context = { params: Promise<{ slug: string }> };

export async function POST(_request: Request, { params }: Context) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Войдите в профиль." }, { status: 401 });
  const { slug } = await params;
  const quest = await prisma.quest.findUnique({ where: { slug }, select: { id: true } });
  if (!quest) return NextResponse.json({ error: "Квест не найден." }, { status: 404 });

  // UUID берём из базы, а пользователя — только из проверенной сессии.
  await prisma.favoriteQuest.upsert({
    where: { userId_questId: { userId: user.id, questId: quest.id } },
    create: { userId: user.id, questId: quest.id },
    update: {},
  });
  return NextResponse.json({ favorite: true }, { status: 201 });
}

export async function DELETE(_request: Request, { params }: Context) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Войдите в профиль." }, { status: 401 });
  const { slug } = await params;
  const result = await prisma.favoriteQuest.deleteMany({
    where: { userId: user.id, quest: { slug } },
  });
  return NextResponse.json({ deleted: result.count });
}
