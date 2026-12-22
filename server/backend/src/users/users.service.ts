import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { pageOf } from '../common/dto/pagination.dto';
import { PrismaService } from '../prisma/prisma.service';
import { DiscoverDto, UpdateProfileDto } from './dto/users.dto';

const cardSelect = {
  id: true, handle: true, displayName: true, role: true, verified: true, bio: true, location: true, avatarAssetId: true,
  _count: { select: { followers: true, posts: true } },
} satisfies Prisma.UserSelect;

type Card = Prisma.UserGetPayload<{ select: typeof cardSelect }>;
const toCard = (u: Card, isFollowing?: boolean) => ({
  id: u.id, handle: u.handle, displayName: u.displayName, role: u.role, verified: u.verified, bio: u.bio, location: u.location,
  avatarUrl: u.avatarAssetId ? `/api/v1/media/${u.avatarAssetId}` : null,
  followerCount: u._count.followers, postCount: u._count.posts, ...(isFollowing === undefined ? {} : { isFollowing }),
});

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async profile(handle: string, viewerId?: string) {
    const u = await this.prisma.user.findFirst({ where: { handle, status: 'ACTIVE' }, select: { ...cardSelect, _count: { select: { followers: true, following: true, posts: true } } } });
    if (!u) throw new NotFoundException('User not found');
    const isFollowing = viewerId ? !!(await this.prisma.follow.findUnique({ where: { followerId_followingId: { followerId: viewerId, followingId: u.id } } })) : false;
    return { ...toCard(u as unknown as Card, isFollowing), followingCount: u._count.following };
  }

  async discover(q: DiscoverDto, viewerId?: string) {
    const where: Prisma.UserWhereInput = {
      status: 'ACTIVE',
      role: q.role ?? { in: ['PHOTOGRAPHER', 'EDITOR', 'STUDIO'] },
      ...(q.q ? { OR: [{ handle: { contains: q.q.toLowerCase() } }, { displayName: { contains: q.q, mode: 'insensitive' } }] } : {}),
    };
    const rows = await this.prisma.user.findMany({
      where, select: cardSelect, take: q.limit + 1,
      orderBy: [{ verified: 'desc' }, { followers: { _count: 'desc' } }, { id: 'asc' }],
      ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
    });
    const { items, nextCursor } = pageOf(rows, q.limit);
    const followed = viewerId
      ? new Set((await this.prisma.follow.findMany({ where: { followerId: viewerId, followingId: { in: items.map((i) => i.id) } }, select: { followingId: true } })).map((f) => f.followingId))
      : null;
    return { items: items.map((u) => toCard(u, followed ? followed.has(u.id) : undefined)), nextCursor };
  }

  async updateMe(id: string, dto: UpdateProfileDto) {
    const u = await this.prisma.user.update({ where: { id }, data: dto, select: cardSelect });
    return toCard(u);
  }

  async follow(viewerId: string, handle: string) {
    const target = await this.prisma.user.findFirst({ where: { handle, status: 'ACTIVE' }, select: { id: true } });
    if (!target) throw new NotFoundException('User not found');
    if (target.id === viewerId) throw new BadRequestException('You cannot follow yourself');
    await this.prisma.follow.createMany({ data: [{ followerId: viewerId, followingId: target.id }], skipDuplicates: true });
    return { following: true };
  }

  async unfollow(viewerId: string, handle: string) {
    const target = await this.prisma.user.findUnique({ where: { handle }, select: { id: true } });
    if (target) await this.prisma.follow.deleteMany({ where: { followerId: viewerId, followingId: target.id } });
    return { following: false };
  }
}
