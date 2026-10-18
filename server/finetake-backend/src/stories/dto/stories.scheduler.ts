
import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { StoriesService } from '../stories.service';

@Injectable()
export class StoriesScheduler {
  private readonly logger = new Logger(StoriesScheduler.name);

  constructor(private readonly storiesService: StoriesService) {}

  @Cron(CronExpression.EVERY_5_MINUTES)
  async handleExpiredStories() {
    try {
      const result =
        await this.storiesService.cleanupExpiredStories();

      if (result.removed > 0) {
        this.logger.log(
          `Expired stories cleanup completed: ${result.removed}/${result.scanned} removed.`,
        );
      }
    } catch (error) {
      this.logger.error(
        'Expired stories cleanup failed.',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
