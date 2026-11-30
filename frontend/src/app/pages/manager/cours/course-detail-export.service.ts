import { DOCUMENT } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { forkJoin, map, Observable, of, switchMap, tap } from 'rxjs';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

import {
  ApiService,
  CourseQuizTrackingParticipant,
  Quiz,
} from '../../../services/api/api.services';
import { CoursCatalogue } from './cours-catalogue.facade';

const DETAIL_TEMPLATE_URL = 'export/export%20d%C3%A9taill%C3%A9.xlsx';
const DETAIL_SHEET_PATH = 'xl/worksheets/sheet1.xml';
const DETAIL_TABLE_PATH = 'xl/tables/table1.xml';
const COLUMNS = [
  'A',
  'B',
  'C',
  'D',
  'E',
  'F',
  'G',
  'H',
  'I',
  'J',
  'K',
  'L',
  'M',
  'N',
  'O',
  'P',
  'Q',
  'R',
  'S',
  'T',
  'U',
];

interface DetailedExportRow {
  course: string;
  quiz: string;
  process: string;
  learnerId: string;
  learnerName: string;
  startedAt: string;
  submittedAt: string;
  elapsedSeconds: number | null;
  status: string;
  maxGrade: number;
  grade: number;
  questionResults: number[];
}

export function buildDetailedWorkbook(
  template: Uint8Array,
  rows: DetailedExportRow[],
): Uint8Array {
  const files = unzipSync(template);
  const worksheet = files[DETAIL_SHEET_PATH];
  if (!worksheet) {
    throw new Error('Le modèle détaillé ne contient pas sa feuille d’extraction.');
  }

  const xml = strFromU8(worksheet);
  const sheetData = xml.match(/<sheetData\b[^>]*>[\s\S]*?<\/sheetData>/);
  const headerRow = sheetData?.[0].match(
    /<row\b(?=[^>]*\br="1")[^>]*>[\s\S]*?<\/row>/,
  )?.[0];
  const templateRow = sheetData?.[0].match(
    /<row\b(?=[^>]*\br="2")[^>]*>[\s\S]*?<\/row>/,
  )?.[0];
  if (!sheetData || !headerRow || !templateRow) {
    throw new Error('La structure du modèle détaillé est invalide.');
  }
  const styles = getRowStyles(templateRow);
  const dataRows = rows.map((row, index) => {
    const rowNumber = index + 2;
    const values: Array<string | number> = [
      row.course,
      row.quiz,
      row.process,
      row.learnerId,
      row.learnerName,
      formatDateTime(row.startedAt),
      formatDateTime(row.submittedAt),
      formatElapsedTime(row.elapsedSeconds),
      row.status,
      row.maxGrade,
      row.grade,
      ...Array.from({ length: 10 }, (_, questionIndex) =>
        row.questionResults[questionIndex] ?? '',
      ),
    ];
    const cells = values
      .map((value, columnIndex) =>
        createCell(COLUMNS[columnIndex], rowNumber, value, styles.get(COLUMNS[columnIndex])),
      )
      .join('');
    return `<row r="${rowNumber}">${cells}</row>`;
  });
  const replacement = `<sheetData>${headerRow}${dataRows.join('')}</sheetData>`;
  const updatedXml = xml
    .replace(sheetData[0], replacement)
    .replace(
      /<dimension\b[^>]*\bref="[^"]+"[^>]*\/>/,
      `<dimension ref="A1:U${Math.max(1, rows.length + 1)}"/>`,
    );
  files[DETAIL_SHEET_PATH] = strToU8(updatedXml);

  const table = files[DETAIL_TABLE_PATH];
  if (table) {
    const tableRange = `A1:U${Math.max(22, rows.length + 1)}`;
    const tableXml = strFromU8(table);
    files[DETAIL_TABLE_PATH] = strToU8(
      tableXml
        .replace(/ref="A1:U\d+"/g, `ref="${tableRange}"`)
        .replace(
          /<tableColumn\b(?=[^>]*\bname="Total note")[^>]*>[\s\S]*?<\/tableColumn>/,
          (column) =>
            column.replace(
              /<calculatedColumnFormula>[\s\S]*?<\/calculatedColumnFormula>/,
              '',
            ),
        ),
    );
  }

  return zipSync(files, { level: 6 });
}

