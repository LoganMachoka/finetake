import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';

const SLOW_QUERY_MS = 300;
const MAX_CONNECT_ATTEMPTS = 5;

@Injectable()
export class PrismaService
  extends PrismaClient<Prisma.PrismaClientOptions, 'query' | 'warn' | 'error'>
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    super({
      log: [
        { emit: 'event', level: 'query' },
        { emit: 'event', level: 'warn' },
        { emit: 'event', level: 'error' },
      ],
      errorFormat: 'minimal',
      // Prisma >= 5.10. Remove this line if you're on an older version.
      transactionOptions: { maxWait: 5_000, timeout: 10_000 },
    });
  }

  async onModuleInit() {
    this.$on('query', (e) => {
      // Log query text + duration only. Never e.params (PII, tokens, hashes).
      if (e.duration >= SLOW_QUERY_MS) {
        this.logger.warn(`Slow query ${e.duration}ms: ${e.query}`);
      }
    });
    this.$on('warn', (e) => this.logger.warn(e.message));
    this.$on('error', (e) => this.logger.error(e.message));

    // Retry so Docker/Postgres start-order races don't kill the container.
    for (let attempt = 1; ; attempt++) {
      try {
        await this.$connect();
        return;
      } catch (err) {
        if (attempt >= MAX_CONNECT_ATTEMPTS) throw err; // fail fast, let the orchestrator restart us
        this.logger.warn(`DB connect failed (attempt ${attempt}/${MAX_CONNECT_ATTEMPTS}), retrying...`);
        await new Promise((resolve) => setTimeout(resolve, attempt * 1_000));
      }
    }
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }

  /** For your /health endpoint (Terminus or a plain controller). */
  async isHealthy(): Promise<boolean> {
    try {
      await this.$queryRaw`SELECT 1`;
      return true;
    } catch {
      return false;
    }
  }
}