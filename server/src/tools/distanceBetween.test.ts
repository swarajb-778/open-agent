import { afterEach, describe, expect, it, vi } from 'vitest';
import distanceBetween, { haversineKm } from './distanceBetween.js';

describe('haversineKm', () => {
  it('measures the distance between Mumbai and Delhi', () => {
    const distance = haversineKm(
      { latitude: 19.07, longitude: 72.88 },
      { latitude: 28.61, longitude: 77.21 },
    );

    expect(distance).toBeGreaterThan(1140);
    expect(distance).toBeLessThan(1160);
  });

  it('returns zero for the same place', () => {
    const pune = { latitude: 18.52, longitude: 73.86 };

    expect(haversineKm(pune, pune)).toBe(0);
  });

  it('takes the short way across the 180 degree line', () => {
    const distance = haversineKm({ latitude: 0, longitude: 179.5 }, { latitude: 0, longitude: -179.5 });

    expect(distance).toBeCloseTo(111.19, 1);
  });
});

describe('distance_between tool', () => {
  const pune = { name: 'Pune', admin1: 'Maharashtra', country: 'India', latitude: 18.52, longitude: 73.86 };
  const delhi = { name: 'Delhi', admin1: 'Delhi', country: 'India', latitude: 28.61, longitude: 77.21 };
  const found = (place: object) => Response.json({ results: [place] });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('names both places and gives kilometres and miles', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(found(pune)).mockResolvedValueOnce(found(delhi));
    vi.stubGlobal('fetch', fetchMock);

    const result = await distanceBetween.invoke({ from: '  Pune ', to: 'Delhi' });

    expect(result).toMatch(/^Pune, Maharashtra, India to Delhi, Delhi, India: \d+ km \(\d+ miles\)/);
    expect(result).toContain('straight line, not the road distance');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('says which place was not found', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(found(pune)).mockResolvedValueOnce(Response.json({})),
    );

    await expect(distanceBetween.invoke({ from: 'Pune', to: 'Nowhere' })).rejects.toThrow(
      'Unable to find the place "Nowhere".',
    );
  });

  it('reports an HTTP error from the first lookup', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(new Response(null, { status: 500 }))
        .mockResolvedValueOnce(found(delhi)),
    );

    await expect(distanceBetween.invoke({ from: 'Pune', to: 'Delhi' })).rejects.toThrow(
      'HTTP error (500) for "Pune"',
    );
  });

  it('reports a timeout from the second lookup', async () => {
    const timeout = Object.assign(new Error('timed out'), { name: 'TimeoutError' });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(found(pune)).mockRejectedValueOnce(timeout));

    await expect(distanceBetween.invoke({ from: 'Pune', to: 'Delhi' })).rejects.toThrow(
      'Looking up "Delhi" timed out',
    );
  });

  it('rejects unexpected data', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(found({ name: 'Pune' }))
        .mockResolvedValueOnce(found(delhi)),
    );

    await expect(distanceBetween.invoke({ from: 'Pune', to: 'Delhi' })).rejects.toThrow(
      'unexpected data for "Pune"',
    );
  });
});