function getRowStyles(row: string): Map<string, string> {
  const styles = new Map<string, string>();
  for (const column of COLUMNS) {
    const cell = new RegExp(
      `<c\\b(?=[^>]*\\br="${column}2")([^>]*)>`,
    ).exec(row);
    const style = cell?.[1].match(/\bs="([^"]+)"/)?.[1];
    if (style) styles.set(column, style);
  }
  return styles;
}

function createCell(
  column: string,
  row: number,
  value: string | number,
  style?: string,
): string {
  const reference = `${column}${row}`;
  const styleAttribute = style ? ` s="${style}"` : '';
  if (typeof value === 'number' && Number.isFinite(value)) {
    return `<c r="${reference}"${styleAttribute} t="n"><v>${value}</v></c>`;
  }
  const text = value === '' ? '' : escapeXml(String(value));
  return `<c r="${reference}"${styleAttribute} t="inlineStr"><is><t xml:space="preserve">${text}</t></is></c>`;
}

function formatDateTime(value: string): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatElapsedTime(seconds: number | null): string {
  if (seconds === null) return '';
  const safeSeconds = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const remainingSeconds = safeSeconds % 60;
  return [hours, minutes, remainingSeconds].map((part) => String(part).padStart(2, '0')).join(':');
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

@Injectable({ providedIn: 'root' })
export class CourseDetailExportService {
  private readonly document = inject(DOCUMENT);

  constructor(
    private readonly api: ApiService,
    private readonly http: HttpClient,
  ) {}

  export(course: CoursCatalogue): Observable<void> {
    const templateUrl = new URL(DETAIL_TEMPLATE_URL, this.document.baseURI).toString();
    return forkJoin({
      quizzes: this.api.getQuizzes(),
      tracking: this.api.getCourseQuizTracking(course.id),
    }).pipe(
      switchMap(({ quizzes, tracking }) => {
        const quizzesById = new Map(
          quizzes
            .filter(
              (quiz) =>
                quiz.cours_id === course.id && quiz.settings?.questionBank !== true,
            )
            .map((quiz) => [quiz.id, quiz]),
        );
        const requests = tracking
          .filter((row) => quizzesById.has(row.quiz_id))
          .map((row) =>
            this.api
              .getCourseQuizTrackingParticipants(course.id, row.quiz_id)
              .pipe(
                map((participants) => ({
                  quiz: quizzesById.get(row.quiz_id),
                  title: row.titre,
                  participants,
                })),
              ),
          );
        return (requests.length ? forkJoin(requests) : of([])).pipe(
          map((groups) => this.toExportRows(course, groups)),
        );
      }),
      switchMap((rows) =>
        this.http
          .get(templateUrl, { responseType: 'arraybuffer' })
          .pipe(
            map((template) =>
              buildDetailedWorkbook(new Uint8Array(template), rows),
            ),
          ),
      ),
      tap((workbook) => this.download(workbook, course.titre)),
      map(() => undefined),
    );
  }

  private toExportRows(
    course: CoursCatalogue,
    groups: Array<{
      quiz: Quiz | undefined;
      title: string;
      participants: CourseQuizTrackingParticipant[];
    }>,
  ): DetailedExportRow[] {
    return groups.flatMap(({ quiz, title, participants }) =>
      participants.map((participant) => ({
        course: course.titre,
        quiz: title,
        process: course.processusLabel,
        learnerId: participant.matricule,
        learnerName: participant.nom_complet,
        startedAt: participant.demarree_le ?? '',
        submittedAt: participant.soumise_le ?? '',
        elapsedSeconds: participant.temps_utilise_secondes ?? null,
        status: 'Terminé',
        maxGrade: Number(quiz?.settings?.maxScore ?? 20),
        grade: participant.note_sur_20,
        questionResults: participant.questions.map((question) =>
          question.reussie ? 1 : 0,
        ),
      })),
    );
  }

  private download(workbook: Uint8Array, courseTitle: string): void {
    const browser = this.document.defaultView;
    if (!browser) {
      throw new Error('Le téléchargement Excel est indisponible dans cet environnement.');
    }

    const blobData = new ArrayBuffer(workbook.byteLength);
    new Uint8Array(blobData).set(workbook);
    const objectUrl = browser.URL.createObjectURL(
      new Blob([blobData], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
    );
    const safeTitle = courseTitle.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim();
    const link = this.document.createElement('a');
    link.href = objectUrl;
    link.download = `export détaillé - ${safeTitle || 'cours'}.xlsx`;
    this.document.body.appendChild(link);
    link.click();
    link.remove();
    browser.setTimeout(() => browser.URL.revokeObjectURL(objectUrl), 0);
  }
}
