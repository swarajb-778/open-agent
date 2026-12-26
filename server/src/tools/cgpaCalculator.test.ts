import { describe, expect, it } from 'vitest';
import cgpaCalculator from './cgpaCalculator.js';

describe('cgpa_calculator tool', () => {
  it('calculates the issue example', async () => {
    const result = await cgpaCalculator.invoke({
      courses: [
        { credits: 4, gradePoint: 8 },
        { credits: 3, gradePoint: 9 },
        { credits: 3, gradePoint: 7 },
      ],
    });

    expect(result).toBe('CGPA 8.00 on a 10-point scale, total credits 10.');
  });

  it('calculates a single course', async () => {
    const result = await cgpaCalculator.invoke({
      courses: [{ credits: 3, gradePoint: 9 }],
    });

    expect(result).toBe('CGPA 9.00 on a 10-point scale, total credits 3.');
  });

  it('supports a 4-point scale and rounds to 2 decimals', async () => {
    const result = await cgpaCalculator.invoke({
      courses: [
        { credits: 3, gradePoint: 4 },
        { credits: 3, gradePoint: 3 },
        { credits: 3, gradePoint: 3 },
      ],
      scale: 4,
    });

    expect(result).toBe('CGPA 3.33 on a 4-point scale, total credits 9.');
  });

  it('names the course whose grade is above the scale', async () => {
    await expect(
      cgpaCalculator.invoke({
        courses: [
          { credits: 3, gradePoint: 4 },
          { credits: 3, gradePoint: 5 },
        ],
        scale: 4,
      }),
    ).rejects.toThrow('Course 2 has grade point 5');
  });

  it('rejects an empty list', async () => {
    await expect(cgpaCalculator.invoke({ courses: [] })).rejects.toThrow();
  });

  it('rounds a half-way average up', async () => {
    const result = await cgpaCalculator.invoke({
      courses: [
        { credits: 1, gradePoint: 9.99 },
        { credits: 1, gradePoint: 10 },
      ],
    });

    expect(result).toBe('CGPA 10.00 on a 10-point scale, total credits 2.');
  });

  it('rounds half-way total credits up', async () => {
    const result = await cgpaCalculator.invoke({
      courses: [{ credits: 1.005, gradePoint: 8 }],
    });

    expect(result).toBe('CGPA 8.00 on a 10-point scale, total credits 1.01.');
  });
});
