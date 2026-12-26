import { tool } from 'langchain';
import { z } from 'zod';

const CHARACTER_COUNT_CONVENTION =
  'characters includes spaces, tabs, and newlines; empty text returns 0 for all counts.';

export function calculateTextStats(text: string) {
  const normalized = text.replace(/\r\n/g, '\n');

  if (normalized.length === 0) {
    return {
      words: 0,
      characters: 0,
      lines: 0,
      sentences: 0,
      characterCountConvention: CHARACTER_COUNT_CONVENTION,
    };
  }

  const trimmed = normalized.trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  const characters = normalized.length;
  const lines = normalized.split('\n').length;

  const sentences = trimmed
    ? trimmed
        .replace(/(\d)\.(\d)/g, '$1<DECIMAL>$2')
        .split(/[.!?]+["'”’)\]]*\s*/)
        .map((part) => part.trim())
        .filter(Boolean).length
    : 0;

  return {
    words,
    characters,
    lines,
    sentences,
    characterCountConvention: CHARACTER_COUNT_CONVENTION,
  };
}

export default tool(
  ({ text }) => JSON.stringify(calculateTextStats(text)),
  {
    name: 'text_stats',
    description:
      'Calculates deterministic word, character, line, and sentence counts for text. Example: "Hello world.\\nHow are you?" returns 5 words, 2 lines, and 2 sentences.',
    schema: z.object({
      text: z
        .string()
        .describe('Input text to analyze, e.g. "Hello world.\\nHow are you?"'),
    }),
  },
);
