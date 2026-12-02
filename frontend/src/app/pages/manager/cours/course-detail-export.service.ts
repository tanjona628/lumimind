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

const DETAIL_TEMPLATE_URL = 'export/export_test.xlsx';
const DETAIL_SHEET_PATH = 'xl/worksheets/sheet1.xml';
const CONTROL_SHEET_PATH = 'xl/worksheets/sheet2.xml';
const DASHBOARD_SHEET_PATH = 'xl/worksheets/sheet3.xml';
const DETAIL_TABLE_PATH = 'xl/tables/table1.xml';
const CONTROL_TABLE_PATH = 'xl/tables/table2.xml';
const DETAIL_COLUMNS = [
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
const CONTROL_COLUMNS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M'];
const D2 = 2 / Math.sqrt(Math.PI);
const CONTROL_CHART_MAXIMUM = 30;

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

interface ControlStatistics {
  normalizedGrades: number[];
  scale: number;
  average: number;
  standardDeviation: number;
  movingRanges: number[];
  averageMovingRange: number;
  estimatedSigma: number;
  upperLimit: number;
  lowerLimit: number;
  actionCounts: [number, number, number];
  successRate: number;
}

export function buildDetailedWorkbook(
  template: Uint8Array,
  rows: DetailedExportRow[],
  courseTitle = rows[0]?.course ?? '',
): Uint8Array {
  const files = unzipSync(template);
  const detailWorksheet = requireFile(files, DETAIL_SHEET_PATH);
  const controlWorksheet = requireFile(files, CONTROL_SHEET_PATH);
  const dashboardWorksheet = requireFile(files, DASHBOARD_SHEET_PATH);
  const detailTable = requireFile(files, DETAIL_TABLE_PATH);
  const controlTable = requireFile(files, CONTROL_TABLE_PATH);
  const statistics = calculateControlStatistics(rows);
  const detailLastRow = rows.length + 1;
  const controlLastRow = Math.max(5, rows.length + 4);

  files[DETAIL_SHEET_PATH] = strToU8(
    writeDetailedRows(strFromU8(detailWorksheet), rows),
  );
  files[CONTROL_SHEET_PATH] = strToU8(
    writeControlSheet(
      strFromU8(controlWorksheet),
      rows,
      statistics,
      courseTitle,
      controlLastRow,
    ),
  );
  files[DASHBOARD_SHEET_PATH] = strToU8(
    writeDashboardSheet(
      strFromU8(dashboardWorksheet),
      rows,
      statistics,
      courseTitle,
      controlLastRow,
    ),
  );
  files[DETAIL_TABLE_PATH] = strToU8(
    updateTableRange(strFromU8(detailTable), `A1:U${detailLastRow}`, true),
  );
  files[CONTROL_TABLE_PATH] = strToU8(
    updateTableRange(
      strFromU8(controlTable),
      `A4:M${controlLastRow}`,
      true,
    ),
  );

  for (const [path, content] of Object.entries(files)) {
    if (/^xl\/charts\/chart\d+\.xml$/.test(path)) {
      const chartXml = strFromU8(content).replace(
          /(\$[A-Z]+\$5:\$[A-Z]+\$)25\b/g,
          `$1${controlLastRow}`,
        );
      files[path] = strToU8(
        setChartValueAxisMaximum(chartXml, CONTROL_CHART_MAXIMUM),
      );
    }
  }
  files['xl/workbook.xml'] = strToU8(
    enableFullCalculation(strFromU8(requireFile(files, 'xl/workbook.xml'))),
  );

  return zipSync(files, { level: 6 });
}

function writeDetailedRows(xml: string, rows: DetailedExportRow[]): string {
  const data = getSheetData(xml);
  const header = findRow(data, 1);
  const styleRow = findRow(data, 2);
  if (!header || !styleRow) {
    throw new Error('La structure du tableau détaillé du modèle est invalide.');
  }
  const styles = getRowStyles(styleRow, 2, DETAIL_COLUMNS);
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
      .map((value, index) =>
        createCell(
          DETAIL_COLUMNS[index],
          rowNumber,
          value,
          styles.get(DETAIL_COLUMNS[index]),
        ),
      )
      .join('');
    return `<row r="${rowNumber}" spans="1:21">${cells}</row>`;
  });
  const lastRow = Math.max(1, rows.length + 1);
  return setDimension(
    replaceSheetData(xml, [header, ...dataRows]),
    `A1:U${lastRow}`,
  );
}

