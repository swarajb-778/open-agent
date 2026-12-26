import { afterEach, describe, expect, it, vi } from 'vitest';
import devArticles from './devArticles.js';

afterEach(() => {
  vi.unstubAllGlobals(); // Resets all global variables that were mocked or replaced
});

describe('DEV articles tool', () => {
  it('returns DEV.to articles for the given tag', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify([
          {
            title: 'Learning TypeScript',
            user: { name: 'Shruti' },
            reading_time_minutes: 5,
            public_reactions_count: 20,
            url: 'https://dev.to/shruti/learning-typescript',
          },
        ]),
      ),
    );

    vi.stubGlobal('fetch', fetchMock);

    const result = await devArticles.invoke({ tag: 'javascript' });

    expect(result).toContain('Learning TypeScript');

    expect(fetchMock).toHaveBeenCalledWith(
      'https://dev.to/api/articles?tag=javascript&top=7&per_page=3',
      expect.objectContaining({
        signal: expect.any(AbortSignal),
      }),
    );
  });

  it('returns a message when no articles are found', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify([])));

    vi.stubGlobal('fetch', fetchMock);

    const result = await devArticles.invoke({ tag: 'javascript' });

    expect(result).toBe('No popular DEV articles found for "javascript" in the last 7 days.');
  });

  it('skips articles with invalid URLs', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify([
          {
            title: 'Invalid Article',
            user: { name: 'Shruti' },
            reading_time_minutes: 5,
            public_reactions_count: 20,
            url: 'https://example.com/article',
          },
          {
            title: 'Valid Article',
            user: { name: 'Shruti' },
            reading_time_minutes: 5,
            public_reactions_count: 30,
            url: 'https://dev.to/shruti/valid-article',
          },
        ]),
      ),
    );

    vi.stubGlobal('fetch', fetchMock);

    const result = await devArticles.invoke({ tag: 'javascript' });

    expect(result).toContain('Title: Valid Article');
    expect(result).not.toContain('Invalid Article');
    expect(result).toContain('Author: Shruti');
    expect(result).toContain('Reading time: 5 min');
    expect(result).toContain('Reactions: 30');
    expect(result).toContain('Link: https://dev.to/shruti/valid-article');
  });

  it('throws an error when API response fails', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response('Internal Server Error', {
        status: 500,
      }),
    );

    vi.stubGlobal('fetch', fetchMock);

    await expect(devArticles.invoke({ tag: 'javascript' })).rejects.toThrow('DEV.to API Error: 500');
  });

  it('uses default values for days and limit', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify([])));

    vi.stubGlobal('fetch', fetchMock);

    await devArticles.invoke({ tag: 'javascript' });

    expect(fetchMock).toHaveBeenCalledWith(
      'https://dev.to/api/articles?tag=javascript&top=7&per_page=3',
      expect.objectContaining({
        signal: expect.any(AbortSignal),
      }),
    );
  });

  it('uses custom values for days and limit', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify([])));

    vi.stubGlobal('fetch', fetchMock);

    await devArticles.invoke({
      tag: 'javascript',
      days: 10,
      limit: 5,
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'https://dev.to/api/articles?tag=javascript&top=10&per_page=5',
      expect.objectContaining({
        signal: expect.any(AbortSignal),
      }),
    );
  });
  it('throws a clear error when network request fails', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('Network error'));

    vi.stubGlobal('fetch', fetchMock);

    await expect(devArticles.invoke({ tag: 'javascript' })).rejects.toThrow(
      'Failed to fetch articles from DEV.to. Please try again later.',
    );
  });
  it('throws a timeout error when API request times out', async () => {
    const timeoutError = new DOMException('The operation timed out', 'TimeoutError');

    const fetchMock = vi.fn().mockRejectedValue(timeoutError);

    vi.stubGlobal('fetch', fetchMock);

    await expect(devArticles.invoke({ tag: 'javascript' })).rejects.toThrow(
      'DEV.to request timed out after 10 seconds.',
    );
  });
});
