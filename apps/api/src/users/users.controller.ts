import { Body, Controller, Get, Patch } from '@nestjs/common';
import type { User } from '@prisma/client';
import { IsIn, IsOptional, IsString, Length } from 'class-validator';
import { Transform } from 'class-transformer';
import { CurrentUser, LicenseFree } from '../auth/decorators';
import { PrismaService } from '../prisma/prisma.service';
import { toUserDto } from './user.dto';

class UpdateMeDto {
  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @Length(2, 60)
  name?: string;

  @IsOptional()
  @IsIn(['ar', 'en'])
  locale?: 'ar' | 'en';
}

@Controller('me')
export class UsersController {
  constructor(private readonly prisma: PrismaService) {}

  // The panel loads the signed-in admin before it can show the activation screen.
  @LicenseFree()
  @Get()
  me(@CurrentUser() user: User) {
    return toUserDto(user);
  }

  @Patch()
  async update(@CurrentUser() user: User, @Body() dto: UpdateMeDto) {
    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: { name: dto.name, locale: dto.locale },
    });
    return toUserDto(updated);
  }
}
