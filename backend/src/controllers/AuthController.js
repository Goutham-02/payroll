import { getEnv } from '../config/env.js';
import { ACCESS_COOKIE_NAME, REFRESH_COOKIE_NAME } from '../middleware/auth.js';
import { UnauthorizedError } from '../models/errors.js';
import { AuthService } from '../services/AuthService.js';

function getCookieBaseOptions() {
  const env = getEnv();
  return {
    httpOnly: true,
    secure: env.COOKIE_SECURE || env.NODE_ENV === 'production',
    sameSite: env.COOKIE_SAME_SITE,
    path: '/',
  };
}

function setAuthCookies(res, accessToken, refreshToken) {
  const baseOptions = getCookieBaseOptions();

  res.cookie(ACCESS_COOKIE_NAME, accessToken, {
    ...baseOptions,
    maxAge: 15 * 60 * 1000,
  });

  res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
    ...baseOptions,
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

function clearAuthCookies(res) {
  const baseOptions = getCookieBaseOptions();
  res.clearCookie(ACCESS_COOKIE_NAME, baseOptions);
  res.clearCookie(REFRESH_COOKIE_NAME, baseOptions);
}

export class AuthController {
  constructor(authService = new AuthService()) {
    this.authService = authService;
  }

  login = async (req, res, next) => {
    try {
      const result = await this.authService.login(req.body, {
        ipAddress: req.ip ?? null,
        userAgent: req.get('user-agent') ?? null,
      });
      setAuthCookies(res, result.accessToken, result.refreshToken);
      res.status(200).json({ success: true, data: { user: result.user } });
    } catch (err) {
      next(err);
    }
  };

  refresh = async (req, res, next) => {
    try {
      const rawRefresh = req.cookies?.[REFRESH_COOKIE_NAME];
      if (!rawRefresh) {
        throw new UnauthorizedError('Missing refresh token');
      }
      const result = await this.authService.rotateRefreshToken(rawRefresh, {
        ipAddress: req.ip ?? null,
        userAgent: req.get('user-agent') ?? null,
      });
      setAuthCookies(res, result.accessToken, result.refreshToken);
      res.status(200).json({ success: true, data: { user: result.user } });
    } catch (err) {
      clearAuthCookies(res);
      next(err);
    }
  };

  logout = async (req, res, next) => {
    try {
      const rawRefresh = req.cookies?.[REFRESH_COOKIE_NAME];
      await this.authService.logout(rawRefresh, req.auth);
      clearAuthCookies(res);
      res.status(200).json({ success: true, data: { loggedOut: true } });
    } catch (err) {
      next(err);
    }
  };

  me = async (req, res) => {
    res.status(200).json({
      success: true,
      data: {
        user: {
          id: req.auth.userId,
          email: req.auth.email,
          fullName: req.auth.fullName,
          role: req.auth.role,
          allowedCompanyIds: req.auth.allowedCompanyIds,
        },
      },
    });
  };
}
