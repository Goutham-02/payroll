import { describe, expect, it } from 'vitest';
import {
  decryptSensitive,
  encryptSensitive,
  extractLast4,
  hashForLookup,
  maskWithLast4,
} from '../../src/config/crypto.js';
import { redactForAudit } from '../../src/services/AuditService.js';

describe('AES-256-GCM encryption and audit redaction', () => {
  it('encrypts and decrypts UAN and bank account numbers accurately', () => {
    const uan = '100900100042';
    const c1 = encryptSensitive(uan);
    const c2 = encryptSensitive(uan);

    expect(c1).toBeTruthy();
    expect(c2).toBeTruthy();
    expect(c1).not.toBe(uan);
    expect(c1).not.toBe(c2);
    expect(decryptSensitive(c1)).toBe(uan);
    expect(decryptSensitive(c2)).toBe(uan);
  });

  it('rejects tampered ciphertext', () => {
    const encrypted = encryptSensitive('910000001234');
    const parts = encrypted.split(':');
    const tampered = `${parts[0]}:${parts[1]}:${parts[2].slice(0, -2)}AA`;
    expect(() => decryptSensitive(tampered)).toThrow();
  });

  it('computes deterministic blind-index hashes and masked display strings', () => {
    expect(hashForLookup(' 100900100042 ')).toBe(hashForLookup('100900100042'));
    expect(hashForLookup('abcde1234f')).toBe(hashForLookup('ABCDE1234F'));
    expect(extractLast4('910000001234')).toBe('1234');
    expect(maskWithLast4('1234', 12)).toBe('********1234');
  });

  it('redacts sensitive fields before storing audit logs', () => {
    const redacted = redactForAudit({
      employeeCode: 'EMP001',
      uan: '100900100042',
      bankAccountNumber: '910000001234',
      aadhaar: '123456789012',
      password: 'secret',
      nested: {
        pan: 'ABCDE1234F',
        status: 'ACTIVE',
      },
    });

    expect(redacted).toEqual({
      employeeCode: 'EMP001',
      uan: '[REDACTED]',
      bankAccountNumber: '[REDACTED]',
      aadhaar: '[REDACTED]',
      password: '[REDACTED]',
      nested: {
        pan: '[REDACTED]',
        status: 'ACTIVE',
      },
    });
  });
});
