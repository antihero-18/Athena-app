import { Department, Role } from '../types/academic';

export interface ParsedCsvResult<T> {
  validRows: T[];
  errors: { rowNumber: number; message: string; raw: string }[];
  totalRows: number;
}

export interface BulkUserImportRow {
  name: string;
  email: string;
  department: Department;
  role: Role;
}

export type ParsedUserRow = BulkUserImportRow;

export interface BulkCourseImportRow {
  code: string;
  title: string;
  department: Department;
  credits: number;
  maxSeats: number;
  lecturerEmail: string;
  lecturerEmailOrId?: string;
}

export type ParsedCourseRow = BulkCourseImportRow;

const VALID_DEPARTMENTS: Department[] = [
  'Computer Science',
  'Economics',
  'Engineering',
  'Design',
];

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function parseUsersCsv(csvText: string): ParsedCsvResult<BulkUserImportRow> {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return { validRows: [], errors: [{ rowNumber: 1, message: 'CSV file is empty.', raw: '' }], totalRows: 0 };
  }

  const header = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const startIdx = header.includes('email') ? 1 : 0;

  const validRows: BulkUserImportRow[] = [];
  const errors: { rowNumber: number; message: string; raw: string }[] = [];

  for (let i = startIdx; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    const rowNum = i + 1;
    if (cols.length < 3) {
      errors.push({ rowNumber: rowNum, message: 'Expected columns: name, email, department', raw: lines[i] });
      continue;
    }

    const [name, email, deptRaw] = cols;
    if (!name || name.length < 2) {
      errors.push({ rowNumber: rowNum, message: 'Name must be at least 2 characters.', raw: lines[i] });
      continue;
    }
    const lowerEmail = email.toLowerCase();
    if (!lowerEmail.includes('@') || !lowerEmail.includes('.')) {
      errors.push({ rowNumber: rowNum, message: `Invalid email address "${email}".`, raw: lines[i] });
      continue;
    }

    const role: Role | null = lowerEmail.includes('@admin')
      ? 'admin'
      : lowerEmail.includes('@lecturer')
      ? 'lecturer'
      : lowerEmail.includes('@student')
      ? 'student'
      : null;
    if (!role) {
      errors.push({
        rowNumber: rowNum,
        message: 'Email must include @student, @lecturer, or @admin.',
        raw: lines[i],
      });
      continue;
    }

    const matchedDept = VALID_DEPARTMENTS.find(
      (d) => d.toLowerCase() === deptRaw.toLowerCase()
    );
    if (!matchedDept) {
      errors.push({
        rowNumber: rowNum,
        message: `Unknown department "${deptRaw}". Allowed: ${VALID_DEPARTMENTS.join(', ')}`,
        raw: lines[i],
      });
      continue;
    }

    validRows.push({ name, email: lowerEmail, department: matchedDept, role });
  }

  return { validRows, errors, totalRows: lines.length - startIdx };
}

export function parseCoursesCsv(csvText: string): ParsedCsvResult<BulkCourseImportRow> {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return { validRows: [], errors: [{ rowNumber: 1, message: 'CSV file is empty.', raw: '' }], totalRows: 0 };
  }

  const header = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const startIdx = header.includes('code') ? 1 : 0;

  const validRows: BulkCourseImportRow[] = [];
  const errors: { rowNumber: number; message: string; raw: string }[] = [];

  for (let i = startIdx; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    const rowNum = i + 1;
    if (cols.length < 5) {
      errors.push({
        rowNumber: rowNum,
        message: 'Expected columns: code, title, department, credits, maxSeats[, lecturerEmail]',
        raw: lines[i],
      });
      continue;
    }

    const [codeRaw, title, deptRaw, creditsRaw, seatsRaw, lecturerEmail = ''] = cols;
    const code = codeRaw.toUpperCase();
    const credits = Number(creditsRaw);
    const maxSeats = Number(seatsRaw);

    if (!code || code.length < 3) {
      errors.push({ rowNumber: rowNum, message: 'Course code is invalid.', raw: lines[i] });
      continue;
    }
    if (!title || title.length < 3) {
      errors.push({ rowNumber: rowNum, message: 'Course title is too short.', raw: lines[i] });
      continue;
    }
    const matchedDept = VALID_DEPARTMENTS.find(
      (d) => d.toLowerCase() === deptRaw.toLowerCase()
    );
    if (!matchedDept) {
      errors.push({ rowNumber: rowNum, message: `Invalid department "${deptRaw}".`, raw: lines[i] });
      continue;
    }
    if (!Number.isFinite(credits) || credits < 1 || credits > 12) {
      errors.push({ rowNumber: rowNum, message: 'Credits must be between 1 and 12.', raw: lines[i] });
      continue;
    }
    if (!Number.isFinite(maxSeats) || maxSeats < 1 || maxSeats > 500) {
      errors.push({ rowNumber: rowNum, message: 'maxSeats must be between 1 and 500.', raw: lines[i] });
      continue;
    }

    validRows.push({
      code,
      title,
      department: matchedDept,
      credits: Math.round(credits),
      maxSeats: Math.round(maxSeats),
      lecturerEmail: lecturerEmail.trim().toLowerCase(),
    });
  }

  return { validRows, errors, totalRows: lines.length - startIdx };
}
