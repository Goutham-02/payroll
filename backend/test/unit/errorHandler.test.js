import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createApp } from '../../src/app.js';
import { errorHandler } from '../../src/middleware/errorHandler.js';
import { ValidationError } from '../../src/models/errors.js';

function createMockRes() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

describe('Phase 7 Error Handling & API Catch-All', () => {
  it('maps AppError, ZodError, payload limits, Multer limits, and PostgreSQL error codes consistently without leaking internals', () => {
    const res1 = createMockRes();
    errorHandler(new ValidationError('Invalid period'), {}, res1, () => {});
    expect(res1.statusCode).toBe(400);
    expect(res1.body.error.code).toBe('VALIDATION_ERROR');

    const res2 = createMockRes();
    const zodErr = z.object({ month: z.number() }).safeParse({ month: 'abc' }).error;
    errorHandler(zodErr, {}, res2, () => {});
    expect(res2.statusCode).toBe(400);
    expect(res2.body.error.details[0].path).toBe('month');

    const res3 = createMockRes();
    errorHandler({ type: 'entity.too.large' }, {}, res3, () => {});
    expect(res3.statusCode).toBe(413);

    const res4 = createMockRes();
    errorHandler({ code: 'LIMIT_FILE_SIZE' }, {}, res4, () => {});
    expect(res4.statusCode).toBe(400);

    const res5 = createMockRes();
    errorHandler({ code: '23505' }, {}, res5, () => {});
    expect(res5.statusCode).toBe(409);

    const res6 = createMockRes();
    errorHandler({ code: '53000' }, { path: '/test' }, res6, () => {});
    expect(res6.statusCode).toBe(503);

    const res7 = createMockRes();
    errorHandler(new Error('secret db string leaked'), { method: 'GET', path: '/x' }, res7, () => {});
    expect(res7.statusCode).toBe(500);
    expect(res7.body.error.message).toBe('An unexpected error occurred');
  });

  it('returns structured JSON 404 for unknown /api routes', async () => {
    const app = createApp();
    const res = await request(app).get('/api/v1/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      success: false,
      error: {
        code: 'NOT_FOUND',
        message: 'API endpoint not found',
      },
    });
  });
});
