import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsArray, IsBoolean, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, Min, ValidateIf } from 'class-validator';
import type { AttributeField } from '@be3li/shared';
import { Public, Roles } from '../auth/decorators';
import { CategoriesService } from './categories.service';

const trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Fields that are optional both when creating and when editing. */
class CategoryOptionsDto {
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsUUID()
  parentId?: string | null;

  @IsOptional() @IsString() @Matches(/^[a-z0-9-]{1,30}$/)
  icon?: string;

  @IsOptional() @IsBoolean()
  isRealEstate?: boolean;

  // Checked field by field in categories/attributes.ts.
  @IsOptional() @IsArray()
  attributesSchema?: AttributeField[];

  @IsOptional() @IsInt() @Min(0) @Max(10000)
  sortOrder?: number;

  @IsOptional() @IsBoolean()
  isActive?: boolean;
}

class CategoryDto extends CategoryOptionsDto {
  @IsString() @Matches(SLUG) @Length(2, 60)
  slug!: string;

  @IsString() @trim() @Length(2, 60)
  nameAr!: string;

  @IsString() @trim() @Length(2, 60)
  nameEn!: string;
}

class UpdateCategoryDto extends CategoryOptionsDto {
  @IsOptional() @IsString() @Matches(SLUG) @Length(2, 60)
  slug?: string;

  @IsOptional() @IsString() @trim() @Length(2, 60)
  nameAr?: string;

  @IsOptional() @IsString() @trim() @Length(2, 60)
  nameEn?: string;
}

@Controller('categories')
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  /** The apps read the tree from here, so new categories need no app update. */
  @Public()
  @Get()
  tree() {
    return this.categories.tree(false);
  }
}

@Roles('admin')
@Controller('admin/categories')
export class AdminCategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Get()
  tree() {
    return this.categories.tree(true);
  }

  @Post()
  create(@Body() dto: CategoryDto) {
    return this.categories.create(dto);
  }

  @Patch(':id')
  update(@Param('id', new ParseUUIDPipe()) id: string, @Body() dto: UpdateCategoryDto) {
    return this.categories.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id', new ParseUUIDPipe()) id: string) {
    await this.categories.remove(id);
  }
}
