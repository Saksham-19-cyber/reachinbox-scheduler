import express from "express";
import cors from "cors";
import helmet from "helmet";
import basicAuth from "express-basic-auth";
import { createBullBoard } from "@bull-board/api";
import { BullMQAdapter } from "@bull-board/api/bullMQAdapter";
import { ExpressAdapter } from "@bull-board/express";
import { env } from "./config/env";
import { prisma } from "./lib/prisma";
import { redis } from "./lib/redis";
import { logger } from "./lib/logger";
import { emailQueue } from "./queues/emailQueue";
import { ensureSenders } from "./services/senders";
import { ensureIndex } from "./services/search";
import { errorHandler } from "./middleware/errors";
import authRoutes from "./routes/auth";
import emailRoutes from "./routes/emails";
import slackRoutes from "./routes/slack";

const log = logger("api");

async function main() {
  await ensureSenders();
  await ensureIndex();

  const app = express();
  app.set("trust proxy", 1);

  // ---- Live BullMQ dashboard (basic-auth protected) ----
  const boardAdapter = new ExpressAdapter();
  boardAdapter.setBasePath("/admin/queues");
  createBullBoard({ queues: [new BullMQAdapter(emailQueue)], serverAdapter: boardAdapter });
  app.use(
    "/admin/queues",
    basicAuth({ users: { [env.BULL_BOARD_USER]: env.BULL_BOARD_PASS }, challenge: true }),
    boardAdapter.getRouter()
  );

  app.use(helmet());
  app.use(cors({ origin: env.FRONTEND_URL, credentials: true }));
  app.use(express.json({ limit: "5mb" }));

  app.get("/health", async (_req, res) => {
    const [db, rd] = await Promise.allSettled([prisma.$queryRaw`SELECT 1`, redis.ping()]);
    res.json({ db: db.status === "fulfilled", redis: rd.status === "fulfilled" });
  });

  app.use("/api/auth", authRoutes);
  app.use("/api/slack", slackRoutes);
  app.use("/api", emailRoutes);
  app.use(errorHandler);

  const server = app.listen(env.PORT, () => {
    log.info(`API on http://localhost:${env.PORT}  ·  Bull Board on http://localhost:${env.PORT}/admin/queues`);
  });

  const shutdown = () => {
    server.close(async () => {
      await prisma.$disconnect();
      process.exit(0);
    });
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  log.error("API failed to start", err);
  process.exit(1);
});
