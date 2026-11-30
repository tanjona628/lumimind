import { DOCUMENT } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map, Observable, switchMap, tap } from 'rxjs';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

import { ApiService, GlobalContentExportRow } from '../../../services/api/api.services';

const GLOBAL_TEMPLATE_URL = 'export/export%20globale.xlsx';
const GLOBAL_TEMPLATE_PATH = 'xl/worksheets/sheet1.xml';
const GLOBAL_TEMPLATE_TABLE_PATH = 'xl/tables/table1.xml';
const COLUMNS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K'];

export function buildGlobalContentWorkbook(
  template: Uint8Array,
  rows: GlobalContentExportRow[],
): Uint8Array {
  const files = unzipSync(template);
  const worksheet = files[GLOBAL_TEMPLATE_PATH];
  if (!worksheet) {
    throw new Error('Le modèle global ne contient pas sa feuille de données.');
  }

  const xml = strFromU8(worksheet);
  const sheetData = xml.match(/<sheetData\b[^>]*>[\s\S]*?<\/sheetData>/);
  const headerRow = sheetData?.[0].match(
    /<row\b(?=[^>]*\br="1")[^>]*>[\s\S]*?<\/row>/,
  )?.[0];
  if (!sheetData || !headerRow) {
    throw new Error('La structure du modèle global est invalide.');
  }

  const dataRows = rows.map((row, index) => {
    const rowNumber = index + 2;
    const values: Array<string | number> = [
      row.course_name,
      row.quiz_name,
      row.process,
      formatExportDate(row.created_at),
      row.author,
      row.question_count,
      row.learner_count,
      row.max_grade,
      row.min_grade,
      row.average_grade,
      row.max_learner_grade,
    ];
    const cells = values
      .map((value, columnIndex) => createCell(COLUMNS[columnIndex], rowNumber, value))
      .join('');
    return `<row r="${rowNumber}">${cells}</row>`;
  });
  const replacement = `<sheetData>${headerRow}${dataRows.join('')}</sheetData>`;
  const updatedXml = xml
    .replace(sheetData[0], replacement)
    .replace(
      /<dimension\b[^>]*\bref="[^"]+"[^>]*\/>/,
      `<dimension ref="A1:K${Math.max(2, rows.length + 1)}"/>`,
    );
  files[GLOBAL_TEMPLATE_PATH] = strToU8(updatedXml);

  const table = files[GLOBAL_TEMPLATE_TABLE_PATH];
  if (table) {
    const tableXml = strFromU8(table);
    const tableRange = `A1:K${Math.max(2, rows.length + 1)}`;
    files[GLOBAL_TEMPLATE_TABLE_PATH] = strToU8(
      tableXml.replace(/ref="A1:K\d+"/g, `ref="${tableRange}"`),
    );
  }

  return zipSync(files, { level: 6 });
}

function createCell(
  column: string,
  row: number,
  value: string | number,
): string {
  const reference = `${column}${row}`;
  if (typeof value === 'number' && Number.isFinite(value)) {
    return `<c r="${reference}" t="n"><v>${value}</v></c>`;
  }

  const text = value === '' ? '' : escapeXml(String(value));
  return `<c r="${reference}" t="inlineStr"><is><t xml:space="preserve">${text}</t></is></c>`;
}

function formatExportDate(value: string): string {
  const date = value.slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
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
export class GlobalContentExportService {
  private readonly document = inject(DOCUMENT);

  constructor(
    private readonly api: ApiService,
    private readonly http: HttpClient,
  ) {}

  export(): Observable<void> {
    const templateUrl = new URL(GLOBAL_TEMPLATE_URL, this.document.baseURI).toString();
    return this.api.getGlobalContentExport().pipe(
      switchMap((rows) =>
        this.http
          .get(templateUrl, { responseType: 'arraybuffer' })
          .pipe(
          map((template) => buildGlobalContentWorkbook(new Uint8Array(template), rows)),
          ),
      ),
      tap((workbook) => this.download(workbook)),
      map(() => undefined),
    );
  }

  private download(workbook: Uint8Array): void {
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
    const link = this.document.createElement('a');
    link.href = objectUrl;
    link.download = 'export globale.xlsx';
    this.document.body.appendChild(link);
    link.click();
    link.remove();
    browser.setTimeout(() => browser.URL.revokeObjectURL(objectUrl), 0);
  }
}
