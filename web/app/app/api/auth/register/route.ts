import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { hash } from "bcrypt";
import { NextResponse } from "next/server";
import { createSession, signSession } from "@/app/lib/auth";
import { publicUserFields } from "@/app/lib/current-user";
import { prisma } from "@/app/lib/prisma";
import { validateRegistration } from "@/app/lib/validation";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const { name, email, password, errors } = validateRegistration(body);
  if (errors.length) return NextResponse.json({ errors }, { status: 400 });

  try {
    // Проверяем возможность подписать сессию до создания записи.
    const id = randomUUID();
    const token = await signSession({ userId: id, name });
    const passwordHash = await hash(password, 12);
    const user = await prisma.user.create({
      data: { id, name, email, passwordHash },
      select: publicUserFields,
    });
    await createSession(token);
    return NextResponse.json({ user }, { status: 201 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ errors: ["Этот email уже зарегистрирован."] }, { status: 409 });
    }
    return NextResponse.json({ errors: ["Не удалось создать профиль. Попробуйте ещё раз."] }, { status: 500 });
  }
}
