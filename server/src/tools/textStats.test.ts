import { describe, expect, it } from 'vitest';
import { calculateTextStats } from './textStats.js';
import textStats from './textStats.js';

describe('textStats', () => {
  it('handles empty text', () => {
    expect(calculateTextStats('')).toEqual({
      words: 0,
      characters: 0,
      lines: 0,
      sentences: 0,
      characterCountConvention:
        'characters includes spaces, tabs, and newlines; empty text returns 0 for all counts.',
    });
  });

  it('handles whitespace-only text', () => {
    const result = calculateTextStats('   \n\t  ');

    expect(result.words).toBe(0);
    expect(result.sentences).toBe(0);
    expect(result.characters).toBe(7);
    expect(result.lines).toBe(2);
  });

  it('counts words, characters, lines, and sentences for multiline text', () => {
    const input = 'Hello world.\nHow are you?';
    const result = calculateTextStats(input);

    expect(result.words).toBe(5);
    expect(result.lines).toBe(2);
    expect(result.sentences).toBe(2);
    expect(result.characters).toBe(input.length);
  });

  it('does not split decimals into multiple sentences', () => {
    const result = calculateTextStats('Pi is 3.14.');
    expect(result.sentences).toBe(1);
  });

  it('handles closing quotes at the end of sentences', () => {
    const result = calculateTextStats('She said, "Hello world." Then she left.');
    expect(result.sentences).toBe(2);
  });

  it('tests the tool through invoke', async () => {
    const result = await textStats.invoke({
      text: 'Hello world.\nHow are you?',
    });

    expect(JSON.parse(result)).toMatchObject({
      words: 5,
      characters: 25,
      lines: 2,
      sentences: 2,
    });
  });
});
