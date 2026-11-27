import { Body, Controller, Get, Patch } from '@nestjs/common';
import { IsString, Length, ValidateIf } from 'class-validator';
import { Public, Roles } from '../auth/decorators';
import { SettingsService } from './settings.service';

class UpdateSettingsDto {
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @Length(3, 3)
  currency!: string | null;
}

@Controller()
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Public()
  @Get('settings')
  get() {
    return this.settings.publicSettings();
  }

  @Roles('admin')
  @Patch('admin/settings')
  update(@Body() dto: UpdateSettingsDto) {
    return this.settings.setCurrency(dto.currency);
  }
}
