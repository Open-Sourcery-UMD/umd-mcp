import { getMonth, getYear, parseISO } from 'date-fns';
import { today } from '../../common.js';
import { Integration, tool } from '../base.js';
import { parseCourses, parseProject, parseProjects, parseSubmission } from './parsers.js';
import {
  courseId,
  type Courses,
  coursesSchema,
  ORIGIN,
  type Project,
  projectId,
  projectSchema,
  type Projects,
  projectsSchema,
  type Submission,
  submissionId,
  submissionSchema,
} from './schemas.js';

const TODAY = parseISO(today());
const MONTH = getMonth(TODAY);
const YEAR = getYear(TODAY);
const SEMESTER = `${MONTH < 5 ? 'spring' : MONTH < 7 ? 'summer' : 'fall'}${YEAR}`;

export class SubmitServer extends Integration {
  readonly name = 'submit-server';
  readonly baseUrl = `${ORIGIN}/${SEMESTER}/view`;

  override readonly service = {
    name: 'submit-server',
    loginUrl: `${ORIGIN}/${SEMESTER}/view/index.jsp`,
    signedIn: (url: URL) => url.origin === ORIGIN && url.pathname.startsWith(`/${SEMESTER}/view/`),
  };

  @tool({
    title: 'List my Submit Server courses',
    description:
      'The courses the signed-in student is registered in on the CS Submit Server (submit.cs.umd.edu) this semester. Use submit_server_list_projects for their projects. Requires login.',
    input: {},
    output: coursesSchema.shape,
  })
  async list_courses(): Promise<Courses> {
    return parseCourses(await this.getText('index.jsp'));
  }

  @tool({
    title: 'List Submit Server projects',
    description:
      "A course's projects on the CS Submit Server, with the signed-in student's latest submission to each. Use submit_server_get_project for every submission. Requires login.",
    input: { course_id: courseId },
    output: projectsSchema.shape,
  })
  async list_projects({ course_id }: { course_id: number }): Promise<Projects> {
    return parseProjects(await this.getText('course.jsp', { coursePK: course_id }), YEAR);
  }

  @tool({
    title: 'Get a Submit Server project',
    description:
      "One CS Submit Server project with the signed-in student's submissions to it. Use submit_server_get_submission for a submission's test results. Requires login.",
    input: { project_id: projectId },
    output: projectSchema.shape,
  })
  async get_project({ project_id }: { project_id: number }): Promise<Project> {
    return parseProject(await this.getText('project.jsp', { projectPK: project_id }), YEAR);
  }

  @tool({
    title: 'Get a Submit Server submission',
    description:
      "One of the signed-in student's CS Submit Server submissions with its build and test results. Requires login.",
    input: { submission_id: submissionId },
    output: submissionSchema.shape,
  })
  async get_submission({ submission_id }: { submission_id: number }): Promise<Submission> {
    return parseSubmission(
      await this.getText('submission.jsp', { submissionPK: submission_id }),
      YEAR,
    );
  }
}
