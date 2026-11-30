import { z } from 'zod';
import { localDateTime } from '../../common.js';

export const ORIGIN = 'https://submit.cs.umd.edu';

export const SUBMISSION_STATUSES = {
  ACCEPTED: 'accepted',
  NEW: 'queued',
  RETEST: 'queued',
  'not tested yet': 'queued',
  PENDING: 'testing',
  COMPLETE: 'tested',
  BROKEN: 'broken',
  'marked as broken; attempts to build failed': 'broken',
  'did not compile': 'did_not_compile',
} as const;

export const TEST_TYPES = {
  PUBLIC: 'public',
  RELEASE: 'release',
  SECRET: 'secret',
  STUDENT: 'student',
} as const;

export const TEST_OUTCOMES = {
  passed: 'passed',
  failed: 'failed',
  huh: 'failed',
  error: 'error',
  timeout: 'timeout',
  could_not_run: 'could_not_run',
  not_implemented: 'not_implemented',
} as const;

export const courseId = z.number().int().describe('Course id from submit_server_list_courses');

export const projectId = z.number().int().describe('Project id from submit_server_list_projects');

export const submissionId = z
  .number()
  .int()
  .describe('Submission id from submit_server_get_project');

const pointsSchema = z.object({
  earned: z.number().int().describe('Points earned'),
  possible: z.number().int().describe('Points available'),
});

const resultFields = {
  status: z
    .enum(Object.values(SUBMISSION_STATUSES))
    .describe(
      'How far building and testing got; "accepted" means stored only (the project has no automated tests), "broken" that the build servers gave up on it',
    ),
  public_tests: pointsSchema
    .nullable()
    .describe('Public test points; null unless tested, or when the project has no public tests'),
  release_tests: pointsSchema
    .nullable()
    .describe('Release test points; null unless the submission was release tested'),
};

const submissionFields = {
  number: z.number().int().describe('Submission number within the project, from 1'),
  submitted_at: localDateTime('When it was submitted'),
};

const projectFields = {
  number: z.string().describe('Project label, e.g. "Project 1"'),
  title: z.string().nullable().describe('Project title; null when it has none'),
  url: z
    .string()
    .nullable()
    .describe("The project's description page, e.g. an ELMS assignment; null when there is none"),
  due: localDateTime('On-time deadline'),
};

export const coursesSchema = z.object({
  courses: z
    .array(
      z.object({
        course_id: courseId,
        name: z.string().describe('Course as the Submit Server names it, e.g. "CMSC132"'),
      }),
    )
    .describe('Courses in site order'),
});

export const projectsSchema = z.object({
  projects: z
    .array(
      z.object({
        project_id: projectId,
        ...projectFields,
        latest_submission: z
          .object(resultFields)
          .nullable()
          .describe('Results of the latest submission; null when nothing has been submitted'),
      }),
    )
    .describe('Projects in site order'),
});

export const projectSchema = z.object({
  ...projectFields,
  description: z.string().nullable().describe('One-line description; null when none'),
  late_due: localDateTime('Late deadline; null when there is none').nullable(),
  submissions: z
    .array(
      z.object({
        submission_id: submissionId,
        ...submissionFields,
        ...resultFields,
      }),
    )
    .describe("The student's submissions, newest first"),
});

const testSchema = z.object({
  type: z
    .enum(Object.values(TEST_TYPES))
    .describe('Kind of test; "student" for the student\'s own'),
  number: z.number().int().nullable().describe('Test number; null for a hidden release test'),
  outcome: z.enum(Object.values(TEST_OUTCOMES)).describe('How the test went'),
  points: z
    .number()
    .int()
    .nullable()
    .describe('Points the test is worth; null for hidden and student tests'),
  name: z.string().nullable().describe('Test name; null when hidden'),
  short_result: z.string().nullable().describe('One-line result, e.g. "PASSED"; null when hidden'),
  long_result: z
    .string()
    .nullable()
    .describe('Failure detail, e.g. a stack trace; null when none or hidden'),
});

export const submissionSchema = z.object({
  ...submissionFields,
  ...resultFields,
  build_output: z
    .string()
    .nullable()
    .describe('Compiler or build output when it did not compile; null otherwise'),
  release_tokens: z
    .number()
    .int()
    .nullable()
    .describe('Release tokens left for this project; null when the project has no release tests'),
  tests: z
    .array(testSchema)
    .describe(
      'Tests the student can see; release tests appear once requested, with failed ones beyond what the project reveals hidden',
    ),
});

export type Courses = z.infer<typeof coursesSchema>;
export type Projects = z.infer<typeof projectsSchema>;
export type Project = z.infer<typeof projectSchema>;
export type Submission = z.infer<typeof submissionSchema>;
export type Test = z.infer<typeof testSchema>;
