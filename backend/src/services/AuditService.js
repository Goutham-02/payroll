import { AuditRepository } from '../repositories/AuditRepository.js';

const REDACTED_KEYS = new Set([
  'password',
  'passwordHash',
  'uan',
  'uanEncrypted',
  'bankAccountNumber',
  'bankAccountEncrypted',
  'aadhaar',
  'aadhaarEncrypted',
  'pan',
  'panEncrypted',
  'accessToken',
  'refreshToken',
]);

export function redactForAudit(obj) {
  if (!obj) {
    return null;
  }
  const result = {};
  for (const [key, value] of Object.entries(obj)) {
    if (REDACTED_KEYS.has(key)) {
      result[key] = '[REDACTED]';
    } else if (value && typeof value === 'object' && !Array.isArray(value)) {
      result[key] = redactForAudit(value);
    } else {
      result[key] = value;
    }
  }
  return result;
}

export class AuditService {
  constructor(auditRepo = new AuditRepository()) {
    this.auditRepo = auditRepo;
  }

  async record(params) {
    await this.auditRepo.append({
      companyId: params.companyId,
      userId: params.userId ?? params.auth?.userId ?? null,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      oldValue: redactForAudit(params.oldValue),
      newValue: redactForAudit(params.newValue),
      reason: params.reason ?? null,
      ipAddress: params.ipAddress ?? params.auth?.ipAddress ?? null,
      userAgent: params.userAgent ?? params.auth?.userAgent ?? null,
    });
  }
}
