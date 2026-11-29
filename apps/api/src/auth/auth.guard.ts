import { CanActivate, ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Role, User } from '@prisma/client';
import { ApiError } from '../common/api-error';
import { AuthService } from './auth.service';
import { ENV, type Env } from '../config/env';
import { APPROVED_SELLER, DEMO_LOCKED, IS_PUBLIC, ROLES } from './decorators';

/** Pure permission check, kept separate so the rules are easy to test. */
export function assertAllowed(
  user: Pick<User, 'role' | 'sellerStatus'>,
  rules: { roles?: Role[]; approvedSeller?: boolean },
): void {
  if (rules.roles?.length && !rules.roles.includes(user.role)) {
    throw new ApiError(403, 'forbidden', 'Insufficient permissions');
  }
  if (rules.approvedSeller && !(user.role === 'seller' && user.sellerStatus === 'approved')) {
    throw new ApiError(403, 'seller_not_approved', 'Only approved sellers can do this');
  }
}

export const demoLocked = () => new ApiError(403, 'demo_restricted', 'This is locked in the demo');

/**
 * Global guard: authenticates every request unless the route is @Public(),
 * then applies @Roles() and @ApprovedSeller().
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const request = context.switchToHttp().getRequest();
    this.demoLock(request, this.reflector.getAllAndOverride<string[] | undefined>(DEMO_LOCKED, targets));
    const header: string | undefined = request.headers.authorization;
    const [scheme, token] = header?.split(' ') ?? [];
    if (scheme !== 'Bearer' || !token) throw new ApiError(401, 'unauthorized', 'Sign in required');

    const user = await this.auth.authenticate(token);
    request.user = user;

    assertAllowed(user, {
      roles: this.reflector.getAllAndOverride<Role[]>(ROLES, targets),
      approvedSeller: this.reflector.getAllAndOverride<boolean>(APPROVED_SELLER, targets),
    });
    return true;
  }

  /** In the demo, locked routes answer only the seeding job (which proves itself with its key). */
  private demoLock(request: { headers: Record<string, string | undefined>; body?: unknown }, fields: string[] | undefined): void {
    if (!this.env.demo || !fields) return;
    if (request.headers['x-demo-seed'] === this.env.demo.seedKey) return;
    const body = request.body && typeof request.body === 'object' ? (request.body as Record<string, unknown>) : {};
    if (fields.length === 0 || fields.some((f) => body[f] !== undefined)) throw demoLocked();
  }
}
