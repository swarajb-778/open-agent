import { lookup } from 'node:dns/promises';
import { EventEmitter } from 'node:events';
import { request as httpRequest } from 'node:http';
import type { IncomingMessage } from 'node:http';
import { request as httpsRequest } from 'node:https';
import type { LookupFunction } from 'node:net';
import { Readable } from 'node:stream';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import readUrl from './readUrl.js';

vi.mock('node:dns/promises', () => ({ lookup: vi.fn() }));
vi.mock('node:http', () => ({ request: vi.fn() }));
vi.mock('node:https', () => ({ request: vi.fn() }));

const lookupMock = vi.mocked(lookup);
const httpMock = vi.mocked(httpRequest);
const httpsMock = vi.mocked(httpsRequest);

type FakeRequest = EventEmitter & { end(): void; destroy(error?: Error): void };
type Reply = { status: number; headers?: Record<string, string>; body?: string | Readable };
type Handler = (url: URL, index: number) => IncomingMessage;

const reply = ({ status, headers = {}, body = '' }: Reply): IncomingMessage => {
  const stream = typeof body === 'string' ? Readable.from([Buffer.from(body)]) : body;
  return Object.assign(stream, { statusCode: status, headers }) as unknown as IncomingMessage;
};

const page = (body: string, status = 200, type = 'text/html; charset=utf-8') =>
  reply({ status, headers: { 'content-type': type }, body });

const redirect = (location: string) => reply({ status: 302, headers: { location } });

const newRequest = (): FakeRequest => {
  const req = new EventEmitter() as FakeRequest;
  req.destroy = (error) => {
    if (error) req.emit('error', error);
  };
  return req;
};

/** Replaces the node transport: every request gets the handler's reply and nothing touches the network. */
function serve(handler: Handler, transport = httpsMock) {
  let index = 0;
  transport.mockImplementation(((url: URL, _options: unknown, callback: (res: IncomingMessage) => void) => {
    const req = newRequest();
    req.end = () => callback(handler(url, index++));
    return req;
  }) as never);
}

const serveOnce = (...replies: IncomingMessage[]) => serve((_url, index) => replies[index]);

const requestOptions = (index = 0, transport = httpsMock) =>
  transport.mock.calls[index][1] as unknown as {
    lookup: LookupFunction;
    agent: boolean;
    signal: AbortSignal;
  };

/** Calls the connection guard the way a socket does and returns the arguments it passes to its callback. */
const runLookup = (guard: LookupFunction, host: string, options: object = {}) =>
  new Promise<unknown[]>((resolve) => guard(host, options, (...args: unknown[]) => resolve(args)));

const resolveTo = (...addresses: string[]) =>
  lookupMock.mockResolvedValue(
    addresses.map((address) => ({ address, family: address.includes(':') ? 6 : 4 })) as never,
  );

