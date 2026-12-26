import { tool } from 'langchain';
import { z } from 'zod';

/** Rounds to 2 decimals, first removing floating-point noise such as 999.4999999999999. */
function roundToTwo(value: number) {
  return Math.round(Number((value * 100).toPrecision(12))) / 100;
}

/** Works out a credit-weighted grade average from course or semester grade points. */
export default tool(
  ({ courses, scale }) => {
    let totalCredits = 0;
    let totalPoints = 0;

    for (const [index, { credits, gradePoint }] of courses.entries()) {
      if (gradePoint > scale) {
        throw new Error(
          `Course ${index + 1} has grade point ${gradePoint}, which is above the ${scale}-point scale.`,
        );
      }
      totalCredits += credits;
      totalPoints += credits * gradePoint;
    }

    const roundedAverage = roundToTwo(totalPoints / totalCredits);
    const roundedCredits = roundToTwo(totalCredits);

    return `CGPA ${roundedAverage.toFixed(2)} on a ${scale}-point scale, total credits ${roundedCredits}.`;
  },
  {
    name: 'cgpa_calculator',
    description:
      "Calculate a credit-weighted CGPA or SGPA when the user gives credits and grade points. To combine semesters, pass each semester's credits and SGPA as one item.",
    schema: z.object({
      courses: z
        .array(
          z.object({
            credits: z.number().gt(0).max(30).describe('Credits, more than 0 and up to 30, e.g. 4'),
            gradePoint: z.number().min(0).describe('Grade point (or SGPA), 0 up to the scale, e.g. 8'),
          }),
        )
        .min(1)
        .max(60)
        .describe('1 to 60 courses or semesters, e.g. [{"credits": 4, "gradePoint": 8}]'),
      scale: z
        .union([z.literal(4), z.literal(10)])
        .default(10)
        .describe('Grading scale, 4 or 10, e.g. 10'),
    }),
  },
);
