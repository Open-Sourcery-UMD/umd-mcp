import * as cheerio from 'cheerio';
import type { CheerioAPI } from 'cheerio';
import { decode } from '../../common.js';
import { isoDateTimeFrom } from '../../lib/dates.js';
import { absoluteUrl, type Selection, table, text, textOrNull } from '../../lib/scrape.js';
import { numeric, trimmed } from '../../lib/text.js';
import {
  type Courses,
  ORIGIN,
  type Project,
  type Projects,
  type Submission,
  SUBMISSION_STATUSES,
  TEST_OUTCOMES,
  TEST_TYPES,
  type Test,
} from './schemas.js';

type Results = Pick<Submission, 'status' | 'public_tests' | 'release_tests'>;

function parseDateTime(value: string, year: number): string {
  const printed = value.replace(/^\w{3}, /, '').replace(' at ', ', ');
  const parsed = isoDateTimeFrom(`${printed} ${year}`, 'd MMM, h:mm a yyyy');
  if (parsed === null) throw new Error(`submit-server: unexpected date "${value}"`);
  return parsed;
}

function parseId(root: Selection, key: string): number {
  const href = root.find(`a[href*="${key}="]`).first().attr('href') ?? '';
  const id = numeric(new URLSearchParams(href.split('?')[1]).get(key));
  if (id === null) throw new Error(`submit-server: no ${key} link on the page`);
  return id;
}

function parsePoints(value: string | undefined): Results['public_tests'] {
  const match = /^(\d+)\s*\/\s*(\d+)$/.exec(value ?? '');
  return match === null ? null : { earned: Number(match[1]), possible: Number(match[2]) };
}

function parseStatus(value: string): Results['status'] {
  return value.startsWith('testing started')
    ? 'testing'
    : decode(SUBMISSION_STATUSES, value, 'submission status');
}

function parseResults(cells: Selection): Results {
  const first = cells.eq(2);
  return {
    status: first.attr('colspan') === undefined ? 'tested' : parseStatus(text(first)),
    public_tests: parsePoints(text(first)),
    release_tests: parsePoints(text(cells.eq(3))),
  };
}

function rowsUnder($: CheerioAPI, heading: string): Selection {
  return $(`h2:contains("${heading}")`).nextAll('table').first().find('tr:has(td)');
}

function parseDescriptionUrl(link: Selection): string | null {
  const href = link.attr('href');
  return href?.includes('project.jsp') === false ? absoluteUrl(href, ORIGIN) : null;
}

export function parseCourses(html: string): Courses {
  const $ = cheerio.load(html);
  if ($('#enrolled-list').length === 0) {
    return {
      courses: [
        { course_id: parseId($('.breadcrumb'), 'coursePK'), name: text($('.sectionTitle h1')) },
      ],
    };
  }
  return {
    courses: $('#enrolled-list li')
      .map((_, item) => ({ course_id: parseId($(item), 'coursePK'), name: text($(item)) }))
      .get(),
  };
}

export function parseProjects(html: string, year: number): Projects {
  const $ = cheerio.load(html);
  return {
    projects: rowsUnder($, 'Projects')
      .map((_, row) => {
        const cells = $(row).children('td');
        return {
          project_id: parseId($(row), 'projectPK'),
          number: text(cells.first()),
          title: textOrNull(cells.last()),
          url: parseDescriptionUrl(cells.first().find('a')),
          due: parseDateTime(text(cells.eq(-2)), year),
          latest_submission: cells.eq(1).attr('colspan') === undefined ? parseResults(cells) : null,
        };
      })
      .get(),
  };
}

export function parseProject(html: string, year: number): Project {
  const $ = cheerio.load(html);
  const heading = $('.sectionTitle h1');
  const [, number = '', title] = /^(.+?)(?:: (.+))?$/.exec(text(heading)) ?? [];
  const deadlines = $('.sectionTitle .projectDeadline span');
  // An upload-only project has no result columns.
  const uploadOnly = text($('body')).includes('Project is upload only');
  return {
    number,
    title: title ?? null,
    url: parseDescriptionUrl(heading.find('a')),
    due: parseDateTime(text(deadlines.first()), year),
    description: textOrNull($('.sectionTitle .sectionDescription').first()),
    late_due: deadlines.length > 1 ? parseDateTime(text(deadlines.eq(1)), year) : null,
    submissions: rowsUnder($, 'Submissions')
      .map((_, row) => {
        const cells = $(row).children('td');
        const results = parseResults(cells);
        return {
          submission_id: parseId(cells.eq(1), 'submissionPK'),
          number: Number(text(cells.first())),
          submitted_at: parseDateTime(text(cells.eq(1)), year),
          ...results,
          status: uploadOnly ? 'accepted' : results.status,
        };
      })
      .get(),
  };
}

function parseTests($: CheerioAPI, element: Selection): Test[] {
  const { headers, rows } = table($, element);
  return rows.map((row) => {
    const cell = (name: string) => {
      const value = row[headers.indexOf(name)];
      return value === undefined || value === '' || value === '?' ? null : value;
    };
    return {
      type: decode(TEST_TYPES, cell('type'), 'test type'),
      number: numeric(cell('test #')),
      outcome: decode(TEST_OUTCOMES, cell('outcome'), 'test outcome'),
      points: numeric(cell('points')),
      name: cell('name'),
      short_result: cell('short result'),
      long_result: cell('long result'),
    };
  });
}

export function parseSubmission(html: string, year: number): Submission {
  const $ = cheerio.load(html);
  const body = text($('body'));
  const heading = /Submission #(\d+), submitted at (.+)/.exec(
    text($('h2:contains("Submission #")')),
  );
  if (heading === null) throw new Error('submit-server: unexpected submission page');
  const buildOutput = trimmed(
    $('h2:contains("Compile/Build unsuccessful")').nextAll('pre').first().text(),
  );
  // A project without public tests
  const received = (what: string) => {
    const total = parsePoints(
      new RegExp(`You received (\\d+/\\d+) points for ${what}`).exec(body)?.[1],
    );
    return total?.possible === 0 ? null : total;
  };
  return {
    number: Number(heading[1]),
    submitted_at: parseDateTime(heading[2] ?? '', year),
    status: buildOutput === null ? parseStatus(text($('#buildStatus'))) : 'did_not_compile',
    public_tests: received('public test cases'),
    release_tests: received('release tests'),
    build_output: buildOutput,
    release_tokens: numeric(/You currently have (\d+) release tokens/.exec(body)?.[1]),
    tests: $('table.testResults')
      .toArray()
      .flatMap((element) => parseTests($, $(element))),
  };
}