function writeControlSheet(
  xml: string,
  rows: DetailedExportRow[],
  statistics: ControlStatistics,
  courseTitle: string,
  lastRow: number,
): string {
  const data = getSheetData(xml);
  const headerRow = findRow(data, 5);
  const alternateRow = findRow(data, 6);
  if (!headerRow || !alternateRow) {
    throw new Error('La structure de la carte de contrôle du modèle est invalide.');
  }

  const headerStyles = getRowStyles(headerRow, 5, CONTROL_COLUMNS);
  const alternateStyles = getRowStyles(alternateRow, 6, CONTROL_COLUMNS);
  const generatedRows = new Map<number, string>();

  for (let index = 0; index < Math.max(1, rows.length); index++) {
    const rowNumber = index + 5;
    const row = rows[index];
    const styles = rowNumber % 2 === 1 ? headerStyles : alternateStyles;
    const normalizedGrade = statistics.normalizedGrades[index];
    const previousGrade = statistics.normalizedGrades[index - 1];
    const cells = row
      ? createControlDataCells(
          rowNumber,
          index,
          row,
          styles,
          statistics,
          normalizedGrade,
          previousGrade,
        )
      : CONTROL_COLUMNS.map((column) =>
          createCell(column, rowNumber, '', styles.get(column)),
        ).join('');
    generatedRows.set(rowNumber, `<row r="${rowNumber}">${cells}</row>`);
  }

  let updated = replaceSheetDataRows(xml, generatedRows, Math.max(25, lastRow));
  const heading = `CARTE DE CONTRÔLE — ÉVALUATION QCM - ${courseTitle || 'Cours'}`;
  updated = replaceWorksheetCell(
    updated,
    'A1',
    createCell('A', 1, heading, getCellStyle(findRow(data, 1) ?? '', 'A1')),
  );

  const end = Math.max(5, rows.length + 4);
  const countFormula = `COUNTA(A5:A${end})`;
  updated = setFormulaCell(updated, 'P4', countFormula, rows.length);
  updated = setFormulaCell(updated, 'P5', "'Tableau de bord'!$U$22", statistics.average);
  updated = replaceWorksheetCell(
    updated,
    'P6',
    createCell('P', 6, statistics.standardDeviation, getCellStyle(findRow(data, 6) ?? '', 'P6')),
  );
  updated = replaceWorksheetCell(
    updated,
    'P7',
    createCell('P', 7, statistics.successRate, getCellStyle(findRow(data, 7) ?? '', 'P7')),
  );
  const lowerLimit = formatNumber(statistics.lowerLimit);
  const upperLimit = formatNumber(statistics.upperLimit);
  updated = setFormulaCell(
    updated,
    'P12',
    '"Note ≤ "&ROUND($Q$12,2)',
    `Note ≤ ${lowerLimit}`,
  );
  updated = setFormulaCell(
    updated,
    'P13',
    'ROUND($Q$12,2)&" < Note < "&ROUND($Q$14,2)',
    `${lowerLimit} < Note < ${upperLimit}`,
  );
  updated = setFormulaCell(
    updated,
    'P14',
    '"Note ≥ "&ROUND($Q$14,2)',
    `Note ≥ ${upperLimit}`,
  );
  updated = setFormulaCell(
    updated,
    'Q12',
    "'Tableau de bord'!$U$29",
    statistics.lowerLimit,
  );
  updated = setFormulaCell(
    updated,
    'Q13',
    "'Tableau de bord'!$U$22",
    statistics.average,
  );
  updated = setFormulaCell(
    updated,
    'Q14',
    "'Tableau de bord'!$U$28",
    statistics.upperLimit,
  );

  for (let index = 0; index < 3; index++) {
    const actionRow = index + 5;
    updated = setFormulaCell(
      updated,
      `S${actionRow}`,
      `COUNTIF($M$5:$M$${end},R${actionRow})`,
      statistics.actionCounts[index],
    );
    updated = setFormulaCell(
      updated,
      `T${actionRow}`,
      `IFERROR(S${actionRow}/SUM($S$5:$S$7),0)`,
      rows.length ? statistics.actionCounts[index] / rows.length : 0,
    );
  }
  updated = setFormulaCell(updated, 'S8', 'SUM(S5:S7)', rows.length);
  updated = setFormulaCell(updated, 'T8', 'SUM(T5:T7)', rows.length ? 1 : 0);

  return setDimension(updated, `A1:U${Math.max(35, lastRow)}`);
}

