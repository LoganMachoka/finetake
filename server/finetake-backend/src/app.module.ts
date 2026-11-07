
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { BullModule } from '@nestjs/bullmq';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';

import { AuthModule } from './auth/auth.module';
import { SuperAdminBootstrap } from './bootstrap/super-admin.service';
import { CommonModule } from './common/common.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { Env, validateEnv } from './config/env';
import { GalleriesModule } from './galleries/galleries.module';
import { HealthController } from './health/health.controller';
import { PaymentsModule } from './payments/payments.module';
import { PostsModule } from './posts/posts.module';
import { PrismaModule } from './prisma/prisma.module';
import { UsersModule } from './users/users.module';
import { FinetakeCloudinaryModule } from './shared/cloudinary/cloudinary.module';
import { StoriesModule } from './stories/stories.module';

import { NotificationsModule } from './notifications/notification.module';
import { ConversationsModule } from './conversations/conversations.module';
import { PhotographerDashboardModule } from './photographer-dashboard/photographer-dashboard.module';
import { EditorDashboardModule } from './editor-dashboard/editor-dashboard.module';
import { StudioDashboardModule } from './studio-dashboard/studio-dashboard.module';
import { AdminDashboardModule } from './admin-dashboard/admin-dashboard.module';
import { PhotographyServicesModule } from './photography-services/photography-services.module';
import { BookingsModule } from './bookings/bookings.module';
import { AvailabilityModule } from './availability/availability.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
    }),

    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        secret: config.get('JWT_ACCESS_SECRET', { infer: true }),
        signOptions: {
          expiresIn: config.get('JWT_ACCESS_TTL', { infer: true }),
          algorithm: 'HS256',
        },
      }),
    }),

    BullModule.forRoot({
      connection: {
        host: process.env.REDIS_HOST || '127.0.0.1',
        port: Number(process.env.REDIS_PORT || 6379),
        ...(process.env.REDIS_PASSWORD
          ? { password: process.env.REDIS_PASSWORD }
          : {}),
      },
    }),

    EventEmitterModule.forRoot(),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    ScheduleModule.forRoot(),

    PrismaModule,
    CommonModule,
    FinetakeCloudinaryModule,

    AuthModule,
    UsersModule,
    PostsModule,
    GalleriesModule,
    PaymentsModule,
    StoriesModule,
    NotificationsModule,
    ConversationsModule,
    PhotographerDashboardModule,
    EditorDashboardModule,
    StudioDashboardModule,
    AdminDashboardModule,
    PhotographyServicesModule,
    BookingsModule,
    AvailabilityModule,
  ],
  controllers: [HealthController],
  providers: [
    SuperAdminBootstrap,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
