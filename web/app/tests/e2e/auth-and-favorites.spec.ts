import "dotenv/config";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { prisma } from "../../app/lib/prisma";

const email = `questcity-e2e-${randomUUID()}@example.test`;
const password = randomUUID();

test.afterAll(async () => {
  try {
    // Удаляем только созданного в этом запуске пользователя. Связи удалит PostgreSQL.
    await prisma.user.deleteMany({ where: { email } });
  } finally {
    await prisma.$disconnect();
  }
});

test("регистрация, избранное после перезагрузки и выход", async ({ page }) => {
  await page.goto("/auth/register");
  await page.getByLabel("Имя", { exact: true }).fill("Игрок QuestCity");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Пароль", { exact: true }).fill(password);
  await page.getByLabel("Повторите пароль").fill(password);
  await page.getByRole("button", { name: "Создать профиль" }).click();
  await expect(page).toHaveURL(/\/gallery$/);

  const card = page.getByRole("button", { name: /Полуночный архив/ }).and(
    page.getByRole("button", { name: /Раскройте тайну/ }),
  );
  const dialog = page.getByRole("dialog", { name: "Полуночный архив" });
  await card.click();
  await dialog.getByRole("button", { name: "В избранное", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Убрать из избранного" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(card).toBeFocused();

  await page.reload();
  await expect(page.getByRole("button", { name: "Убрать из избранного: Полуночный архив" })).toBeVisible();
  await card.click();
  await expect(dialog.getByRole("button", { name: "Убрать из избранного" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Меню" }).click();
  const menu = page.getByRole("dialog", { name: "Меню" });
  await expect(menu.getByText("Игрок QuestCity")).toBeVisible();
  await menu.getByRole("button", { name: "Выйти" }).click();
  await card.click();
  await expect(dialog.getByRole("link", { name: "Войти для сохранения" })).toBeVisible();
});
