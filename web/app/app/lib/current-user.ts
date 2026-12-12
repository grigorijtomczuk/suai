import "server-only";
import type { UserDTO } from "./contracts";
import { prisma } from "./prisma";
import { readSession } from "./auth";

export const publicUserFields = { id: true, name: true, email: true } as const;

// Авторизация учитывает актуальную запись в базе, а не только подпись JWT.
export async function getCurrentUser(): Promise<UserDTO | null> {
  const session = await readSession();
  if (!session) return null;
  return prisma.user.findUnique({
    where: { id: session.userId },
    select: publicUserFields,
  });
}
