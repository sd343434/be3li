import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import type { User } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { ApprovedSeller, CurrentUser, Public, Roles } from '../auth/decorators';
import { ChatsService } from './chats.service';
import { DashboardService } from './dashboard.service';
import { ReportsService } from './reports.service';
import { ReviewsService } from './reviews.service';

const trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

class StartChatDto {
  @IsUUID()
  listingId!: string;
}

class SendMessageDto {
  @IsOptional() @IsString() @MaxLength(1000)
  body?: string;

  @IsOptional() @IsUUID()
  imageId?: string;
}

class ReviewDto {
  @IsInt() @Min(1) @Max(5)
  rating!: number;

  @IsOptional() @IsString() @trim() @MaxLength(500)
  comment?: string;
}

class ReportDto {
  @IsIn(['listing', 'user', 'message'])
  targetType!: 'listing' | 'user' | 'message';

  @IsUUID()
  targetId!: string;

  @IsString() @MaxLength(40)
  reason!: string;

  @IsOptional() @IsString() @trim() @MaxLength(1000)
  details?: string;
}

class CloseReportDto {
  @IsIn(['resolved', 'dismissed'])
  status!: 'resolved' | 'dismissed';

  @IsOptional() @IsString() @trim() @MaxLength(500)
  note?: string;
}

@Controller()
export class CommunityController {
  constructor(
    private readonly chats: ChatsService,
    private readonly reviews: ReviewsService,
    private readonly reports: ReportsService,
    private readonly dashboard: DashboardService,
  ) {}

  // ---- chats ----

  @Post('conversations')
  @HttpCode(200)
  startChat(@CurrentUser() user: User, @Body() dto: StartChatDto) {
    return this.chats.start(user, dto.listingId);
  }

  @Get('conversations')
  listChats(@CurrentUser() user: User) {
    return this.chats.list(user);
  }

  @Get('conversations/unread-count')
  async unread(@CurrentUser() user: User) {
    return { count: await this.chats.unreadCount(user) };
  }

  @Get('conversations/:id/messages')
  messages(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.chats.messages(user, id);
  }

  @Post('conversations/:id/messages')
  send(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SendMessageDto) {
    return this.chats.send(user, id, dto);
  }

  @Roles('admin')
  @Get('admin/conversations/:id')
  adminChat(@Param('id', ParseUUIDPipe) id: string) {
    return this.chats.adminRead(id);
  }

  // ---- reviews ----

  @Post('orders/:id/review')
  review(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReviewDto) {
    return this.reviews.create(user, id, dto);
  }

  @Public()
  @Get('sellers/:id/reviews')
  sellerReviews(@Param('id', ParseUUIDPipe) id: string) {
    return this.reviews.ofSeller(id);
  }

  // ---- reports ----

  @Post('reports')
  report(@CurrentUser() user: User, @Body() dto: ReportDto) {
    return this.reports.create(user, dto as never);
  }

  @Roles('admin')
  @Get('admin/reports')
  adminReports(@Query('status') status?: string) {
    return this.reports.adminList(status === 'resolved' || status === 'dismissed' ? status : 'open');
  }

  @Roles('admin')
  @Post('admin/reports/:id/close')
  @HttpCode(200)
  closeReport(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CloseReportDto) {
    return this.reports.close(id, dto.status, dto.note);
  }

  // ---- seller dashboard ----

  @ApprovedSeller()
  @Get('seller/dashboard')
  sellerDashboard(@CurrentUser() user: User) {
    return this.dashboard.forSeller(user);
  }
}
