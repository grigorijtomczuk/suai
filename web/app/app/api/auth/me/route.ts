import { NextResponse } from "next/server";
import { getCurrentUser } from "@/app/lib/current-user";

export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const user = await getCurrentUser();
    return NextResponse.json({ user }, { headers });
  } catch {
    return NextResponse.json({ error: "Не удалось загрузить профиль." }, { status: 500, headers });
  }
}
