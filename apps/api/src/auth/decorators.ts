import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Role, User } from '@prisma/client';

export const IS_PUBLIC = 'isPublic';
export const ROLES = 'roles';
export const APPROVED_SELLER = 'approvedSeller';
export const LICENSE_FREE = 'licenseFree';

/** Route needs no sign-in. Everything else requires a valid access token. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Route answers even before a sold copy is activated: signing in, and the activation itself. */
export const LicenseFree = () => SetMetadata(LICENSE_FREE, true);

/** Route is limited to these roles. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES, roles);

export const DEMO_LOCKED = 'demoLocked';

/**
 * Locked in the public demo, where the admin account is shared with every
 * visitor. With field names, only requests that try to change those fields
 * are refused; without, the whole route is.
 */
export const DemoLocked = (...fields: string[]) => SetMetadata(DEMO_LOCKED, fields);

/** Route is limited to sellers the admin team approved (publishing listings). */
export const ApprovedSeller = () => SetMetadata(APPROVED_SELLER, true);

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): User => ctx.switchToHttp().getRequest().user,
);
