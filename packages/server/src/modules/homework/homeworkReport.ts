import {
  compareClassNames,
  type HomeworkReport, type HomeworkReportCounts, type HomeworkReportPupil, type HomeworkReportSection, type HomeworkReportSubject,
} from '@sms/contracts';

type Place = { sectionId: string; sectionName: string; classId: string; className: string };

/** One pupil's follow-up in one subject, in the section they sat in. */
export type HomeworkReportPupilRow = Place & HomeworkReportCounts & {
  studentId: string;
  studentName: string;
  massarPosition: number | null;
  subjectId: string;
};

/** What one teacher gave one section in one subject. */
export type HomeworkReportSubjectRow = Place & HomeworkReportCounts & {
  subjectId: string;
  subjectName: string;
  teacherId: string | null;
  teacherName: string | null;
  given: number;
  followedUp: number;
};

export const emptyHomeworkCounts = (): HomeworkReportCounts => ({ checked: 0, done: 0, incomplete: 0, notDone: 0 });

function add(into: HomeworkReportCounts, counts: HomeworkReportCounts) {
  into.checked += counts.checked;
  into.done += counts.done;
  into.incomplete += counts.incomplete;
  into.notDone += counts.notDone;
  return into;
}

const counts = ({ checked, done, incomplete, notDone }: HomeworkReportCounts) => ({ checked, done, incomplete, notDone });

type Building = HomeworkReportSection & { order: Map<string, number | null> };

/**
 * The report from its two grouped reads: sections in class order then by
 * name, each with its subjects (by name, then teacher) and its pupils (as
 * Massar lists them, then by name). The sums are the reads', never recounted.
 */
export function buildHomeworkReport(
  period: { from: string; to: string },
  subjectRows: readonly HomeworkReportSubjectRow[],
  pupilRows: readonly HomeworkReportPupilRow[],
): HomeworkReport {
  const sections = new Map<string, Building>();
  const sectionOf = (row: Place) => {
    let section = sections.get(row.sectionId);
    if (!section) {
      section = {
        section: { id: row.sectionId, name: row.sectionName },
        class: { id: row.classId, name: row.className },
        given: 0, followedUp: 0, counts: emptyHomeworkCounts(), subjects: [], pupils: [], order: new Map(),
      };
      sections.set(row.sectionId, section);
    }
    return section;
  };

  for (const row of subjectRows) {
    const section = sectionOf(row);
    const line: HomeworkReportSubject = {
      subject: { id: row.subjectId, name: row.subjectName },
      teacher: row.teacherId ? { id: row.teacherId, name: row.teacherName ?? '' } : null,
      given: row.given,
      followedUp: row.followedUp,
      counts: counts(row),
    };
    section.subjects.push(line);
    section.given += row.given;
    section.followedUp += row.followedUp;
    add(section.counts, row);
  }

  const pupils = new Map<string, HomeworkReportPupil>();
  for (const row of pupilRows) {
    const section = sectionOf(row);
    const key = `${row.sectionId}\0${row.studentId}`;
    let pupil = pupils.get(key);
    if (!pupil) {
      pupil = { id: row.studentId, name: row.studentName, counts: emptyHomeworkCounts(), bySubject: {} };
      pupils.set(key, pupil);
      section.pupils.push(pupil);
      section.order.set(row.studentId, row.massarPosition);
    }
    pupil.bySubject[row.subjectId] = add(pupil.bySubject[row.subjectId] ?? emptyHomeworkCounts(), row);
    add(pupil.counts, row);
  }

  const byName = (left: string, right: string) => left.localeCompare(right, 'fr', { numeric: true });
  return {
    ...period,
    sections: [...sections.values()]
      .sort((left, right) => compareClassNames(left.class.name, right.class.name)
        || byName(left.class.name, right.class.name)
        || byName(left.section.name, right.section.name))
      .map(({ order, ...section }) => {
        const position = (id: string) => order.get(id) ?? Number.POSITIVE_INFINITY;
        section.subjects.sort((left, right) => byName(left.subject.name, right.subject.name)
          || byName(left.teacher?.name ?? '', right.teacher?.name ?? ''));
        section.pupils.sort((left, right) => (position(left.id) === position(right.id) ? 0 : position(left.id) - position(right.id))
          || byName(left.name, right.name));
        return section;
      }),
  };
}
