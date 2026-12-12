import { compare } from "bcrypt";
import { NextResponse } from "next/server";
import { createSession, signSession } from "@/app/lib/auth";
import { prisma } from "@/app/lib/prisma";
import { validateLogin } from "@/app/lib/validation";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const { email, password, errors } = validateLogin(body);
  if (errors.length) return NextResponse.json({ errors }, { status: 400 });

  try {
    const account = await prisma.user.findUnique({ where: { email } });
    if (!account || !(await compare(password, account.passwordHash))) {
      return NextResponse.json({ errors: ["Неверный email или пароль."] }, { status: 401 });
    }
    const user = { id: account.id, name: account.name, email: account.email };
    await createSession(await signSession({ userId: user.id, name: user.name }));
    return NextResponse.json({ user });
  } catch {
    return NextResponse.json({ errors: ["Не удалось войти. Попробуйте ещё раз."] }, { status: 500 });
  }
}
