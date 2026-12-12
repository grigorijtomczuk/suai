import "dotenv/config";
import { hash } from "bcrypt";
import { prisma } from "../app/lib/prisma";
import { questSeeds } from "./quest-seed-data";

async function main() {
  const email = process.env.SEED_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_PASSWORD;
  if (!email || !password || password.length < 8 || Buffer.byteLength(password) > 72) {
    throw new Error("Configure SEED_EMAIL and a valid SEED_PASSWORD");
  }

  // Хешируем учебный пароль, а обновление проверяет уникальный email.
  const passwordHash = await hash(password, 12);
  const user = await prisma.user.upsert({
    where: { email },
    update: { name: "Тестовый игрок", passwordHash },
    create: { name: "Тестовый игрок", email, passwordHash },
  });

  // Сохраняем исходный каталог ЛР3, обновляя каждую запись по slug.
  for (const { slug, ...data } of questSeeds) {
    await prisma.quest.upsert({ where: { slug }, update: data, create: { slug, ...data } });
  }

  const quest = await prisma.quest.findUniqueOrThrow({ where: { slug: questSeeds[0].slug } });
  await prisma.favoriteQuest.upsert({
    where: { userId_questId: { userId: user.id, questId: quest.id } },
    update: {},
    create: { userId: user.id, questId: quest.id },
  });
  console.log("Seed complete: 1 demo user, 3 quests, 1 favorite");
}

main().catch(() => {
  console.error("Seed failed. Check local configuration and PostgreSQL.");
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
