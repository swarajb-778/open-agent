import { describe, expect, it } from 'vitest';
import { parseTrustedProxies } from './env.js';

describe('parseTrustedProxies', () => {
  it('trusts no proxy by default', () => {
    expect(parseTrustedProxies(undefined)).toBe(false);
    expect(parseTrustedProxies('  ')).toBe(false);
  });

  it('accepts a bounded hop count and IP/CIDR lists', () => {
    expect(parseTrustedProxies('1')).toBe(1);
    expect(parseTrustedProxies('10.0.0.0/8, 192.168.1.1')).toEqual(['10.0.0.0/8', '192.168.1.1']);
  });

  it('rejects unsafe or invalid values', () => {
    expect(parseTrustedProxies('0')).toBeUndefined();
    expect(parseTrustedProxies('true')).toBeUndefined();
    expect(parseTrustedProxies('*')).toBeUndefined();
    expect(parseTrustedProxies('10.0.0.0/99')).toBeUndefined();
  });
});