function createControlDataCells(
  rowNumber: number,
  index: number,
  row: DetailedExportRow,
  styles: Map<string, string>,
  statistics: ControlStatistics,
  normalizedGrade: number,
  previousGrade: number | undefined,
): string {
  const detailRow = index + 2;
  const maximum = row.maxGrade > 0 ? row.maxGrade : statistics.scale;
  const action =
    normalizedGrade <= statistics.lowerLimit
      ? 'Action N°01'
      : normalizedGrade >= statistics.upperLimit
        ? 'Action N°03'
        : 'Action N°02';
  const values = [
    createFormulaCell('A', rowNumber, `'Extraction détaillée'!D${detailRow}`, row.learnerId, styles.get('A')),
    createFormulaCell('B', rowNumber, `'Extraction détaillée'!E${detailRow}`, row.learnerName, styles.get('B')),
    createFormulaCell('C', rowNumber, `'Extraction détaillée'!J${detailRow}`, row.maxGrade, styles.get('C')),
    createFormulaCell('D', rowNumber, `'Extraction détaillée'!K${detailRow}`, row.grade, styles.get('D')),
    createFormulaCell('E', rowNumber, "'Tableau de bord'!$U$22", statistics.average, styles.get('E')),
    createFormulaCell('F', rowNumber, "'Tableau de bord'!$U$28", statistics.upperLimit, styles.get('F')),
    createFormulaCell('G', rowNumber, "'Tableau de bord'!$U$29", statistics.lowerLimit, styles.get('G')),
    createFormulaCell(
      'H',
      rowNumber,
      `IF(OR(C${rowNumber}=0,D${rowNumber}/C${rowNumber}*${statistics.scale}>F${rowNumber},D${rowNumber}/C${rowNumber}*${statistics.scale}<G${rowNumber}),"Hors contrôle (Règle 1)","Sous contrôle")`,
      normalizedGrade > statistics.upperLimit || normalizedGrade < statistics.lowerLimit
        ? 'Hors contrôle (Règle 1)'
        : 'Sous contrôle',
      styles.get('H'),
    ),
    previousGrade === undefined
      ? createCell('I', rowNumber, '', styles.get('I'))
      : createFormulaCell(
          'I',
          rowNumber,
          `ABS(D${rowNumber}/C${rowNumber}*${statistics.scale}-D${rowNumber - 1}/C${rowNumber - 1}*${statistics.scale})`,
          Math.abs(normalizedGrade - previousGrade),
          styles.get('I'),
        ),
    createFormulaCell('J', rowNumber, `G${rowNumber}`, statistics.lowerLimit, styles.get('J')),
    createFormulaCell(
      'K',
      rowNumber,
      `F${rowNumber}-G${rowNumber}`,
      statistics.upperLimit - statistics.lowerLimit,
      styles.get('K'),
    ),
    createFormulaCell(
      'L',
      rowNumber,
      `MAX(0,${CONTROL_CHART_MAXIMUM}-Tbl_CartedeControle[[#This Row],[LSC  (+3σ)]])`,
      Math.max(0, CONTROL_CHART_MAXIMUM - statistics.upperLimit),
      styles.get('L'),
    ),
    createFormulaCell(
      'M',
      rowNumber,
      `IF(D${rowNumber}/C${rowNumber}*${statistics.scale}<=$Q$12,$O$12,IF(D${rowNumber}/C${rowNumber}*${statistics.scale}>=$Q$14,$O$14,$O$13))`,
      action,
      styles.get('M'),
    ),
  ];
  return values.join('');
}

