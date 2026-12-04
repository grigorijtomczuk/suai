import "dotenv/config";
import { Prisma } from "@prisma/client";
import { prisma } from "../app/lib/prisma";

type ConnectionInfo = { database: string; role: string; port: number };

async function main() {
  try {
    // Explicit connection exposes Prisma's initialization error code.
    await prisma.$connect();
    const [connection] = await prisma.$queryRaw<ConnectionInfo[]>`
      SELECT current_database() AS database,
             current_user AS role,
             inet_server_port() AS port
    `;

    if (!connection) throw new Error("Missing connection result");
    console.log("Prisma connected:", connection);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  const code =
    error instanceof Prisma.PrismaClientInitializationError
      ? error.errorCode
      : error instanceof Prisma.PrismaClientKnownRequestError
        ? error.code
        : undefined;

  // Avoid printing an exception, stack trace or URL with local credentials.
  switch (code) {
    case "P1000":
      console.error("P1000: PostgreSQL rejected the application credentials.");
      break;
    case "P1001":
      console.error("P1001: PostgreSQL is unreachable. Check the service and port.");
      break;
    default:
      console.error("Prisma connection check failed. Verify the local database settings.");
  }
  process.exitCode = 1;
});
