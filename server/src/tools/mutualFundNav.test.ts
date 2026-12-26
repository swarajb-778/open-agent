
import { afterEach, describe, expect, it, vi } from 'vitest';
import mutualFundNav from './mutualFundNav.js';

const scheme = {
  schemeCode: 123456,
  schemeName: 'Example Flexi Cap Fund - Direct Growth',
};

const navResponse = {
  meta: {
    scheme_name: scheme.schemeName,
    fund_house: 'Example Mutual Fund',
    scheme_category: 'Flexi Cap Fund',
  },
  data: [
    {
      date: '24-12-2026',
      nav: '85.42',
    },
  ],
};

function jsonResponse(data: unknown): Response {
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
    },
  });
}

describe('mutual_fund_nav', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns the latest NAV of a matching scheme', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse([scheme]))
      .mockResolvedValueOnce(jsonResponse(navResponse));

    vi.stubGlobal('fetch', fetchMock);

    const result = await mutualFundNav.invoke({
      schemeName: 'Example Flexi Cap',
    });

    expect(JSON.parse(result)).toEqual({
      schemeName: scheme.schemeName,
      fundHouse: 'Example Mutual Fund',
      category: 'Flexi Cap Fund',
      nav: 85.42,
      currency: 'INR',
      date: '24-12-2026',
      alternatives: [],
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      'https://api.mfapi.in/mf/search?q=Example%20Flexi%20Cap',
      expect.objectContaining({
        signal: expect.any(AbortSignal),
      }),
    );

    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      'https://api.mfapi.in/mf/123456/latest',
      expect.objectContaining({
        signal: expect.any(AbortSignal),
      }),
    );
  });

  it('returns at most four alternative schemes', async () => {
    const alternatives = Array.from(
      { length: 6 },
      (_, index) => ({
        schemeCode: 200000 + index,
        schemeName: `Alternative Fund ${index + 1}`,
      }),
    );

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse([scheme, ...alternatives]),
      )
      .mockResolvedValueOnce(jsonResponse(navResponse));

    vi.stubGlobal('fetch', fetchMock);

    const result = await mutualFundNav.invoke({
      schemeName: 'Example Flexi Cap',
    });

    expect(JSON.parse(result).alternatives).toEqual([
      'Alternative Fund 1',
      'Alternative Fund 2',
      'Alternative Fund 3',
      'Alternative Fund 4',
    ]);
  });

  it('throws an error when no scheme is found', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse([]));

    vi.stubGlobal('fetch', fetchMock);

    await expect(
      mutualFundNav.invoke({
        schemeName: 'Unknown Fund',
      }),
    ).rejects.toThrow(
      'No mutual fund found for "Unknown Fund".',
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('handles a failed search API response', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(null, { status: 500 }),
      );

    vi.stubGlobal('fetch', fetchMock);

    await expect(
      mutualFundNav.invoke({
        schemeName: 'Example Fund',
      }),
    ).rejects.toThrow('HTTP error (500)');
  });

  it('handles a failed latest NAV API response', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse([scheme]))
      .mockResolvedValueOnce(
        new Response(null, { status: 503 }),
      );

    vi.stubGlobal('fetch', fetchMock);

    await expect(
      mutualFundNav.invoke({
        schemeName: 'Example Fund',
      }),
    ).rejects.toThrow('HTTP error (503)');
  });

  it('handles a request timeout', async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(
      new DOMException('Request timed out', 'TimeoutError'),
    );

    vi.stubGlobal('fetch', fetchMock);

    await expect(
      mutualFundNav.invoke({
        schemeName: 'Example Fund',
      }),
    ).rejects.toThrow('timed out after 10 seconds');
  });

  it('rejects unexpected search data', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(jsonResponse({})),
    );

    await expect(
      mutualFundNav.invoke({
        schemeName: 'Example Fund',
      }),
    ).rejects.toThrow('unexpected search data');
  });

  it('rejects unexpected NAV data', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse([scheme]))
      .mockResolvedValueOnce(jsonResponse({ data: [] }));

    vi.stubGlobal('fetch', fetchMock);

    await expect(
      mutualFundNav.invoke({
        schemeName: 'Example Fund',
      }),
    ).rejects.toThrow('unexpected NAV data');
  });

  it('trims the scheme name before searching', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse([scheme]))
      .mockResolvedValueOnce(jsonResponse(navResponse));

    vi.stubGlobal('fetch', fetchMock);

    await mutualFundNav.invoke({
      schemeName: '  Example Fund  ',
    });

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      'https://api.mfapi.in/mf/search?q=Example%20Fund',
      expect.anything(),
    );
  });

  it('rejects invalid scheme name lengths', async () => {
    const fetchMock = vi.fn();

    vi.stubGlobal('fetch', fetchMock);

    await expect(
      mutualFundNav.invoke({ schemeName: 'ab' }),
    ).rejects.toThrow();

    await expect(
      mutualFundNav.invoke({ schemeName: 'a'.repeat(101) }),
    ).rejects.toThrow();

    expect(fetchMock).not.toHaveBeenCalled();
  });
});
