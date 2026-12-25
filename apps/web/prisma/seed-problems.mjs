import "dotenv/config";
import { registerHooks } from "node:module";
import process from "node:process";
import { PrismaPg } from "@prisma/adapter-pg";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.includes("/node_modules/")) {
      return nextResolve(specifier, context);
    }
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      return nextResolve(specifier + ".ts", context);
    }
    return nextResolve(specifier, context);
  },
});

const { PrismaClient } = await import("../src/generated/prisma/client.ts");
const { seedCuratedProblems } = await import("../src/lib/execution/seed.ts");

const connectionString = process.env.DATABASE_URL?.trim();
if (!connectionString) {
  throw new Error("DATABASE_URL must be configured before running db:seed.");
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
try {
  const summary = await seedCuratedProblems(prisma);
  globalThis.console.log(
    `[db:seed] tracks=${summary.tracksSynced} modules=${summary.modulesSynced} topics=${summary.topicsSynced} problemsCreated=${summary.problemsCreated} revisionsCreated=${summary.revisionsCreated} testCasesCreated=${summary.testCasesCreated} problemsSkipped=${summary.problemsSkipped} placements=${summary.placementsSynced} prerequisites=${summary.prerequisitesSynced}`,
  );
} finally {
  await prisma.$disconnect();
}
