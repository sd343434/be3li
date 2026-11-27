import { Injectable } from '@nestjs/common';
import { Prisma, type Category as DbCategory } from '@prisma/client';
import type { AttributeField, Category, CategoryInput, CategoryNode } from '@be3li/shared';
import { ApiError } from '../common/api-error';
import { PrismaService } from '../prisma/prisma.service';
import { parseAttributesSchema } from './attributes';

const toDto = (c: DbCategory): Category => ({
  id: c.id,
  parentId: c.parentId,
  slug: c.slug,
  nameAr: c.nameAr,
  nameEn: c.nameEn,
  icon: c.icon,
  isRealEstate: c.isRealEstate,
  attributesSchema: c.attributesSchema as unknown as AttributeField[],
  sortOrder: c.sortOrder,
  isActive: c.isActive,
});

const invalid = (message: string) => new ApiError(400, 'category_invalid', message);

@Injectable()
export class CategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Two-level tree. The public tree hides inactive categories and their children. */
  async tree(includeInactive: boolean): Promise<CategoryNode[]> {
    const rows = await this.prisma.category.findMany({
      where: includeInactive ? {} : { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { nameAr: 'asc' }],
    });
    return rows
      .filter((c) => c.parentId === null)
      .map((parent) => ({
        ...toDto(parent),
        children: rows.filter((c) => c.parentId === parent.id).map(toDto),
      }));
  }

  private attributes(input: unknown): Prisma.InputJsonValue {
    const parsed = parseAttributesSchema(input);
    if (!parsed.ok) throw invalid(parsed.error);
    return parsed.value as unknown as Prisma.InputJsonValue;
  }

  /** Real-estate behaviour follows the main category, so a sub-category inherits it. */
  private async resolveParent(parentId: string | null | undefined, selfId?: string) {
    if (!parentId) return null;
    if (parentId === selfId) throw invalid('A category cannot be its own parent');
    const parent = await this.prisma.category.findUnique({ where: { id: parentId } });
    if (!parent) throw invalid('Parent category not found');
    if (parent.parentId) throw invalid('Categories go two levels deep only');
    return parent;
  }

  async create(input: CategoryInput): Promise<Category> {
    const parent = await this.resolveParent(input.parentId);
    try {
      return toDto(
        await this.prisma.category.create({
          data: {
            parentId: parent?.id ?? null,
            slug: input.slug,
            nameAr: input.nameAr,
            nameEn: input.nameEn,
            icon: input.icon ?? 'box',
            isRealEstate: parent ? parent.isRealEstate : (input.isRealEstate ?? false),
            attributesSchema: this.attributes(input.attributesSchema ?? []),
            sortOrder: input.sortOrder ?? 0,
            isActive: input.isActive ?? true,
          },
        }),
      );
    } catch (e) {
      throw this.mapError(e);
    }
  }

  async update(id: string, input: Partial<CategoryInput>): Promise<Category> {
    const current = await this.prisma.category.findUnique({ where: { id }, include: { children: true } });
    if (!current) throw new ApiError(404, 'not_found', 'Category not found');

    let parent = current.parentId ? await this.resolveParent(current.parentId) : null;
    if (input.parentId !== undefined && input.parentId !== current.parentId) {
      if (input.parentId && current.children.length > 0) {
        throw invalid('A category that has sub-categories cannot become a sub-category');
      }
      parent = await this.resolveParent(input.parentId, id);
    }
    const isRealEstate = parent ? parent.isRealEstate : (input.isRealEstate ?? current.isRealEstate);

    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        const row = await tx.category.update({
          where: { id },
          data: {
            parentId: input.parentId === undefined ? undefined : (parent?.id ?? null),
            slug: input.slug,
            nameAr: input.nameAr,
            nameEn: input.nameEn,
            icon: input.icon,
            isRealEstate,
            attributesSchema:
              input.attributesSchema === undefined ? undefined : this.attributes(input.attributesSchema),
            sortOrder: input.sortOrder,
            isActive: input.isActive,
          },
        });
        // Sub-categories always share their parent's real-estate flag.
        await tx.category.updateMany({ where: { parentId: id }, data: { isRealEstate } });
        return row;
      });
      return toDto(updated);
    } catch (e) {
      throw this.mapError(e);
    }
  }

  /** Only an empty category can be deleted; otherwise deactivate it instead. */
  async remove(id: string): Promise<void> {
    const current = await this.prisma.category.findUnique({ where: { id }, include: { children: true } });
    if (!current) throw new ApiError(404, 'not_found', 'Category not found');
    if (current.children.length > 0) {
      throw new ApiError(409, 'category_has_children', 'Delete or move its sub-categories first');
    }
    await this.prisma.category.delete({ where: { id } });
  }

  private mapError(e: unknown): unknown {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      return invalid('Another category already uses this slug');
    }
    return e;
  }
}
