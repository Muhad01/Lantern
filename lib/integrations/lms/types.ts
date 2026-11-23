/**
 * LMS plugin interface (spec 06). Canvas is the reference implementation; Moodle, Blackboard,
 * Google Classroom… can be contributed by implementing this and registering it in ./index.ts.
 */
export interface LmsCourse {
  id: string;
  name: string;
  code: string | null;
}

export interface LmsFile {
  id: string;
  name: string;
  size: number | null;
  contentType: string | null;
  /** Grouping shown in the picker (a module or folder name). */
  group: string | null;
}

export interface LmsAssignment {
  id: string;
  courseId: string;
  name: string;
  dueAt: string | null;
  url: string | null;
}

export interface LmsConnection {
  baseUrl: string;
  token: string;
}

export interface LmsProvider {
  id: string;
  name: string;
  /** Validates the connection; returns the account's display name. */
  verify(c: LmsConnection): Promise<{ accountName: string }>;
  courses(c: LmsConnection): Promise<LmsCourse[]>;
  files(c: LmsConnection, courseId: string): Promise<LmsFile[]>;
  download(
    c: LmsConnection,
    fileId: string,
  ): Promise<{ name: string; bytes: Buffer; contentType: string | null }>;
  /** Assignments with due dates (pulled into the Learning Feed by spec 12). */
  assignments(c: LmsConnection, courseId: string): Promise<LmsAssignment[]>;
}
