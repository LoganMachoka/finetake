import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Public } from '../common/decorators';
import { AuthUser } from '../common/types';
import { DiscoverDto, UpdateProfileDto } from './dto/users.dto';
import { UsersService } from './users.service';

@ApiTags('Users & Creators')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Public() @Get()
  @ApiOperation({ summary: 'Discover photographers, editors and studios (search, role filter, ranked by verification + followers)' })
  discover(@Query() q: DiscoverDto, @CurrentUser() me?: AuthUser) { return this.users.discover(q, me?.id); }

  @Patch('me')
  @ApiOperation({ summary: 'Update my profile' })
  updateMe(@CurrentUser() me: AuthUser, @Body() dto: UpdateProfileDto) { return this.users.updateMe(me.id, dto); }

  @Public() @Get(':handle')
  @ApiOperation({ summary: 'Public creator/member profile' })
  profile(@Param('handle') handle: string, @CurrentUser() me?: AuthUser) { return this.users.profile(handle.toLowerCase(), me?.id); }

  @Post(':handle/follow') @HttpCode(200)
  follow(@CurrentUser() me: AuthUser, @Param('handle') handle: string) { return this.users.follow(me.id, handle.toLowerCase()); }

  @Delete(':handle/follow')
  unfollow(@CurrentUser() me: AuthUser, @Param('handle') handle: string) { return this.users.unfollow(me.id, handle.toLowerCase()); }
}
