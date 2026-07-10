import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { Observable, of } from 'rxjs';
import { tap } from 'rxjs/operators';
import { PrismaService } from './prisma.service.js';

@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(private readonly prisma: PrismaService) {}

  async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<any>> {
    const request = context.switchToHttp().getRequest();
    const response = context.switchToHttp().getResponse();

    // Only apply idempotency to write operations (POST, PUT, PATCH)
    const method = request.method;
    if (!['POST', 'PUT', 'PATCH'].includes(method)) {
      return next.handle();
    }

    const key = request.headers['x-idempotency-key'];
    if (!key) {
      return next.handle(); // Or throw BadRequestException if we want to enforce it for all writes
    }

    // Check if UUID/valid string format for the key (simple sanity check)
    if (typeof key !== 'string' || key.trim() === '') {
      throw new BadRequestException('Invalid x-idempotency-key format');
    }

    // Identify user (default to a system user or throw if unauthenticated for protected routes)
    const userId = request.user?.id;
    if (!userId) {
      // If the route doesn't require authentication, we can bypass idempotency tracking by userId,
      // but booking/payments will always be authenticated.
      return next.handle();
    }

    // Check database for existing key
    const existing = await this.prisma.idempotencyKey.findUnique({
      where: { key },
    });

    if (existing) {
      if (existing.userId !== userId) {
        throw new ConflictException(
          'Idempotency key belongs to a different user',
        );
      }

      // If responseStatus is 102, it means the request is currently being processed
      if (existing.responseStatus === 102) {
        throw new ConflictException(
          'Request with this idempotency key is already in progress',
        );
      }

      // Return the cached response
      response.status(existing.responseStatus);
      return of(JSON.parse(existing.responseBody));
    }

    // Save temporary key state: 102 (Processing) to lock the operation
    await this.prisma.idempotencyKey.create({
      data: {
        key,
        userId,
        responseStatus: 102,
        responseBody: JSON.stringify({ message: 'Processing request' }),
      },
    });

    return next.handle().pipe(
      tap(async (data) => {
        const statusCode = response.statusCode || 200;
        // Save the actual response status and body
        await this.prisma.idempotencyKey.update({
          where: { key },
          data: {
            responseStatus: statusCode,
            responseBody: JSON.stringify(data || {}),
          },
        });
      }),
    );
  }
}
