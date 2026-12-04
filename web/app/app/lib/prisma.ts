import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as typeof globalThis & {
  questCityPrisma?: PrismaClient;
};

// Keep a single client when Next.js hot-reloads server modules in development.
export const prisma = globalForPrisma.questCityPrisma ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.questCityPrisma = prisma;
}
