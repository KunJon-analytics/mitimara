import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

// PrismaClient is cached on the `global` object unconditionally across
// environments so hot reloads and warm invocations reuse a single bounded
// connection pool instead of exhausting the database connection limit.
//
// Learn more:
// https://pris.ly/d/help/next-js-best-practices

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function createPrismaClient() {
  const adapter = new PrismaPg({
    connectionString: process.env.DATABASE_URL!,
    max: 5,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
  });

  return new PrismaClient({ adapter });
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

// Persist the client across warm invocations in every environment so a single
// bounded connection pool is reused instead of opening pools per invocation.
globalForPrisma.prisma = prisma;

export default prisma;
