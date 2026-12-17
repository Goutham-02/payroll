import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { getEnv } from '../config/env.js';
import { UnauthorizedError } from '../models/errors.js';
import { UserRepository } from '../repositories/UserRepository.js';
import { AuditService } from './AuditService.js';

const ACCESS_TOKEN_TTL = '15m';
const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function hashToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export class AuthService {
  constructor(
    userRepo = new UserRepository(),
    auditService = new AuditService(),
    options = { singleAdminOnly: true },
  ) {
    this.userRepo = userRepo;
    this.auditService = auditService;
    this.singleAdminOnly = options.singleAdminOnly ?? true;
  }

  signAccessToken(user) {
    const env = getEnv();
    return jwt.sign(
      {
        sub: user.id,
        email: user.email,
        role: user.role,
      },
      env.JWT_SECRET,
      { expiresIn: ACCESS_TOKEN_TTL },
    );
  }

  async issueRefreshToken(userId, familyId) {
    const raw = crypto.randomBytes(48).toString('hex');
    const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS);
    await this.userRepo.createRefreshToken({
      userId,
      tokenHash: hashToken(raw),
      familyId,
      expiresAt,
    });
    return raw;
  }

  async login(input, meta) {
    const identifier = (input.username ?? input.email ?? '').trim();
    const user = await this.userRepo.findByEmail(identifier);
    if (!user || !user.isActive || (this.singleAdminOnly && user.roleName !== 'ADMIN')) {
      await this.auditService.record({
        companyId: null,
        userId: user?.id ?? null,
        action: 'AUTH_LOGIN_FAILED',
        entityType: 'user',
        entityId: user?.id ?? identifier,
        newValue: { username: identifier },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
      throw new UnauthorizedError('Invalid username or password');
    }

    const valid = await bcrypt.compare(input.password, user.passwordHash);
    if (!valid) {
      await this.auditService.record({
        companyId: null,
        userId: user.id,
        action: 'AUTH_LOGIN_FAILED',
        entityType: 'user',
        entityId: user.id,
        newValue: { email: user.email },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
      throw new UnauthorizedError('Invalid email or password');
    }

    const familyId = crypto.randomUUID();
    const [, allowedCompanyIds, refreshToken] = await Promise.all([
      this.userRepo.recordLastLogin(user.id),
      this.userRepo.getAllowedCompanyIds(user.id, user.roleName),
      this.issueRefreshToken(user.id, familyId),
    ]);
    const dto = {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.roleName,
      allowedCompanyIds,
    };

    const accessToken = this.signAccessToken(dto);

    await this.auditService.record({
      companyId: null,
      userId: user.id,
      action: 'AUTH_LOGIN',
      entityType: 'user',
      entityId: user.id,
      newValue: { email: user.email, role: user.roleName },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return { accessToken, refreshToken, user: dto };
  }

  async rotateRefreshToken(rawRefreshToken, meta) {
    const tokenHash = hashToken(rawRefreshToken);
    const existing = await this.userRepo.findRefreshTokenByHash(tokenHash);
    if (!existing) {
      throw new UnauthorizedError('Invalid refresh token');
    }

    if (existing.revokedAt !== null) {
      await this.userRepo.revokeRefreshTokenFamily(existing.familyId);
      await this.auditService.record({
        companyId: null,
        userId: existing.userId,
        action: 'AUTH_REFRESH_REUSE_DETECTED',
        entityType: 'refresh_token',
        entityId: existing.familyId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
      throw new UnauthorizedError('Refresh token reuse detected; session revoked');
    }

    if (existing.expiresAt.getTime() < Date.now()) {
      await this.userRepo.revokeRefreshTokenById(existing.id);
      throw new UnauthorizedError('Refresh token expired');
    }

    const user = await this.userRepo.findById(existing.userId);
    if (!user || !user.isActive) {
      await this.userRepo.revokeRefreshTokenFamily(existing.familyId);
      throw new UnauthorizedError('Account is inactive');
    }

    await this.userRepo.revokeRefreshTokenById(existing.id);

    const allowedCompanyIds = await this.userRepo.getAllowedCompanyIds(user.id, user.roleName);
    const dto = {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.roleName,
      allowedCompanyIds,
    };

    const accessToken = this.signAccessToken(dto);
    const refreshToken = await this.issueRefreshToken(user.id, existing.familyId);

    return { accessToken, refreshToken, user: dto };
  }

  async logout(rawRefreshToken, auth) {
    if (rawRefreshToken) {
      const existing = await this.userRepo.findRefreshTokenByHash(hashToken(rawRefreshToken));
      if (existing) {
        await this.userRepo.revokeRefreshTokenFamily(existing.familyId);
      }
    }
    if (auth) {
      await this.auditService.record({
        auth,
        companyId: null,
        action: 'AUTH_LOGOUT',
        entityType: 'user',
        entityId: auth.userId,
      });
    }
  }
}