function writeDashboardSheet(
  xml: string,
  rows: DetailedExportRow[],
  statistics: ControlStatistics,
  courseTitle: string,
  lastRow: number,
): string {
  const range = `5:${Math.max(5, rows.length + 4)}`;
  let updated = setFormulaCell(
    xml,
    'B1',
    "'Carte de Contrôle'!A1",
    `CARTE DE CONTRÔLE — ÉVALUATION QCM - ${courseTitle || 'Cours'}`,
  );
  const cells: Array<[string, string, string | number]> = [
    ['U20', `COUNTA('Carte de Contrôle'!A${range})`, rows.length],
    [
      'U21',
      `IFERROR(AVERAGE('Carte de Contrôle'!C${range}),0)`,
      rows.length
        ? rows.reduce((total, row) => total + row.maxGrade, 0) / rows.length
        : 0,
    ],
    [
      'U22',
      `IFERROR(SUMPRODUCT('Carte de Contrôle'!D${range}/'Carte de Contrôle'!C${range})*${statistics.scale}/COUNTA('Carte de Contrôle'!A${range}),0)`,
      statistics.average,
    ],
    ['U23', '', statistics.normalizedGrades.length ? Math.min(...statistics.normalizedGrades) : 0],
    ['U24', '', statistics.normalizedGrades.length ? Math.max(...statistics.normalizedGrades) : 0],
    [
      'U25',
      `IFERROR(AVERAGE('Carte de Contrôle'!I6:I${Math.max(6, rows.length + 4)}),0)`,
      statistics.averageMovingRange,
    ],
    ['U26', '2/SQRT(PI())', D2],
    ['U27', 'IFERROR(U25/U26,0)', statistics.estimatedSigma],
    ['U28', 'U22+3*U27', statistics.upperLimit],
    ['U29', 'U22-3*U27', statistics.lowerLimit],
  ];

  for (const [reference, formula, value] of cells) {
    updated = formula
      ? setFormulaCell(updated, reference, formula, value)
      : replaceWorksheetCell(
          updated,
          reference,
          createCell(
            referenceColumn(reference),
            referenceRow(reference),
            value,
            getCellStyle(findRow(getSheetData(updated), referenceRow(reference)) ?? '', reference),
          ),
        );
  }
  return setDimension(updated, `A1:U${Math.max(35, lastRow)}`);
}

function calculateControlStatistics(rows: DetailedExportRow[]): ControlStatistics {
  const scale = Math.max(0, ...rows.map((row) => row.maxGrade)) || 10;
  const normalizedGrades = rows.map((row) =>
    row.maxGrade > 0 ? (row.grade / row.maxGrade) * scale : 0,
  );
  const average = mean(normalizedGrades);
  const variance =
    normalizedGrades.length > 1
      ? normalizedGrades.reduce((total, value) => total + (value - average) ** 2, 0) /
        (normalizedGrades.length - 1)
      : 0;
  const standardDeviation = Math.sqrt(variance);
  const movingRanges = normalizedGrades.slice(1).map((value, index) =>
    Math.abs(value - normalizedGrades[index]),
  );
  const averageMovingRange = mean(movingRanges);
  const estimatedSigma = averageMovingRange / D2;
  const upperLimit = average + 3 * estimatedSigma;
  const lowerLimit = average - 3 * estimatedSigma;
  const actionCounts: [number, number, number] = [0, 0, 0];

  for (const grade of normalizedGrades) {
    if (grade <= lowerLimit) actionCounts[0]++;
    else if (grade >= upperLimit) actionCounts[2]++;
    else actionCounts[1]++;
  }

  return {
    normalizedGrades,
    scale,
    average,
    standardDeviation,
    movingRanges,
    averageMovingRange,
    estimatedSigma,
    upperLimit,
    lowerLimit,
    actionCounts,
    successRate: rows.length
      ? normalizedGrades.filter((grade) => grade >= scale * 0.7).length / rows.length
      : 0,
  };
}

function mean(values: number[]): number {
  return values.length
    ? values.reduce((total, value) => total + value, 0) / values.length
    : 0;
}

function replaceSheetData(xml: string, rows: string[]): string {
  const match = xml.match(/<sheetData\b[^>]*>[\s\S]*?<\/sheetData>/);
  if (!match) throw new Error('Le modèle Excel ne contient pas de zone de données.');
  const opening = match[0].match(/^<sheetData\b[^>]*>/)?.[0];
  if (!opening) throw new Error('La zone de données Excel est invalide.');
  return xml.replace(match[0], `${opening}${rows.join('')}</sheetData>`);
}

