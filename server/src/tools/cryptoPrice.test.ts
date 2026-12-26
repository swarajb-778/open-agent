import { afterEach, describe, expect, it, vi } from 'vitest';
import cryptoPrice from './cryptoPrice.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

function mockCoinResponse(coinId: string, coinData: Record<string, number>): void {
  const mockFetch = vi
    .fn()
    .mockResolvedValue(new Response(JSON.stringify({ [coinId]: coinData }), { status: 200 }));

  vi.stubGlobal('fetch', mockFetch);
}

describe('cryptoPrice', () => {
  it('returns the current price in INR and USD', async () => {
    mockCoinResponse('bitcoin', {
      inr: 7500000,
      usd: 85000,
      inr_24h_change: 1.25,
      usd_24h_change: 1.3,
      last_updated_at: 1798200000,
    });

    const result = await cryptoPrice.invoke({ symbol: 'BTC' });

    expect(result).toContain('Coin: BTC (bitcoin)');
    expect(result).toContain('₹75,00,000.00');
    expect(result).toContain('$85,000.00');
    expect(result).toContain('+1.25%');
    expect(result).toContain('+1.30%');
    expect(result).toContain('Data from CoinGecko');
  });

  it('accepts lowercase cryptocurrency symbols', async () => {
    mockCoinResponse('bitcoin', {
      inr: 7500000,
      usd: 85000,
      inr_24h_change: 1.25,
      usd_24h_change: 1.3,
      last_updated_at: 1798200000,
    });

    const result = await cryptoPrice.invoke({ symbol: 'btc' });

    expect(result).toContain('Coin: BTC (bitcoin)');
  });

  it('formats negative 24-hour changes with a minus sign', async () => {
    mockCoinResponse('bitcoin', {
      inr: 7500000,
      usd: 85000,
      inr_24h_change: -2.5,
      usd_24h_change: -1.75,
      last_updated_at: 1798200000,
    });

    const result = await cryptoPrice.invoke({ symbol: 'BTC' });

    expect(result).toContain('−2.50%');
    expect(result).toContain('−1.75%');
  });

  it('throws the expected error when CoinGecko returns HTTP 429', async () => {
    const mockFetch = vi.fn().mockResolvedValue(new Response('Rate limited', { status: 429 }));

    vi.stubGlobal('fetch', mockFetch);

    await expect(cryptoPrice.invoke({ symbol: 'BTC' })).rejects.toThrow(
      'CoinGecko is busy. Please try again in a minute.',
    );
  });

  it('throws an error when the requested coin is missing from the response', async () => {
    mockCoinResponse('ethereum', {
      inr: 200000,
      usd: 2000,
      inr_24h_change: 1,
      usd_24h_change: 1,
      last_updated_at: 1798200000,
    });

    await expect(cryptoPrice.invoke({ symbol: 'BTC' })).rejects.toThrow(
      'CoinGecko returned unexpected data for BTC.',
    );
  });

  it('formats prices below one with up to six decimal places', async () => {
    mockCoinResponse('dogecoin', {
      inr: 0.123456,
      usd: 0.001234,
      inr_24h_change: 1,
      usd_24h_change: 1,
      last_updated_at: 1798200000,
    });

    const result = await cryptoPrice.invoke({ symbol: 'DOGE' });

    expect(result).toContain('₹0.123456');
    expect(result).toContain('$0.001234');
  });

  it('rejects negative INR prices', async () => {
    mockCoinResponse('bitcoin', {
      inr: -1,
      usd: 65000,
      inr_24h_change: 2,
      usd_24h_change: 1,
      last_updated_at: 1798200000,
    });

    await expect(cryptoPrice.invoke({ symbol: 'BTC' })).rejects.toThrow(
      'CoinGecko returned unexpected data for BTC.',
    );
  });

  it('rejects negative USD prices', async () => {
    mockCoinResponse('bitcoin', {
      inr: 5000000,
      usd: -1,
      inr_24h_change: 2,
      usd_24h_change: 1,
      last_updated_at: 1798200000,
    });

    await expect(cryptoPrice.invoke({ symbol: 'BTC' })).rejects.toThrow(
      'CoinGecko returned unexpected data for BTC.',
    );
  });

  it('rejects out-of-range timestamps', async () => {
    mockCoinResponse('bitcoin', {
      inr: 5000000,
      usd: 65000,
      inr_24h_change: 2,
      usd_24h_change: 1,
      last_updated_at: 8_640_000_000_001,
    });

    await expect(cryptoPrice.invoke({ symbol: 'BTC' })).rejects.toThrow(
      'CoinGecko returned unexpected data for BTC.',
    );
  });
});
