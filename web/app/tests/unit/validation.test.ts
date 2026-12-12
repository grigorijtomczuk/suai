import { describe, expect, it } from "vitest";
import { normalizeEmail, validateRegistration } from "@/app/lib/validation";

const input = {
  name: " Игрок QuestCity ",
  email: " PLAYER@example.test ",
  password: "example-password",
  confirmPassword: "example-password",
};

describe("Проверка регистрации", () => {
  it("нормализует адрес", () => {
    expect(normalizeEmail(input.email)).toBe("player@example.test");
  });

  it("принимает корректные данные", () => {
    expect(validateRegistration(input)).toEqual({
      name: "Игрок QuestCity", email: "player@example.test",
      password: input.password, errors: [],
    });
  });

  it("отклоняет короткий пароль", () => {
    const result = validateRegistration({ ...input, password: "short", confirmPassword: "short" });
    expect(result.errors).toEqual(["Пароль должен содержать не менее 8 символов и не более 72 байт."]);
  });

  it("отклоняет несовпадающее подтверждение", () => {
    expect(validateRegistration({ ...input, confirmPassword: "different" }).errors)
      .toEqual(["Пароли не совпадают."]);
  });
});