function replaceSheetDataRows(
  xml: string,
  generatedRows: Map<number, string>,
  clearThrough: number,
): string {
  const match = xml.match(/<sheetData\b[^>]*>[\s\S]*?<\/sheetData>/);
  if (!match) throw new Error('Le modèle Excel ne contient pas de zone de données.');
  const opening = match[0].match(/^<sheetData\b[^>]*>/)?.[0];
  if (!opening) throw new Error('La zone de données Excel est invalide.');

  const originalRows = match[0].match(/<row\b[^>]*>[\s\S]*?<\/row>/g) ?? [];
  const rowsByNumber = new Map(
    originalRows.map((row) => [getRowNumber(row), row] as const),
  );
  for (let rowNumber = 5; rowNumber <= clearThrough; rowNumber++) {
    const generated = generatedRows.get(rowNumber);
    const original = rowsByNumber.get(rowNumber);
    if (generated) {
      rowsByNumber.set(
        rowNumber,
        original ? mergeGeneratedControlCells(original, generated) : generated,
      );
    } else if (original) {
      rowsByNumber.set(rowNumber, mergeGeneratedControlCells(original, ''));
    }
  }

  const orderedRows = Array.from(rowsByNumber.entries())
    .sort(([left], [right]) => left - right)
    .map(([, row]) => row);
  return xml.replace(match[0], `${opening}${orderedRows.join('')}</sheetData>`);
}

