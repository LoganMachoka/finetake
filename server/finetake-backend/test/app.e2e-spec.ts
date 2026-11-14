
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { randomUUID } from 'node:crypto';

import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { SuperAdminBootstrap } from '../src/bootstrap/super-admin.service';

describe('Finetake API - End-to-End', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const api = '/api/v1';
  const suffix = randomUUID().replace(/-/g, '').slice(0, 12);

  const accounts = {
    customer: {
      email: `customer_${suffix}@finetake.test`,
      password: 'CustomerPass123',
      handle: `customer_${suffix}`,
      displayName: 'E2E Customer',
      role: 'CUSTOMER',
    },
    photographer: {
      email: `photographer_${suffix}@finetake.test`,
      password: 'PhotographerPass123',
      handle: `photo_${suffix}`,
      displayName: 'E2E Photographer',
      role: 'PHOTOGRAPHER',
    },
    editor: {
      email: `editor_${suffix}@finetake.test`,
      password: 'EditorPass123',
      handle: `editor_${suffix}`,
      displayName: 'E2E Editor',
      role: 'EDITOR',
    },
    studio: {
      email: `studio_${suffix}@finetake.test`,
      password: 'StudioPass123',
      handle: `studio_${suffix}`,
      displayName: 'E2E Studio',
      role: 'STUDIO',
    },
  };

  const tokens: Record<string, string> = {};
  const cookies: Record<string, string> = {};

  let customerId = '';
  let photographerId = '';
  let studioId = '';

  let galleryId = '';
  let postId = '';

  const auth = (role: keyof typeof accounts) => ({
    Authorization: `Bearer ${tokens[role]}`,
  });

  beforeAll(async () => {
    if (process.env.NODE_ENV !== 'test') {
      throw new Error('Set NODE_ENV=test before running E2E tests.');
    }

    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) throw new Error('DATABASE_URL is required.');

    const databaseName = new URL(databaseUrl).pathname
      .replace('/', '')
      .toLowerCase();

    if (
      !databaseName.includes('test') &&
      !databaseName.includes('_e2e')
    ) {
      throw new Error(
        `Refusing to run against database "${databaseName}". Use a dedicated test database.`,
      );
    }

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(SuperAdminBootstrap)
      .useValue({})
      .compile();

    app = moduleRef.createNestApplication();

    app.setGlobalPrefix('api/v1');
    app.use(helmet());
    app.use(cookieParser());

    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: false },
      }),
    );

    await app.init();

    prisma = app.get(PrismaService);
  }, 60000);

  afterAll(async () => {
    if (prisma) {
      // Delete only records created by this test run.
      const userIds = [customerId, photographerId, studioId].filter(Boolean);

      if (galleryId) {
        await prisma.galleryAccess.deleteMany({
          where: { galleryId },
        }).catch(() => undefined);

        await prisma.photo.deleteMany({
          where: { galleryId },
        }).catch(() => undefined);

        await prisma.gallery.deleteMany({
          where: { id: galleryId },
        }).catch(() => undefined);
      }

      if (postId) {
        await prisma.post.deleteMany({
          where: { id: postId },
        }).catch(() => undefined);
      }

      if (userIds.length) {
        await prisma.refreshToken.deleteMany({
          where: { userId: { in: userIds } },
        }).catch(() => undefined);

        await prisma.user.deleteMany({
          where: { id: { in: userIds } },
        }).catch(() => undefined);
      }
    }

    await app?.close();
  }, 30000);

  // -------------------------------------------------------
  // HEALTH
  // -------------------------------------------------------

  describe('Health', () => {
    it('GET /health should report API health', async () => {
      const response = await request(app.getHttpServer())
        .get(`${api}/health`)
        .expect(200);

      expect(response.body.status).toBe('ok');
    });
  });

  // -------------------------------------------------------
  // AUTHENTICATION AND ACCOUNT CREATION
  // -------------------------------------------------------

  describe('Authentication', () => {
    it('should register customer, photographer, editor and studio accounts', async () => {
      for (const [role, account] of Object.entries(accounts)) {
        const response = await request(app.getHttpServer())
          .post(`${api}/auth/register`)
          .send(account)
          .expect(201);

        expect(response.body.accessToken).toBeTruthy();
        expect(response.body.user.email).toBe(account.email);
        expect(response.body.user.role).toBe(account.role);

        tokens[role] = response.body.accessToken;

        const setCookie = response.headers['set-cookie'] as unknown as string[];
        cookies[role] =
          setCookie?.find((value) => value.startsWith('ft_rt='))?.split(';')[0] ?? '';

        expect(cookies[role]).toContain('ft_rt=');

        if (role === 'customer') customerId = response.body.user.id;
        if (role === 'photographer') photographerId = response.body.user.id;
        if (role === 'studio') studioId = response.body.user.id;
      }
    });

    it('should reject invalid credentials', async () => {
      await request(app.getHttpServer())
        .post(`${api}/auth/login`)
        .send({
          email: accounts.customer.email,
          password: 'WrongPassword123',
        })
        .expect(401);
    });

    it('should reject self-registration as SUPER_ADMIN', async () => {
      await request(app.getHttpServer())
        .post(`${api}/auth/register`)
        .send({
          email: `fakeadmin_${suffix}@finetake.test`,
          password: 'FakeAdminPass123',
          handle: `fakeadmin_${suffix}`,
          displayName: 'Fake Admin',
          role: 'SUPER_ADMIN',
        })
        .expect(400);
    });

    it('should reject protected requests without a token', async () => {
      await request(app.getHttpServer())
        .get(`${api}/auth/me`)
        .expect(401);
    });

    it('should return the authenticated user', async () => {
      const response = await request(app.getHttpServer())
        .get(`${api}/auth/me`)
        .set(auth('customer'))
        .expect(200);

      expect(response.body.email).toBe(accounts.customer.email);
    });

    it('should rotate refresh tokens', async () => {
      const response = await request(app.getHttpServer())
        .post(`${api}/auth/refresh`)
        .set('Cookie', cookies.customer)
        .expect(200);

      expect(response.body.accessToken).toBeTruthy();

      const setCookie = response.headers['set-cookie'] as unknown as string[];
      const rotated = setCookie
        ?.find((value) => value.startsWith('ft_rt='))
        ?.split(';')[0];

      expect(rotated).toBeTruthy();
      expect(rotated).not.toBe(cookies.customer);

      cookies.customer = rotated!;
      tokens.customer = response.body.accessToken;
    });

    it('should reject refresh without a cookie', async () => {
      await request(app.getHttpServer())
        .post(`${api}/auth/refresh`)
        .expect(401);
    });
  });

  // -------------------------------------------------------
  // USERS AND CREATOR PROFILES
  // -------------------------------------------------------

  describe('Users and profiles', () => {
    it('should discover creators publicly', async () => {
      const response = await request(app.getHttpServer())
        .get(`${api}/users`)
        .expect(200);

      expect(response.body).toHaveProperty('items');
    });

    it('should retrieve a public photographer profile', async () => {
      const response = await request(app.getHttpServer())
        .get(`${api}/users/${accounts.photographer.handle}`)
        .expect(200);

      expect(response.body.handle).toBe(accounts.photographer.handle);
    });

    it('should update the authenticated customer profile', async () => {
      await request(app.getHttpServer())
        .patch(`${api}/users/me`)
        .set(auth('customer'))
        .send({ bio: 'Finetake E2E test account' })
        .expect(200);
    });

    it('should reject profile updates without authentication', async () => {
      await request(app.getHttpServer())
        .patch(`${api}/users/me`)
        .send({ bio: 'Unauthorized update' })
        .expect(401);
    });

    it('should allow a customer to follow a photographer', async () => {
      await request(app.getHttpServer())
        .post(`${api}/users/${accounts.photographer.handle}/follow`)
        .set(auth('customer'))
        .expect(200);
    });

    it('should allow a customer to unfollow a photographer', async () => {
      await request(app.getHttpServer())
        .delete(`${api}/users/${accounts.photographer.handle}/follow`)
        .set(auth('customer'))
        .expect(200);
    });
  });

  // -------------------------------------------------------
  // POSTS AND SOCIAL INTERACTIONS
  // -------------------------------------------------------

  describe('Posts and social interactions', () => {
    it('should retrieve the public feed', async () => {
      const response = await request(app.getHttpServer())
        .get(`${api}/posts`)
        .expect(200);

      expect(response.body).toHaveProperty('items');
    });

    it('should reject post creation without authentication', async () => {
      await request(app.getHttpServer())
        .post(`${api}/posts`)
        .field('caption', 'Unauthorized post')
        .expect(401);
    });

    it('should retrieve saved posts for the authenticated user', async () => {
      const response = await request(app.getHttpServer())
        .get(`${api}/me/saved`)
        .set(auth('customer'))
        .expect(200);

      expect(response.body).toHaveProperty('items');
    });
  });

  // -------------------------------------------------------
  // GALLERIES AND PRIVATE ACCESS
  // -------------------------------------------------------

  describe('Galleries and access control', () => {
    it('should retrieve photographer galleries publicly', async () => {
      const response = await request(app.getHttpServer())
        .get(`${api}/users/${accounts.photographer.handle}/galleries`)
        .expect(200);

      expect(response.body).toHaveProperty('items');
    });

    it('should reject gallery creation by a customer', async () => {
      await request(app.getHttpServer())
        .post(`${api}/galleries`)
        .set(auth('customer'))
        .send({ title: 'Customer gallery', priceKes: 150 })
        .expect(403);
    });

    it('should list the photographer galleries', async () => {
      const response = await request(app.getHttpServer())
        .get(`${api}/me/galleries`)
        .set(auth('photographer'))
        .expect(200);

      expect(response.body).toHaveProperty('items');
    });

    it('should list the studio galleries', async () => {
      const response = await request(app.getHttpServer())
        .get(`${api}/me/galleries`)
        .set(auth('studio'))
        .expect(200);

      expect(response.body).toHaveProperty('items');
    });

    it('should reject gallery listing without authentication', async () => {
      await request(app.getHttpServer())
        .get(`${api}/me/galleries`)
        .expect(401);
    });

    it('should reject invalid gallery identifiers', async () => {
      await request(app.getHttpServer())
        .get(`${api}/galleries/not-a-uuid`)
        .expect(400);
    });

    it('should reject photo uploads by a customer', async () => {
      await request(app.getHttpServer())
        .post(`${api}/galleries/00000000-0000-4000-8000-000000000000/photos`)
        .set(auth('customer'))
        .expect(403);
    });
  });

  // -------------------------------------------------------
  // CUSTOMER PHOTOS
  // -------------------------------------------------------

  describe('Photo access', () => {
    it('should list purchased photos for the customer', async () => {
      const response = await request(app.getHttpServer())
        .get(`${api}/me/photos`)
        .set(auth('customer'))
        .expect(200);

      expect(response.body).toHaveProperty('items');
    });

    it('should reject purchased photo listing without authentication', async () => {
      await request(app.getHttpServer())
        .get(`${api}/me/photos`)
        .expect(401);
    });

    it('should reject download requests with invalid photo IDs', async () => {
      await request(app.getHttpServer())
        .get(`${api}/photos/not-a-uuid/download`)
        .set(auth('customer'))
        .expect(400);
    });
  });

  // -------------------------------------------------------
  // PAYMENTS
  // -------------------------------------------------------

  describe('Payments', () => {
    it('should reject photo payment without authentication', async () => {
      await request(app.getHttpServer())
        .post(`${api}/payments/photo`)
        .send({
          photoId: randomUUID(),
          phone: '0712345678',
          idempotencyKey: randomUUID(),
        })
        .expect(401);
    });

    it('should reject invalid payment payloads', async () => {
      await request(app.getHttpServer())
        .post(`${api}/payments/photo`)
        .set(auth('customer'))
        .send({
          photoId: 'invalid',
          phone: 'abc',
          idempotencyKey: '',
        })
        .expect(400);
    });
  });

  // -------------------------------------------------------
  // NOTIFICATIONS
  // -------------------------------------------------------

  describe('Notifications', () => {
    it('should return customer notifications', async () => {
      const response = await request(app.getHttpServer())
        .get(`${api}/notifications`)
        .set(auth('customer'))
        .expect(200);

        expect(response.body).toHaveProperty('notifications');
        expect(response.body).toHaveProperty('unreadCount');
        expect(Array.isArray(response.body.notifications)).toBe(true);
        expect(typeof response.body.unreadCount).toBe('number');
    });

    it('should return unread notification count', async () => {
      const response = await request(app.getHttpServer())
        .get(`${api}/notifications/unread-count`)
        .set(auth('customer'))
        .expect(200);

      expect(response.body).toBeDefined();
    });

    it('should reject notification access without authentication', async () => {
      await request(app.getHttpServer())
        .get(`${api}/notifications`)
        .expect(401);
    });
  });

  // -------------------------------------------------------
  // CONVERSATIONS AND MESSAGING
  // -------------------------------------------------------

  describe('Conversations and messaging', () => {
    it('should retrieve customer conversations', async () => {
      const response = await request(app.getHttpServer())
        .get(`${api}/conversations`)
        .set(auth('customer'))
        .expect(200);

      expect(response.body).toBeDefined();
    });

    it('should reject conversation access without authentication', async () => {
      await request(app.getHttpServer())
        .get(`${api}/conversations`)
        .expect(401);
    });
  });

  // -------------------------------------------------------
  // STORIES
  // -------------------------------------------------------

  describe('Stories', () => {
    it('should retrieve the stories feed', async () => {
      await request(app.getHttpServer())
        .get(`${api}/stories/feed`)
        .set(auth('customer'))
        .expect(200);
    });

    it('should reject story creation without authentication', async () => {
      await request(app.getHttpServer())
        .post(`${api}/stories`)
        .expect(401);
    });
  });

  // -------------------------------------------------------
  // LOGOUT
  // -------------------------------------------------------

  describe('Logout', () => {
    it('should revoke the customer refresh session', async () => {
      await request(app.getHttpServer())
        .post(`${api}/auth/logout`)
        .set('Cookie', cookies.customer)
        .expect(204);

      await request(app.getHttpServer())
        .post(`${api}/auth/refresh`)
        .set('Cookie', cookies.customer)
        .expect(401);
    });
  });
});
