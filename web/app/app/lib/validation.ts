export function normalizeEmail(value: string) {
  return value.trim().toLowerCase();
}

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
}

function string(value: unknown): string {
  return typeof value === "string" ? value : "";
}

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateLogin(value: unknown) {
  const fields = record(value);
  const email = normalizeEmail(string(fields.email));
  const password = string(fields.password);
  const errors: string[] = [];
  if (!emailPattern.test(email) || email.length > 254) errors.push("Введите корректный email.");
  // bcrypt обрабатывает не более 72 байт, поэтому длинные пароли отклоняются.
  if (password.length < 8 || Buffer.byteLength(password) > 72) {
    errors.push("Пароль должен содержать не менее 8 символов и не более 72 байт.");
  }
  return { email, password, errors };
}

export function validateRegistration(value: unknown) {
  const fields = record(value);
  const name = string(fields.name).trim();
  const { email, password, errors } = validateLogin(fields);
  if (name.length < 2 || name.length > 80) errors.push("Имя должно содержать от 2 до 80 символов.");
  if (password !== string(fields.confirmPassword)) errors.push("Пароли не совпадают.");
  return { name, email, password, errors };
}
