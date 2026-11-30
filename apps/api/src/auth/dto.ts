import { IsIn, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';
import type { ClientApp, Locale } from '@be3li/shared';

export class RequestOtpDto {
  @IsString()
  @MaxLength(32)
  phone!: string;
}

export class VerifyOtpDto {
  @IsString()
  @MaxLength(32)
  phone!: string;

  @IsString()
  @Matches(/^[0-9٠-٩۰-۹]{6}$/)
  code!: string;

  @IsIn(['mobile', 'web', 'admin', 'courier'])
  app!: ClientApp;

  @IsOptional()
  @IsIn(['ar', 'en'])
  locale?: Locale;
}

export class DemoAccessDto {
  @IsIn(['mobile', 'web', 'admin', 'courier'])
  app!: ClientApp;
}

export class RefreshDto {
  @IsString()
  @Length(20, 200)
  refreshToken!: string;
}