describe('read_url tool', () => {
  beforeEach(() => {
    httpMock.mockReset();
    httpsMock.mockReset();
    lookupMock.mockReset();
    resolveTo('93.184.216.34');
  });

  it('extracts the title and readable text from HTML', async () => {
    serveOnce(
      page(`<html><head><title>Tom &amp; Jerry</title><style>p{color:red}</style></head>
        <body><script>alert('x')</script><h1>Hello</h1><p>Readable   text &lt;here&gt;.</p><!-- hidden --></body></html>`),
    );

    const result = await readUrl.invoke({ url: 'https://example.com/page' });

    expect(result).toBe('Title: Tom & Jerry\n\nHello Readable text <here>.');
    const [url, options] = httpsMock.mock.calls[0] as unknown[];
    expect((url as URL).href).toBe('https://example.com/page');
    expect(options).toEqual(
      expect.objectContaining({
        method: 'GET',
        agent: false,
        signal: expect.any(AbortSignal),
        lookup: expect.any(Function),
      }),
    );
  });

  it('uses the http module for http URLs', async () => {
    serve(() => page('<title>Plain</title><p>Hi.</p>'), httpMock);

    const result = await readUrl.invoke({ url: 'http://example.com/' });

    expect(result).toBe('Title: Plain\n\nHi.');
    expect(httpMock).toHaveBeenCalledTimes(1);
    expect(httpsMock).not.toHaveBeenCalled();
  });

  it.each([
    'file:///etc/passwd',
    'ftp://example.com/file',
    'not a url',
    'http://localhost:3000',
    'http://api.localhost/',
    'http://127.0.0.1/',
    'http://2130706433/',
    'http://10.0.0.5/',
    'http://172.16.0.1/',
    'http://192.168.1.10/',
    'http://169.254.169.254/latest/meta-data',
    'http://[::1]/',
    'http://[::ffff:127.0.0.1]/',
    'http://printer.local/',
    'http://intranet/',
    'http://user:pass@example.com/',
  ])('rejects the unsafe URL %s without connecting', async (url) => {
    await expect(readUrl.invoke({ url })).rejects.toThrow();

    expect(httpMock).not.toHaveBeenCalled();
    expect(httpsMock).not.toHaveBeenCalled();
  });

  describe('connection-level guard', () => {
    const getGuard = async () => {
      serveOnce(page('<p>ok</p>'));
      await readUrl.invoke({ url: 'https://example.com/' });
      return requestOptions().lookup;
    };

    it('passes the verified public address to the socket (all addresses)', async () => {
      const guard = await getGuard();

      const args = await runLookup(guard, 'example.com', { all: true });

      expect(args).toEqual([null, [{ address: '93.184.216.34', family: 4 }]]);
      expect(lookupMock).toHaveBeenCalledWith('example.com', expect.objectContaining({ all: true }));
    });

    it('passes the verified public address to the socket (single address)', async () => {
      const guard = await getGuard();

      const args = await runLookup(guard, 'example.com');

      expect(args).toEqual([null, '93.184.216.34', 4]);
    });

    it.each([
      ['a private IPv4 address', ['10.0.0.5']],
      ['loopback', ['127.0.0.1']],
      ['a mix of public and private addresses', ['93.184.216.34', '::1']],
      ['an IPv4-mapped IPv6 address', ['::ffff:10.0.0.5']],
    ])('refuses a hostname that resolves to %s', async (_label, addresses) => {
      const guard = await getGuard();
      resolveTo(...addresses);

      const [error] = await runLookup(guard, 'sneaky.example.com', { all: true });

      expect(error).toBeInstanceOf(Error);
      expect((error as Error).message).toContain('resolves to a private or local address');
    });

    it('refuses a hostname that cannot be resolved', async () => {
      const guard = await getGuard();
      lookupMock.mockRejectedValue(new Error('getaddrinfo ENOTFOUND'));

      const [error] = await runLookup(guard, 'missing.example.com', { all: true });

      expect((error as Error).message).toBe('Could not resolve the host missing.example.com.');
    });

    it('refuses an empty lookup result', async () => {
      const guard = await getGuard();
      resolveTo();

      const [error] = await runLookup(guard, 'empty.example.com', { all: true });

      expect((error as Error).message).toContain('Could not resolve the host');
    });

    it('destroys the request when the socket connects to a private address', async () => {
      httpsMock.mockImplementation((() => {
        const req = newRequest();
        req.end = () => {
          const socket = Object.assign(new EventEmitter(), { remoteAddress: '10.0.0.5' });
          req.emit('socket', socket);
          socket.emit('connect');
        };
        return req;
      }) as never);

      await expect(readUrl.invoke({ url: 'https://example.com/' })).rejects.toThrow(
        'Blocked: connected to a private or local address (10.0.0.5).',
      );
    });

    it('repeats the same guard on every redirect', async () => {
      serveOnce(
        redirect('/second'),
        redirect('https://other.example.org/third'),
        page('<title>End</title><p>Done.</p>'),
      );

      await readUrl.invoke({ url: 'https://example.com/first' });

      expect(httpsMock).toHaveBeenCalledTimes(3);
      const first = requestOptions(0);
      for (const index of [1, 2]) {
        const options = requestOptions(index);
        expect(options.lookup).toBe(first.lookup);
        expect(options.agent).toBe(false);
      }
      expect((httpsMock.mock.calls[2][0] as URL).href).toBe('https://other.example.org/third');
    });
  });

  it('follows a redirect to a public page', async () => {
    serveOnce(redirect('/final'), page('<title>Final</title><p>Arrived.</p>'));

    const result = await readUrl.invoke({ url: 'https://example.com/start' });

    expect(result).toBe('Title: Final\n\nArrived.');
    expect(httpsMock).toHaveBeenCalledTimes(2);
    expect((httpsMock.mock.calls[1][0] as URL).href).toBe('https://example.com/final');
  });

  it('rejects a redirect to a private address', async () => {
    serve(() => redirect('http://127.0.0.1/admin'));

    await expect(readUrl.invoke({ url: 'https://example.com/start' })).rejects.toThrow('Blocked');
    expect(httpsMock).toHaveBeenCalledTimes(1);
    expect(httpMock).not.toHaveBeenCalled();
  });

  it('stops after too many redirects', async () => {
    serve(() => redirect('/loop'));

    await expect(readUrl.invoke({ url: 'https://example.com/loop' })).rejects.toThrow('Too many redirects');
  });

  it('reports a non-success status', async () => {
    serveOnce(page('Not found', 404));

    await expect(readUrl.invoke({ url: 'https://example.com/missing' })).rejects.toThrow('status 404');
  });

  it('rejects content that is not a web page', async () => {
    serveOnce(page('%PDF-1.7', 200, 'application/pdf'));

    await expect(readUrl.invoke({ url: 'https://example.com/file.pdf' })).rejects.toThrow(
      'unsupported content type',
    );
  });

  it('uses a 10-second timeout and reports it', async () => {
    const controller = new AbortController();
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(controller.signal);
    httpsMock.mockImplementation(((_url: URL, options: { signal: AbortSignal }) => {
      const req = newRequest();
      req.end = () => {
        options.signal.addEventListener('abort', () => req.emit('error', new Error('aborted')));
      };
      return req;
    }) as never);

    try {
      const pending = expect(readUrl.invoke({ url: 'https://example.com/slow' })).rejects.toThrow(
        'Request timed out after 10 seconds.',
      );
      await vi.waitFor(() => expect(httpsMock).toHaveBeenCalled());
      controller.abort();
      await pending;

      expect(timeoutSpy).toHaveBeenCalledWith(10_000);
    } finally {
      timeoutSpy.mockRestore();
    }
  });

  it('caps the returned text at 4,000 characters', async () => {
    serveOnce(page(`<title>Long</title><p>${'word '.repeat(5000)}</p>`));

    const result = await readUrl.invoke({ url: 'https://example.com/long' });
    const text = result.split('\n\n')[1];

    expect(text.length).toBeLessThanOrEqual(4000);
    expect(text.length).toBeGreaterThan(3900);
  });

  it('stops reading a very large body instead of downloading all of it', async () => {
    let pulled = 0;
    async function* chunks() {
      for (let i = 0; i < 5000; i++) {
        pulled++;
        yield Buffer.from('word '.repeat(200));
      }
    }
    const body = Readable.from(chunks());
    serveOnce(reply({ status: 200, headers: { 'content-type': 'text/html' }, body }));

    const result = await readUrl.invoke({ url: 'https://example.com/huge' });

    expect(pulled).toBeLessThan(1000);
    expect(body.destroyed).toBe(true);
    expect(result.split('\n\n')[1].length).toBeLessThanOrEqual(4000);
  });

  it('ignores a script or tag that is cut off by the size limit', async () => {
    serveOnce(page('<title>Cut</title><p>Visible.</p><script>var a = "unfinished'));

    const result = await readUrl.invoke({ url: 'https://example.com/cut' });

    expect(result).toBe('Title: Cut\n\nVisible.');
  });

  it('closes the body of a redirect response', async () => {
    const body = Readable.from(['unused']);
    serveOnce(
      reply({ status: 302, headers: { location: '/final' }, body }),
      page('<title>Done</title><p>Ok.</p>'),
    );

    await readUrl.invoke({ url: 'https://example.com/start' });

    expect(body.destroyed).toBe(true);
  });

  it('closes the body of an unsuccessful response', async () => {
    const body = Readable.from(['unused']);
    serveOnce(reply({ status: 500, headers: { 'content-type': 'text/html' }, body }));

    await expect(readUrl.invoke({ url: 'https://example.com/error' })).rejects.toThrow('status 500');
    expect(body.destroyed).toBe(true);
  });

  it('closes the body of an unsupported response', async () => {
    const body = Readable.from(['unused']);
    serveOnce(reply({ status: 200, headers: { 'content-type': 'application/pdf' }, body }));

    await expect(readUrl.invoke({ url: 'https://example.com/file.pdf' })).rejects.toThrow(
      'unsupported content type',
    );
    expect(body.destroyed).toBe(true);
  });

  it('caps a very long title', async () => {
    serveOnce(page(`<title>${'T'.repeat(500)}</title><p>Body.</p>`));

    const result = await readUrl.invoke({ url: 'https://example.com/title' });

    expect(result.split('\n\n')[0]).toBe(`Title: ${'T'.repeat(200)}`);
  });

  it.each([
    'https://example.com:22/',
    'http://example.com:3000/',
    'https://example.com:8443/',
    'http://example.com:8080/',
  ])('rejects the port in %s without connecting', async (url) => {
    await expect(readUrl.invoke({ url })).rejects.toThrow(/port/i);

    expect(httpMock).not.toHaveBeenCalled();
    expect(httpsMock).not.toHaveBeenCalled();
  });

  it('allows the default and explicit web ports', async () => {
    serve(() => page('<title>Ok</title><p>Fine.</p>'));

    await expect(readUrl.invoke({ url: 'https://example.com:443/' })).resolves.toContain('Fine.');
    await expect(readUrl.invoke({ url: 'https://example.com/' })).resolves.toContain('Fine.');
  });

  it('rejects a redirect to a port that is not allowed', async () => {
    serveOnce(redirect('https://example.com:22/'));

    await expect(readUrl.invoke({ url: 'https://example.com/start' })).rejects.toThrow(/port 22/i);
    expect(httpsMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    'http://0.0.0.0/',
    'http://100.64.0.1/',
    'http://192.0.0.8/',
    'http://192.0.2.1/',
    'http://192.88.99.1/',
    'http://198.18.0.1/',
    'http://198.51.100.7/',
    'http://203.0.113.5/',
    'http://224.0.0.1/',
    'http://240.0.0.1/',
    'http://255.255.255.255/',
    'http://[fe80::1]/',
    'http://[fc00::1]/',
    'http://[fd12:3456::1]/',
    'http://[2001:db8::1]/',
    'http://[2001::1]/',
    'http://[2002:c000:204::1]/',
    'http://[3fff::1]/',
    'http://[64:ff9b::1]/',
    'http://[100::1]/',
    'http://[ff02::1]/',
  ])('rejects the special-purpose address %s without connecting', async (url) => {
    await expect(readUrl.invoke({ url })).rejects.toThrow('Blocked');

    expect(httpMock).not.toHaveBeenCalled();
    expect(httpsMock).not.toHaveBeenCalled();
  });

  it.each(['8.8.8.8', '93.184.216.34', '2606:4700:4700::1111', '2001:4860:4860::8888'])(
    'accepts the public address %s at the connection guard',
    async (address) => {
      serveOnce(page('<p>ok</p>'));
      await readUrl.invoke({ url: 'https://example.com/' });
      resolveTo(address);

      const [error] = await runLookup(requestOptions().lookup, 'example.com', { all: true });

      expect(error).toBeNull();
    },
  );

  it.each([
    ['a documentation range', '2001:db8::1'],
    ['a 6to4 address', '2002:c000:204::1'],
    ['a NAT64 address', '64:ff9b::7f00:1'],
    ['a carrier-grade NAT address', '100.64.0.1'],
  ])('refuses a hostname that resolves to %s', async (_label, address) => {
    serveOnce(page('<p>ok</p>'));
    await readUrl.invoke({ url: 'https://example.com/' });
    resolveTo(address);

    const [error] = await runLookup(requestOptions().lookup, 'sneaky.example.com', { all: true });

    expect((error as Error).message).toContain('resolves to a private or local address');
  });

  describe('body cap', () => {
    const MAX_BODY_BYTES = 500_000;
    const head = '<title>T</title><p>visible';
    const padding = (extraBytes: number) => ' '.repeat(MAX_BODY_BYTES - Buffer.byteLength(head) - extraBytes);

    it('does not use text that arrives after the cap in the same chunk', async () => {
      serveOnce(page(`${head}${padding(0)}AFTERCAP`));

      const result = await readUrl.invoke({ url: 'https://example.com/big' });

      expect(result).toBe('Title: T\n\nvisible');
    });

    it('flushes the decoder when the cap cuts a multi-byte character', async () => {
      // The euro sign is 3 bytes and only its first byte fits under the cap.
      serveOnce(page(`${head}${padding(1)}\u20ac`));

      const result = await readUrl.invoke({ url: 'https://example.com/cut-char' });

      expect(result).toBe('Title: T\n\nvisible \ufffd');
    });
  });

  describe('concurrency budget', () => {
    it('does not spend the budget on URLs that are refused before connecting', async () => {
      const urls = [
        'http://localhost:3001/page',
        'http://127.0.0.1:3001/page',
        'http://[::1]:3001/page',
        'http://169.254.169.254/latest/meta-data',
        'http://example.com:8080/',
        'ftp://example.com/file',
        'http://10.0.0.5/',
        'http://192.168.1.1/',
      ];

      const results = await Promise.allSettled(urls.map((url) => readUrl.invoke({ url })));

      for (const result of results) {
        expect(result.status).toBe('rejected');
        expect((result as PromiseRejectedResult).reason.message).not.toContain('Too many pages');
      }
      expect(httpMock).not.toHaveBeenCalled();
      expect(httpsMock).not.toHaveBeenCalled();
    });
    it('refuses extra reads while the limit is in use and recovers when one finishes', async () => {
      const bodies = Array.from({ length: 5 }, () => new Readable({ read() {} }));
      serve((_url, index) =>
        index < 5
          ? reply({ status: 200, headers: { 'content-type': 'text/html' }, body: bodies[index] })
          : page('<title>Late</title><p>Free.</p>'),
      );

      const running = bodies.map((_, i) => readUrl.invoke({ url: `https://example.com/${i}` }));
      await vi.waitFor(() => expect(httpsMock).toHaveBeenCalledTimes(5));

      await expect(readUrl.invoke({ url: 'https://example.com/extra' })).rejects.toThrow('Too many pages');
      expect(httpsMock).toHaveBeenCalledTimes(5);

      bodies[0].push('<title>First</title><p>Done.</p>');
      bodies[0].push(null);
      await expect(running[0]).resolves.toContain('Done.');

      await expect(readUrl.invoke({ url: 'https://example.com/again' })).resolves.toContain('Free.');

      for (const body of bodies.slice(1)) body.push(null);
      await Promise.all(running.slice(1));
    });

    it('frees its place when a read fails', async () => {
      serve(() => page('missing', 404));
      for (let i = 0; i < 8; i++) {
        await expect(readUrl.invoke({ url: 'https://example.com/missing' })).rejects.toThrow('status 404');
      }
    });
  });

  describe('malformed pages', () => {
    it.each(['<!--', '<script>', '<style>', '<title>', '<a ', '<a href="', "<a href='"])(
      'finishes promptly on 500 KB of repeated %s',
      async (unit) => {
        serveOnce(page(unit.repeat(Math.floor(500_000 / unit.length))));

        const started = performance.now();
        const result = await readUrl.invoke({ url: 'https://example.com/malformed' });

        expect(result).toContain('Title:');
        expect(performance.now() - started).toBeLessThan(1_000);
      },
      5_000,
    );

    it('keeps the text after a script that contains a less-than sign', async () => {
      serveOnce(page('<title>T</title><script>if (a<b) { alert("x") }</script><p>After script</p>'));

      expect(await readUrl.invoke({ url: 'https://example.com/lt' })).toBe('Title: T\n\nAfter script');
    });

    it('keeps text around a stray less-than sign and apostrophe', async () => {
      serveOnce(page("<p>if x < 5 then it's fine</p><p>More text</p>"));

      expect(await readUrl.invoke({ url: 'https://example.com/stray' })).toBe(
        "Title: (no title)\n\nif x < 5 then it's fine More text",
      );
    });

    it('keeps the body text when the head is never closed', async () => {
      serveOnce(page('<html><head><title>T</title><meta charset=utf-8><body><p>Body text</p></body></html>'));

      expect(await readUrl.invoke({ url: 'https://example.com/head' })).toBe('Title: T\n\nBody text');
    });

    it('keeps the page when the title is never closed', async () => {
      serveOnce(page('<title>Oops<p>Page text here</p>'));

      expect(await readUrl.invoke({ url: 'https://example.com/title' })).toBe(
        'Title: (no title)\n\nOops Page text here',
      );
    });

    it('stops at an unterminated comment and keeps the text before it', async () => {
      serveOnce(page('<title>T</title><p>Before</p><!-- never closed <p>Hidden</p>'));

      expect(await readUrl.invoke({ url: 'https://example.com/comment' })).toBe('Title: T\n\nBefore');
    });

    it('does not let an unquoted apostrophe inside a tag swallow the page', async () => {
      serveOnce(page("<p>One</p><a title=it's>link</a><p>Two</p>"));

      expect(await readUrl.invoke({ url: 'https://example.com/apos' })).toBe(
        'Title: (no title)\n\nOne link Two',
      );
    });
  });
});