function mergeGeneratedControlCells(original: string, generated: string): string {
  const generatedCells = generated.match(/<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g)?.join('') ?? '';
  const withoutTableCells = original.replace(
    /<c\b(?=[^>]*\br="(?:A|B|C|D|E|F|G|H|I|J|K|L|M)\d+")[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g,
    '',
  );
  const opening = withoutTableCells.match(/^<row\b[^>]*>/)?.[0];
  if (!opening) return generated;
  return `${opening}${generatedCells}${withoutTableCells.slice(opening.length).replace(/<\/row>$/, '')}</row>`;
}

function getSheetData(xml: string): string {
  const match = xml.match(/<sheetData\b[^>]*>([\s\S]*?)<\/sheetData>/);
  if (!match) throw new Error('Le modèle Excel ne contient pas de zone de données.');
  return match[1];
}

function findRow(data: string, rowNumber: number): string | undefined {
  return data.match(
    new RegExp(`<row\\b(?=[^>]*\\br="${rowNumber}")[^>]*>[\\s\\S]*?<\\/row>`),
  )?.[0];
}

function getRowNumber(row: string): number {
  const number = row.match(/\br="(\d+)"/)?.[1];
  if (!number) throw new Error('Une ligne du modèle Excel ne possède pas de numéro.');
  return Number(number);
}

function getRowStyles(
  row: string,
  rowNumber: number,
  columns: string[],
): Map<string, string> {
  const styles = new Map<string, string>();
  for (const column of columns) {
    const cell = new RegExp(
      `<c\\b(?=[^>]*\\br="${column}${rowNumber}")[^>]*>`,
    ).exec(row);
    const style = cell?.[0].match(/\bs="([^"]+)"/)?.[1];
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

function createFormulaCell(
  column: string,
  row: number,
  formula: string,
  cachedValue: string | number,
  style?: string,
): string {
  const reference = `${column}${row}`;
  const styleAttribute = style ? ` s="${style}"` : '';
  if (typeof cachedValue === 'number' && Number.isFinite(cachedValue)) {
    return `<c r="${reference}"${styleAttribute}><f>${escapeXml(formula)}</f><v>${cachedValue}</v></c>`;
  }
  return `<c r="${reference}"${styleAttribute} t="str"><f>${escapeXml(formula)}</f><v>${escapeXml(String(cachedValue))}</v></c>`;
}

function replaceWorksheetCell(xml: string, reference: string, newCell: string): string {
  const rowNumber = referenceRow(reference);
  const row = findRow(getSheetData(xml), rowNumber);
  if (!row) throw new Error(`La cellule ${reference} est absente du modèle Excel.`);
  const cellPattern = new RegExp(
    `<c\\b(?=[^>]*\\br="${reference}")[^>]*?(?:\\/>|>[\\s\\S]*?<\\/c>)`,
  );
  if (!cellPattern.test(row)) {
    throw new Error(`La cellule ${reference} est absente du modèle Excel.`);
  }
  const updatedRow = row.replace(cellPattern, newCell);
  return xml.replace(row, updatedRow);
}

function setFormulaCell(
  xml: string,
  reference: string,
  formula: string,
  cachedValue: string | number,
): string {
  const row = findRow(getSheetData(xml), referenceRow(reference));
  if (!row) throw new Error(`La cellule ${reference} est absente du modèle Excel.`);
  return replaceWorksheetCell(
    xml,
    reference,
    createFormulaCell(
      referenceColumn(reference),
      referenceRow(reference),
      formula,
      cachedValue,
      getCellStyle(row, reference),
    ),
  );
}

function getCellStyle(row: string, reference: string): string | undefined {
  const cell = new RegExp(
    `<c\\b(?=[^>]*\\br="${reference}")[^>]*(?:\\/>|>)`,
  ).exec(row)?.[0];
  return cell?.match(/\bs="([^"]+)"/)?.[1];
}

function referenceColumn(reference: string): string {
  return reference.match(/^[A-Z]+/)?.[0] ?? '';
}

function referenceRow(reference: string): number {
  return Number(reference.match(/\d+$/)?.[0] ?? 0);
}

function setDimension(xml: string, reference: string): string {
  return xml.replace(
    /<dimension\b[^>]*\/>/,
    `<dimension ref="${reference}"/>`,
  );
}

function updateTableRange(xml: string, range: string, removeFormulas: boolean): string {
  let updated = xml.replace(
    /(<table\b[^>]*\bref=")[^"]+(")/,
    `$1${range}$2`,
  );
  updated = updated.replace(
    /(<autoFilter\b[^>]*\bref=")[^"]+(")/,
    `$1${range}$2`,
  );
  if (removeFormulas) {
    updated = updated.replace(
      /<calculatedColumnFormula>[\s\S]*?<\/calculatedColumnFormula>/g,
      '',
    );
  }
  return updated;
}

function enableFullCalculation(xml: string): string {
  const calcPr = xml.match(/<calcPr\b[^>]*\/>/)?.[0];
  if (!calcPr) {
    return xml.replace(
      /<\/workbook>/,
      '<calcPr calcMode="auto" fullCalcOnLoad="1" forceFullCalc="1"/></workbook>',
    );
  }
  const updated = calcPr
    .replace(/\sfullCalcOnLoad="[^"]*"/, '')
    .replace(/\sforceFullCalc="[^"]*"/, '')
    .replace(/\scalcMode="[^"]*"/, '');
  const enabled = updated.replace(
    /\/>$/,
    ' calcMode="auto" fullCalcOnLoad="1" forceFullCalc="1"/>',
  );
  return xml.replace(calcPr, enabled);
}

function formatNumber(value: number): string {
  return Number.isInteger(value)
    ? String(value)
    : value.toLocaleString('fr-FR', { maximumFractionDigits: 2 });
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
  return [hours, minutes, remainingSeconds]
    .map((part) => String(part).padStart(2, '0'))
    .join(':');
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function setChartValueAxisMaximum(xml: string, maximum: number): string {
  return xml.replace(/<c:valAx\b[\s\S]*?<\/c:valAx>/g, (axis) => {
    const scaling = axis.match(/<c:scaling\b[^>]*>[\s\S]*?<\/c:scaling>/);
    if (!scaling) {
      throw new Error('Un axe du graphique de contrôle ne contient pas son échelle.');
    }

    const maxElement = /<c:max\b[^>]*\/>/;
    const updatedScaling = maxElement.test(scaling[0])
      ? scaling[0].replace(maxElement, `<c:max val="${maximum}"/>`)
      : scaling[0].replace(
          '</c:scaling>',
          `<c:max val="${maximum}"/></c:scaling>`,
        );
    return axis.replace(scaling[0], updatedScaling);
  });
}

function requireFile(files: Record<string, Uint8Array>, path: string): Uint8Array {
  const file = files[path];
  if (!file) throw new Error(`Le modèle d'export détaillé est incomplet (${path}).`);
  return file;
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
              buildDetailedWorkbook(new Uint8Array(template), rows, course.titre),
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
    return groups.flatMap(({ quiz, title, participants }) => {
      const maxGrade = Number(quiz?.settings?.maxScore ?? 20);
      return participants.map((participant) => ({
        course: course.titre,
        quiz: title,
        process: course.processusLabel,
        learnerId: participant.matricule,
        learnerName: participant.nom_complet,
        startedAt: participant.demarree_le ?? '',
        submittedAt: participant.soumise_le ?? '',
        elapsedSeconds: participant.temps_utilise_secondes ?? null,
        status: 'Terminé',
        maxGrade,
        grade: participant.note_sur_20,
        questionResults: participant.questions.map((question) =>
          question.reussie ? 1 : 0,
        ),
      }));
    });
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
