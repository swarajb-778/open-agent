import { afterEach, describe, expect, it, vi } from 'vitest';
import businessDays from './businessDays.js';

describe('business_days tool', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('adds positive business days across a weekend without network calls', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const result = await businessDays.invoke({
      mode: 'add',
      startDate: '2026-12-21',
      days: 5,
    });

    expect(result).toBe('2026-12-21 + 5 business days = 2026-12-28 (Monday); skipped 2 weekend days.');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('adds business days starting on a weekend using singular wording', async () => {
    const result = await businessDays.invoke({
      mode: 'add',
      startDate: '2026-12-26',
      days: 1,
    });

    expect(result).toBe('2026-12-26 + 1 business day = 2026-12-28 (Monday); skipped 1 weekend day.');
  });

  it('returns the same date when adding zero business days', async () => {
    const result = await businessDays.invoke({
      mode: 'add',
      startDate: '2026-12-26',
      days: 0,
    });

    expect(result).toBe('2026-12-26 + 0 business days = 2026-12-26 (Saturday); skipped 0 weekend days.');
  });

  it('subtracts negative business days across a weekend', async () => {
    const result = await businessDays.invoke({
      mode: 'add',
      startDate: '2026-12-28',
      days: -1,
    });

    expect(result).toBe('2026-12-28 - 1 business day = 2026-12-25 (Friday); skipped 2 weekend days.');

    const fiveBack = await businessDays.invoke({
      mode: 'add',
      startDate: '2026-12-28',
      days: -5,
    });

    expect(fiveBack).toBe('2026-12-28 - 5 business days = 2026-12-21 (Monday); skipped 2 weekend days.');
  });

  it('handles month, year, and leap-year boundaries in add mode', async () => {
    const monthBoundary = await businessDays.invoke({
      mode: 'add',
      startDate: '2026-01-30',
      days: 2,
    });
    expect(monthBoundary).toBe('2026-01-30 + 2 business days = 2026-02-03 (Tuesday); skipped 2 weekend days.');

    const yearBoundary = await businessDays.invoke({
      mode: 'add',
      startDate: '2026-12-31',
      days: 2,
    });
    expect(yearBoundary).toBe('2026-12-31 + 2 business days = 2027-01-04 (Monday); skipped 2 weekend days.');

    const leapYear = await businessDays.invoke({
      mode: 'add',
      startDate: '2024-02-28',
      days: 2,
    });
    expect(leapYear).toBe('2024-02-28 + 2 business days = 2024-03-01 (Friday); skipped 0 weekend days.');

    const backwardYearBoundary = await businessDays.invoke({
      mode: 'add',
      startDate: '2027-01-01',
      days: -1,
    });
    expect(backwardYearBoundary).toBe(
      '2027-01-01 - 1 business day = 2026-12-31 (Thursday); skipped 0 weekend days.',
    );
  });

  it('counts calendar and business days in between mode', async () => {
    const result = await businessDays.invoke({
      mode: 'between',
      startDate: '2026-12-21',
      endDate: '2026-12-31',
    });

    expect(result).toBe(
      'From 2026-12-21 to 2026-12-31: 10 calendar days, 8 business days (Mon–Fri, excluding start date).',
    );
  });

  it('handles weekend-only, same-day, leap-year, and reversed ranges in between mode', async () => {
    const weekendOnly = await businessDays.invoke({
      mode: 'between',
      startDate: '2026-12-26',
      endDate: '2026-12-27',
    });
    expect(weekendOnly).toBe(
      'From 2026-12-26 to 2026-12-27: 1 calendar day, 0 business days (Mon–Fri, excluding start date).',
    );

    const sameDay = await businessDays.invoke({
      mode: 'between',
      startDate: '2026-12-21',
      endDate: '2026-12-21',
    });
    expect(sameDay).toBe(
      'From 2026-12-21 to 2026-12-21: 0 calendar days, 0 business days (Mon–Fri, excluding start date).',
    );

    const leapYear = await businessDays.invoke({
      mode: 'between',
      startDate: '2024-02-28',
      endDate: '2024-03-01',
    });
    expect(leapYear).toBe(
      'From 2024-02-28 to 2024-03-01: 2 calendar days, 2 business days (Mon–Fri, excluding start date).',
    );

    const reversed = await businessDays.invoke({
      mode: 'between',
      startDate: '2026-12-31',
      endDate: '2026-12-21',
    });
    expect(reversed).toBe(
      '2026-12-21 (Monday) is 10 calendar days (8 business days, Mon–Fri, excluding start date) before 2026-12-31 (Thursday).',
    );
  });

  it('accepts maximum positive and negative day bounds in add mode', async () => {
    const maxPositive = await businessDays.invoke({
      mode: 'add',
      startDate: '2026-01-01',
      days: 3650,
    });
    expect(maxPositive).toContain('2026-01-01 + 3650 business days =');

    const maxNegative = await businessDays.invoke({
      mode: 'add',
      startDate: '2026-01-01',
      days: -3650,
    });
    expect(maxNegative).toContain('2026-01-01 - 3650 business days =');
  });

  it('rejects missing required fields for each mode', async () => {
    await expect(
      businessDays.invoke({
        mode: 'add',
        startDate: '2026-12-21',
      }),
    ).rejects.toThrow('The "days" field is required');

    await expect(
      businessDays.invoke({
        mode: 'between',
        startDate: '2026-12-21',
      }),
    ).rejects.toThrow('The "endDate" field is required');
  });

  it('rejects out-of-bounds days, non-integer days, and oversized date spans', async () => {
    await expect(
      businessDays.invoke({
        mode: 'add',
        startDate: '2026-12-21',
        days: 3651,
      }),
    ).rejects.toThrow();

    await expect(
      businessDays.invoke({
        mode: 'add',
        startDate: '2026-12-21',
        days: -3651,
      }),
    ).rejects.toThrow();

    await expect(
      businessDays.invoke({
        mode: 'add',
        startDate: '2026-12-21',
        days: 1.5,
      }),
    ).rejects.toThrow();

    await expect(
      businessDays.invoke({
        mode: 'between',
        startDate: '1900-01-01',
        endDate: '2050-01-01',
      }),
    ).rejects.toThrow('exceeds the maximum allowed span');
  });

  it('rejects invalid calendar dates, bad formats, and out-of-range years', async () => {
    await expect(
      businessDays.invoke({
        mode: 'add',
        startDate: '2026-02-30',
        days: 5,
      }),
    ).rejects.toThrow('Invalid calendar date: 2026-02-30.');

    await expect(
      businessDays.invoke({
        mode: 'add',
        startDate: '2026-02-29',
        days: 1,
      }),
    ).rejects.toThrow('Invalid calendar date: 2026-02-29.');

    await expect(
      businessDays.invoke({
        mode: 'between',
        startDate: '2026-12-21',
        endDate: '1900-02-29',
      }),
    ).rejects.toThrow('Invalid calendar date: 1900-02-29.');

    await expect(
      businessDays.invoke({
        mode: 'add',
        startDate: '21-12-2026',
        days: 5,
      }),
    ).rejects.toThrow('YYYY-MM-DD');

    await expect(
      businessDays.invoke({
        mode: 'add',
        startDate: '1899-12-31',
        days: 1,
      }),
    ).rejects.toThrow('out of range');

    await expect(
      businessDays.invoke({
        mode: 'between',
        startDate: '2026-12-21',
        endDate: '2101-01-01',
      }),
    ).rejects.toThrow('out of range');
  });
});
