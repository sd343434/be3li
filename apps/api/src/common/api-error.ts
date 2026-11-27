import { HttpException } from '@nestjs/common';
import type { ApiErrorCode } from '@be3li/shared';

/**
 * Every error the API returns carries a stable machine `code`;
 * clients translate it (Arabic/English) instead of showing `message`.
 */
export class ApiError extends HttpException {
  constructor(status: number, code: ApiErrorCode, message: string, extra: Record<string, unknown> = {}) {
    super({ statusCode: status, code, message, ...extra }, status);
  }
}
