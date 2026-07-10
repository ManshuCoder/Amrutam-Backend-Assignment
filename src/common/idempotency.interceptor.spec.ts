import { Test, TestingModule } from '@nestjs/testing';
import { IdempotencyInterceptor } from './idempotency.interceptor.js';
import { PrismaService } from './prisma.service.js';
import {
  ExecutionContext,
  CallHandler,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { of } from 'rxjs';

describe('IdempotencyInterceptor', () => {
  let interceptor: IdempotencyInterceptor;
  let prisma: PrismaService;

  const mockPrisma = {
    idempotencyKey: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
  };

  const mockCallHandler: CallHandler = {
    handle: jest.fn(() => of({ result: 'success' })),
  };

  const createMockContext = (
    method: string,
    headers: any,
    user?: any,
  ): ExecutionContext => {
    const req = {
      method,
      headers,
      user,
    };
    const res = {
      status: jest.fn(),
      statusCode: 200,
    };
    return {
      switchToHttp: () => ({
        getRequest: () => req,
        getResponse: () => res,
      }),
      getType: () => 'http',
      getClass: jest.fn(),
      getHandler: jest.fn(),
    } as unknown as ExecutionContext;
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        IdempotencyInterceptor,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    interceptor = module.get<IdempotencyInterceptor>(IdempotencyInterceptor);
    prisma = module.get<PrismaService>(PrismaService);

    jest.clearAllMocks();
  });

  it('should bypass non-mutating methods like GET', async () => {
    const context = createMockContext(
      'GET',
      { 'x-idempotency-key': 'key_123' },
      { id: 'user_1' },
    );
    const resultObservable = await interceptor.intercept(
      context,
      mockCallHandler,
    );

    expect(mockPrisma.idempotencyKey.findUnique).not.toHaveBeenCalled();
    expect(mockCallHandler.handle).toHaveBeenCalled();
  });

  it('should bypass if no user payload is found on protected writes (letting AuthGuard handle security)', async () => {
    const context = createMockContext(
      'POST',
      { 'x-idempotency-key': 'key_123' },
      null,
    );
    await interceptor.intercept(context, mockCallHandler);

    expect(mockPrisma.idempotencyKey.findUnique).not.toHaveBeenCalled();
    expect(mockCallHandler.handle).toHaveBeenCalled();
  });

  it('should bypass if x-idempotency-key header is missing', async () => {
    const context = createMockContext('POST', {}, { id: 'user_1' });
    await interceptor.intercept(context, mockCallHandler);

    expect(mockPrisma.idempotencyKey.findUnique).not.toHaveBeenCalled();
    expect(mockCallHandler.handle).toHaveBeenCalled();
  });

  it('should throw BadRequestException if x-idempotency-key is blank', async () => {
    const context = createMockContext(
      'POST',
      { 'x-idempotency-key': '   ' },
      { id: 'user_1' },
    );
    await expect(
      interceptor.intercept(context, mockCallHandler),
    ).rejects.toThrow(BadRequestException);
  });

  it('should save key as 102, execute handler, and save response if key is new', async () => {
    const context = createMockContext(
      'POST',
      { 'x-idempotency-key': 'new_key' },
      { id: 'user_1' },
    );

    mockPrisma.idempotencyKey.findUnique.mockResolvedValue(null);
    mockPrisma.idempotencyKey.create.mockResolvedValue({});
    mockPrisma.idempotencyKey.update.mockResolvedValue({});

    const obs = await interceptor.intercept(context, mockCallHandler);

    // Subscribe to execute tap operator
    await new Promise((resolve) => obs.subscribe(resolve));

    expect(mockPrisma.idempotencyKey.findUnique).toHaveBeenCalledWith({
      where: { key: 'new_key' },
    });
    expect(mockPrisma.idempotencyKey.create).toHaveBeenCalledWith({
      data: {
        key: 'new_key',
        userId: 'user_1',
        responseStatus: 102,
        responseBody: JSON.stringify({ message: 'Processing request' }),
      },
    });
    expect(mockPrisma.idempotencyKey.update).toHaveBeenCalledWith({
      where: { key: 'new_key' },
      data: {
        responseStatus: 200,
        responseBody: JSON.stringify({ result: 'success' }),
      },
    });
  });

  it('should return cached response if key is already processed', async () => {
    const context = createMockContext(
      'POST',
      { 'x-idempotency-key': 'cached_key' },
      { id: 'user_1' },
    );

    mockPrisma.idempotencyKey.findUnique.mockResolvedValue({
      key: 'cached_key',
      userId: 'user_1',
      responseStatus: 201,
      responseBody: JSON.stringify({ saved: 'data' }),
    });

    const obs = await interceptor.intercept(context, mockCallHandler);
    const responseData = await new Promise((resolve) => obs.subscribe(resolve));

    expect(mockPrisma.idempotencyKey.findUnique).toHaveBeenCalledWith({
      where: { key: 'cached_key' },
    });
    expect(mockCallHandler.handle).not.toHaveBeenCalled();
    expect(responseData).toEqual({ saved: 'data' });
  });

  it('should throw ConflictException if key status is 102 (Processing)', async () => {
    const context = createMockContext(
      'POST',
      { 'x-idempotency-key': 'processing_key' },
      { id: 'user_1' },
    );

    mockPrisma.idempotencyKey.findUnique.mockResolvedValue({
      key: 'processing_key',
      userId: 'user_1',
      responseStatus: 102,
      responseBody: '{}',
    });

    await expect(
      interceptor.intercept(context, mockCallHandler),
    ).rejects.toThrow(ConflictException);
    expect(mockCallHandler.handle).not.toHaveBeenCalled();
  });

  it('should throw ConflictException if key belongs to another user', async () => {
    const context = createMockContext(
      'POST',
      { 'x-idempotency-key': 'stolen_key' },
      { id: 'user_1' },
    );

    mockPrisma.idempotencyKey.findUnique.mockResolvedValue({
      key: 'stolen_key',
      userId: 'user_2', // different user
      responseStatus: 200,
      responseBody: '{}',
    });

    await expect(
      interceptor.intercept(context, mockCallHandler),
    ).rejects.toThrow(ConflictException);
  });
});
