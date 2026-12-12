import { describe, expect, it } from 'vitest';
import { computeGrossFromComponents } from '../../src/services/SalaryService.js';
import {
  computeProfessionalTaxFromSlabs,
  resolveEffectiveConfigRows,
  resolveEffectivePtSlabs,
} from '../../src/services/StatutoryService.js';

const COMPANY_A = '11111111-1111-4111-8111-111111111111';
const COMPANY_B = '22222222-2222-4222-8222-222222222222';

describe('Statutory effective-date resolution and Decimal calculations', () => {
  it('resolves effective-dated config and applies company overrides only for permitted keys', () => {
    const rows = [
      {
        id: 'g-epf-old',
        companyId: null,
        key: 'EPF_WAGE_CEILING',
        value: '15000.00',
        valueType: 'DECIMAL',
        isCompanyOverridable: false,
        effectiveFrom: '2014-09-01',
        effectiveTo: '2025-03-31',
      },
      {
        id: 'g-epf-new',
        companyId: null,
        key: 'EPF_WAGE_CEILING',
        value: '25000.00',
        valueType: 'DECIMAL',
        isCompanyOverridable: false,
        effectiveFrom: '2025-04-01',
        effectiveTo: null,
      },
      {
        id: 'g-round',
        companyId: null,
        key: 'EPF_ROUNDING',
        value: 'ROUND_HALF_UP',
        valueType: 'ROUNDING_MODE',
        isCompanyOverridable: true,
        effectiveFrom: '2020-04-01',
        effectiveTo: null,
      },
      {
        id: 'a-round',
        companyId: COMPANY_A,
        key: 'EPF_ROUNDING',
        value: 'ROUND_UP',
        valueType: 'ROUNDING_MODE',
        isCompanyOverridable: true,
        effectiveFrom: '2024-04-01',
        effectiveTo: null,
      },
      {
        id: 'g-rate',
        companyId: null,
        key: 'EPF_EE_RATE',
        value: '0.12',
        valueType: 'DECIMAL',
        isCompanyOverridable: false,
        effectiveFrom: '2020-04-01',
        effectiveTo: null,
      },
      // Even if a rogue row existed for a non-overridable key, resolver ignores it
      {
        id: 'a-rate-rogue',
        companyId: COMPANY_A,
        key: 'EPF_EE_RATE',
        value: '0.05',
        valueType: 'DECIMAL',
        isCompanyOverridable: false,
        effectiveFrom: '2020-04-01',
        effectiveTo: null,
      },
    ];

    const resolvedJan2025 = resolveEffectiveConfigRows(rows, COMPANY_A, '2025-01-15');
    expect(resolvedJan2025.EPF_WAGE_CEILING.value).toBe('15000.00');
    expect(resolvedJan2025.EPF_ROUNDING.value).toBe('ROUND_UP');
    expect(resolvedJan2025.EPF_ROUNDING.source).toBe('COMPANY_OVERRIDE');
    expect(resolvedJan2025.EPF_EE_RATE.value).toBe('0.12');

    const resolvedApr2025B = resolveEffectiveConfigRows(rows, COMPANY_B, '2025-04-01');
    expect(resolvedApr2025B.EPF_WAGE_CEILING.value).toBe('25000.00');
    expect(resolvedApr2025B.EPF_ROUNDING.value).toBe('ROUND_HALF_UP');
    expect(resolvedApr2025B.EPF_ROUNDING.source).toBe('GLOBAL');
  });

  it('resolves Karnataka effective-dated PT slabs, jurisdiction, gender, and month overrides', () => {
    const slabs = [
      {
        id: 'ka-old-1',
        companyId: null,
        state: 'Karnataka',
        jurisdiction: null,
        gender: null,
        fromAmount: '0.00',
        toAmount: '14999.99',
        taxAmount: '0.00',
        monthOverride: null,
        effectiveFrom: '2015-04-01',
        effectiveTo: '2023-03-31',
      },
      {
        id: 'ka-old-2',
        companyId: null,
        state: 'Karnataka',
        jurisdiction: null,
        gender: null,
        fromAmount: '15000.00',
        toAmount: null,
        taxAmount: '200.00',
        monthOverride: null,
        effectiveFrom: '2015-04-01',
        effectiveTo: '2023-03-31',
      },
      {
        id: 'ka-new-1',
        companyId: null,
        state: 'Karnataka',
        jurisdiction: null,
        gender: null,
        fromAmount: '0.00',
        toAmount: '24999.99',
        taxAmount: '0.00',
        monthOverride: null,
        effectiveFrom: '2023-04-01',
        effectiveTo: null,
      },
      {
        id: 'ka-new-2',
        companyId: null,
        state: 'Karnataka',
        jurisdiction: null,
        gender: null,
        fromAmount: '25000.00',
        toAmount: null,
        taxAmount: '200.00',
        monthOverride: null,
        effectiveFrom: '2023-04-01',
        effectiveTo: null,
      },
      {
        id: 'ka-feb',
        companyId: null,
        state: 'Karnataka',
        jurisdiction: 'BBMP',
        gender: null,
        fromAmount: '25000.00',
        toAmount: null,
        taxAmount: '300.00',
        monthOverride: 2,
        effectiveFrom: '2023-04-01',
        effectiveTo: null,
      },
    ];

    const oldSlabs = resolveEffectivePtSlabs(slabs, {
      companyId: COMPANY_A,
      state: 'Karnataka',
      jurisdiction: null,
      asOfDate: '2022-05-01',
    });
    expect(
      computeProfessionalTaxFromSlabs(oldSlabs, { ptWage: '18000.00', gender: 'MALE', month: 5 }),
    ).toBe('200.00');

    const newSlabs = resolveEffectivePtSlabs(slabs, {
      companyId: COMPANY_A,
      state: 'Karnataka',
      jurisdiction: null,
      asOfDate: '2026-05-01',
    });
    expect(
      computeProfessionalTaxFromSlabs(newSlabs, { ptWage: '18000.00', gender: 'MALE', month: 5 }),
    ).toBe('0.00');
    expect(
      computeProfessionalTaxFromSlabs(newSlabs, { ptWage: '30000.00', gender: 'MALE', month: 5 }),
    ).toBe('200.00');

    const jurSlabs = resolveEffectivePtSlabs(slabs, {
      companyId: COMPANY_A,
      state: 'Karnataka',
      jurisdiction: 'BBMP',
      asOfDate: '2026-02-01',
    });
    expect(
      computeProfessionalTaxFromSlabs(jurSlabs, { ptWage: '30000.00', gender: 'FEMALE', month: 2 }),
    ).toBe('300.00');
  });

  it('computes monthly gross using Decimal without floating point drift', () => {
    const compMap = new Map([
      ['c1', { id: 'c1', type: 'EARNING' }],
      ['c2', { id: 'c2', type: 'EARNING' }],
      ['c3', { id: 'c3', type: 'DEDUCTION' }],
    ]);

    const gross = computeGrossFromComponents(
      [
        { componentId: 'c1', amount: '10000.10' },
        { componentId: 'c2', amount: '5000.20' },
        { componentId: 'c3', amount: '500.00' },
      ],
      compMap,
    );

    expect(gross).toBe('15000.30');
  });
});
