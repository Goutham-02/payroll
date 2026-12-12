process.env.NODE_ENV = 'test';
process.env.PORT = '4001';
process.env.LOG_LEVEL = 'silent';
process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/payroll_test';
process.env.DATABASE_URL_POOLED = 'postgresql://test:test@localhost:5432/payroll_test';
process.env.JWT_SECRET = 'test-jwt-secret-minimum-32-characters-long-key';
process.env.DATA_ENCRYPTION_KEY =
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.DATA_HASH_KEY =
  'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210';
process.env.CORS_ORIGINS = 'http://localhost:5173';
process.env.COOKIE_SECURE = 'false';
