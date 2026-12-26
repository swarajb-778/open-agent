import { afterEach, describe, expect, it, vi } from 'vitest';
import onThisDay from './onThisDay.js';

describe('onThisDay tool', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('should fetch events, sort newest first, and return maximum five events', async () => {
    const mockEvents = [
      { year: 1990, text: 'Event from 1990' },
      { year: 2020, text: 'Event from 2020' },
      { year: 2000, text: 'Event from 2000' },
      { year: 2024, text: 'Event from 2024' },
      { year: 1980, text: 'Event from 1980' },
      { year: 2010, text: 'Event from 2010' },
    ];

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ events: mockEvents }), {
        status: 200,
      }),
    );

    vi.stubGlobal('fetch', fetchMock);

    const result = await onThisDay.invoke({
      month: 1,
      day: 2,
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'https://en.wikipedia.org/api/rest_v1/feed/onthisday/events/01/02',
      expect.objectContaining({
        signal: expect.any(AbortSignal),
      }),
    );

    expect(result).toBe(
      [
        '2024: Event from 2024',
        '2020: Event from 2020',
        '2010: Event from 2010',
        '2000: Event from 2000',
        '1990: Event from 1990',
      ].join('\n'),
    );
  });

  it('should reject invalid dates without calling fetch', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      onThisDay.invoke({
        month: 2,
        day: 30,
      }),
    ).rejects.toThrow('Invalid calendar date');

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('should throw an error when Wikipedia API fails', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(null, {
        status: 500,
      }),
    );

    vi.stubGlobal('fetch', fetchMock);

    await expect(
      onThisDay.invoke({
        month: 1,
        day: 2,
      }),
    ).rejects.toThrow('Wikipedia API request failed with status 500.');
  });

  it('should accept February 29 in a leap year', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          events: [{ year: 2024, text: 'Leap day event' }],
        }),
        { status: 200 },
      ),
    );

    vi.stubGlobal('fetch', fetchMock);

    const result = await onThisDay.invoke({
      month: 2,
      day: 29,
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'https://en.wikipedia.org/api/rest_v1/feed/onthisday/events/02/29',
      expect.any(Object),
    );

    expect(result).toBe('2024: Leap day event');
  });
});
