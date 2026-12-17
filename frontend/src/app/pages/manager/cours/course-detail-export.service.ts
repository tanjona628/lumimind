import { DOCUMENT } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { forkJoin, map, Observable, switchMap, tap } from 'rxjs';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

import {
  ApiService,
  CourseQuizPendingParticipant,
  CourseQuizTrackingParticipant,
  Quiz,
} from '../../../services/api/api.services';
import { CoursCatalogue } from './cours-catalogue.facade';

const DETAIL_TEMPLATE_URL = 'export/export_detaille.xlsx';
const DETAIL_SHEET_PATH = 'xl/worksheets/sheet1.xml';
const CONTROL_SHEET_PATH = 'xl/worksheets/sheet2.xml';
const DASHBOARD_SHEET_PATH = 'xl/worksheets/sheet3.xml';
const APPLICATION_SUMMARY_SHEET_PATH = 'xl/worksheets/sheet2.xml';
const APPLICATION_CONTROL_SHEET_PATH = 'xl/worksheets/sheet3.xml';
const APPLICATION_DATA_SHEET_PATH = 'xl/worksheets/sheet4.xml';
const DETAIL_TABLE_PATH = 'xl/tables/table1.xml';
const CONTROL_TABLE_PATH = 'xl/tables/table2.xml';
const APPLICATION_SUMMARY_TABLE_PATH = 'xl/tables/table2.xml';
const APPLICATION_DATA_TABLE_PATH = 'xl/tables/table4.xml';
const APPLICATION_DETAIL_COLUMNS = 'ABCDEFGHIJKLMNOPQRSTUV'.split('');
const DETAIL_COLUMNS = 'ABCDEFGHIJKLMNOPQRSTU'.split('');
const CONTROL_COLUMNS = 'ABCDEFGHIJKLM'.split('');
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
  passingScore?: number;
  grade: number;
  hasAttempt?: boolean;
  questionResults: number[];
  questionHeaders?: string[];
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
  quizTitle = rows[0]?.quiz ?? '',
): Uint8Array {
  const files = unzipSync(template);
  if (
    files[APPLICATION_DATA_SHEET_PATH] &&
    files[APPLICATION_DATA_TABLE_PATH]
  ) {
    return buildApplicationDetailedWorkbook(
      files,
      orderAttemptsFirst(rows),
      courseTitle,
      quizTitle,
    );
  }
  return buildLegacyDetailedWorkbook(template, rows, courseTitle);
}

/**
 * Les participants qui ont une note passent en premier (ordre relatif conservé).
 * La feuille « Données » (carte de contrôle) ne contient que ces lignes et ses formules
 * pointent sur les lignes 2..n de « Extraction détaillée » : les participants « En attente »
 * doivent donc être à la fin pour ne jamais s'intercaler dans les étendues mobiles.
 */
function orderAttemptsFirst(rows: DetailedExportRow[]): DetailedExportRow[] {
  return [
    ...rows.filter((row) => row.hasAttempt !== false),
    ...rows.filter((row) => row.hasAttempt === false),
  ];
}

/**
 * Supprime le calcChain du gabarit : il liste les cellules à formule du modèle d'origine
 * (21 lignes) et devient faux dès que les lignes sont réécrites. Excel le reconstruit seul.
 */
function removeCalcChain(files: Record<string, Uint8Array>): void {
  delete files['xl/calcChain.xml'];
  const contentTypes = files['[Content_Types].xml'];
  if (contentTypes) {
    files['[Content_Types].xml'] = strToU8(
      strFromU8(contentTypes).replace(/<Override\b[^>]*calcChain[^>]*\/>/g, ''),
    );
  }
  const relations = files['xl/_rels/workbook.xml.rels'];
  if (relations) {
    files['xl/_rels/workbook.xml.rels'] = strToU8(
      strFromU8(relations).replace(/<Relationship\b[^>]*calcChain[^>]*\/>/g, ''),
    );
  }
}

function buildLegacyDetailedWorkbook(
  template: Uint8Array,
  rows: DetailedExportRow[],
  courseTitle: string,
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
  removeCalcChain(files);

  return zipSync(files, { level: 6 });
}

function buildApplicationDetailedWorkbook(
  files: Record<string, Uint8Array>,
  rows: DetailedExportRow[],
  courseTitle: string,
  quizTitle: string,
): Uint8Array {
  // Seuls les participants qui ont une note alimentent la carte de contrôle.
  const attemptCount = rows.filter((row) => row.hasAttempt !== false).length;
  const detailLastRow = Math.max(1, rows.length + 1);
  const summaryLastRow = Math.max(1, rows.length + 1);
  const dataLastRow = Math.max(3, attemptCount + 3);

  files[DETAIL_SHEET_PATH] = strToU8(
    writeApplicationDetailedRows(
      strFromU8(requireFile(files, DETAIL_SHEET_PATH)),
      rows,
    ),
  );
  files[APPLICATION_SUMMARY_SHEET_PATH] = strToU8(
    writeApplicationSynthesisSheet(
      clearFormulaCaches(
        strFromU8(requireFile(files, APPLICATION_SUMMARY_SHEET_PATH)),
      ),
      rows,
    ),
  );
  files[APPLICATION_CONTROL_SHEET_PATH] = strToU8(
    clearFormulaCaches(
      strFromU8(requireFile(files, APPLICATION_CONTROL_SHEET_PATH)),
    ),
  );
  files[APPLICATION_DATA_SHEET_PATH] = strToU8(
    writeApplicationDataSheet(
      strFromU8(requireFile(files, APPLICATION_DATA_SHEET_PATH)),
      attemptCount,
      quizTitle,
    ),
  );

  files[DETAIL_TABLE_PATH] = strToU8(
    updateTableRange(
      strFromU8(requireFile(files, DETAIL_TABLE_PATH)),
      `A1:V${detailLastRow}`,
      false,
    ),
  );
  files[APPLICATION_SUMMARY_TABLE_PATH] = strToU8(
    updateTableRange(
      strFromU8(requireFile(files, APPLICATION_SUMMARY_TABLE_PATH)),
      `A1:G${summaryLastRow}`,
      false,
    ),
  );
  files[APPLICATION_DATA_TABLE_PATH] = strToU8(
    updateTableRange(
      strFromU8(requireFile(files, APPLICATION_DATA_TABLE_PATH)),
      `A3:U${dataLastRow}`,
      false,
    ),
  );

  for (const [path, content] of Object.entries(files)) {
    if (/^xl\/charts\/chart\d+\.xml$/.test(path)) {
      files[path] = strToU8(
        updateApplicationChartRanges(strFromU8(content), dataLastRow),
      );
    }
  }
  files['xl/workbook.xml'] = strToU8(
    enableFullCalculation(strFromU8(requireFile(files, 'xl/workbook.xml'))),
  );
  removeCalcChain(files);

  return zipSync(files, { level: 6 });
}

function writeApplicationDetailedRows(
  xml: string,
  rows: DetailedExportRow[],
): string {
  const data = getSheetData(xml);
  const header = findRow(data, 1);
  const styleRow = findRow(data, 2);
  if (!header || !styleRow) {
    throw new Error('La structure du tableau détaillé du modèle est invalide.');
  }
  const headerWithQuestions = writeQuestionHeaders(
    header,
    rows[0]?.questionHeaders ?? [],
    APPLICATION_DETAIL_COLUMNS,
    12,
  );
  const styles = getRowStyles(styleRow, 2, APPLICATION_DETAIL_COLUMNS);
  const dataRows = rows.map((row, index) => {
    const rowNumber = index + 2;
    const values: Array<string | number> = [
      row.course,
      row.quiz,
      row.process,
      excelMatricule(row.learnerId),
      row.learnerName,
      formatDateTime(row.startedAt),
      formatDateTime(row.submittedAt),
      formatElapsedTime(row.elapsedSeconds),
      row.status,
      row.maxGrade,
      row.passingScore ?? '',
      row.hasAttempt === false ? '' : row.grade,
      ...Array.from(
        { length: 10 },
        (_, questionIndex) =>
          row.hasAttempt === false
            ? ''
            : (row.questionResults[questionIndex] ?? ''),
      ),
    ];
    const cells = values
      .map((value, index) =>
        createCell(
          APPLICATION_DETAIL_COLUMNS[index],
          rowNumber,
          value,
          styles.get(APPLICATION_DETAIL_COLUMNS[index]),
        ),
      )
      .join('');
    return `<row r="${rowNumber}" spans="1:22">${cells}</row>`;
  });
  return setDimension(
    replaceSheetData(xml, [headerWithQuestions, ...dataRows]),
    `A1:V${Math.max(1, rows.length + 1)}`,
  );
}

function writeApplicationSynthesisSheet(
  xml: string,
  rows: DetailedExportRow[],
): string {
  const data = getSheetData(xml);
  const header = findRow(data, 1);
  if (!header) {
    throw new Error('La structure de la synthèse du modèle est invalide.');
  }

  const originalRows = data.match(/<row\b[^>]*>[\s\S]*?<\/row>/g) ?? [];
  const rowsByNumber = new Map(
    originalRows.map((row) => [getRowNumber(row), row] as const),
  );
  const lastRow = Math.max(
    rows.length + 1,
    ...Array.from(rowsByNumber.keys()),
  );
  for (let rowNumber = 2; rowNumber <= lastRow; rowNumber++) {
    const rowIndex = rowNumber - 2;
    const sourceRowNumber = rowsByNumber.has(rowNumber)
      ? rowNumber
      : rowNumber % 2 === 0
        ? 2
        : 3;
    const sourceRow =
      rowsByNumber.get(sourceRowNumber) ?? rowsByNumber.get(2) ?? '';
    const styles = getRowStyles(sourceRow, sourceRowNumber, CONTROL_COLUMNS.slice(0, 7));
    const row = rows[rowIndex];
    const cells = row
      ? createApplicationSynthesisCells(rowNumber, row, styles)
      : CONTROL_COLUMNS.slice(0, 7)
          .map((column) =>
            createCell(column, rowNumber, '', styles.get(column)),
          )
          .join('');
    const generated = `<row r="${rowNumber}">${cells}</row>`;
    const original = rowsByNumber.get(rowNumber);
    rowsByNumber.set(
      rowNumber,
      original
        ? mergeGeneratedCells(original, generated, CONTROL_COLUMNS.slice(0, 7))
        : generated,
    );
  }

  const orderedRows = Array.from(rowsByNumber.entries())
    .sort(([left], [right]) => left - right)
    .map(([, row]) => row);
  const updated = xml.replace(
    /<sheetData\b[^>]*>[\s\S]*?<\/sheetData>/,
    (sheetData) => {
      const opening = sheetData.match(/^<sheetData\b[^>]*>/)?.[0];
      if (!opening) throw new Error('La zone de données Excel est invalide.');
      return `${opening}${orderedRows.join('')}</sheetData>`;
    },
  );
  return setDimension(updated, `A1:M${Math.max(25, lastRow)}`);
}

function createApplicationSynthesisCells(
  rowNumber: number,
  row: DetailedExportRow,
  styles: Map<string, string>,
): string {
  const detailRow = rowNumber;
  const status =
    row.hasAttempt === false
      ? ''
      : row.grade >= (row.passingScore ?? 0)
        ? 'Sous contrôle'
        : row.grade > row.maxGrade / 2
          ? 'À surveiller'
          : 'Hors contrôle';
  const action =
    row.hasAttempt === false
      ? ''
      : row.grade >= (row.passingScore ?? 0)
        ? 'Action N°03'
        : row.grade > row.maxGrade / 2
          ? 'Action N°02'
          : 'Action N°01';
  const values = [
    createFormulaCell(
      'A',
      rowNumber,
      `'Extraction détaillée'!D${detailRow}`,
      excelMatricule(row.learnerId),
      styles.get('A'),
    ),
    createFormulaCell(
      'B',
      rowNumber,
      `'Extraction détaillée'!E${detailRow}`,
      row.learnerName,
      styles.get('B'),
    ),
    createFormulaCell(
      'C',
      rowNumber,
      `'Extraction détaillée'!J${detailRow}`,
      row.maxGrade,
      styles.get('C'),
    ),
    createFormulaCell(
      'D',
      rowNumber,
      `'Extraction détaillée'!K${detailRow}`,
      row.passingScore ?? '',
      styles.get('D'),
    ),
    row.hasAttempt === false
      ? createFormulaCell(
          'E',
          rowNumber,
          `IF('Extraction détaillée'!L${detailRow}="","",'Extraction détaillée'!L${detailRow})`,
          '',
          styles.get('E'),
        )
      : createFormulaCell(
          'E',
          rowNumber,
          `'Extraction détaillée'!L${detailRow}`,
          row.grade,
          styles.get('E'),
        ),
    createFormulaCell(
      'F',
      rowNumber,
      `IF(G${rowNumber}="","",IF(G${rowNumber}=$I$4,"Sous contrôle",IF(G${rowNumber}=$I$3,"À surveiller","Hors contrôle")))`,
      status,
      styles.get('F'),
    ),
    createFormulaCell(
      'G',
      rowNumber,
      `IF(E${rowNumber}="","",IF(E${rowNumber}>=D${rowNumber},$I$4,IF(E${rowNumber}>C${rowNumber}/2,$I$3,$I$2)))`,
      action,
      styles.get('G'),
    ),
  ];
  return values.join('');
}

function writeApplicationDataSheet(
  xml: string,
  rowCount: number,
  quizTitle: string,
): string {
  const data = getSheetData(xml);
  const titleRow = findRow(data, 1);
  const blankRow = findRow(data, 2);
  const headerRow = findRow(data, 3);
  const firstDataRow = findRow(data, 4);
  const repeatedDataRow = findRow(data, 5) ?? firstDataRow;
  if (!titleRow || !headerRow || !firstDataRow || !repeatedDataRow) {
    throw new Error('La structure des données de contrôle du modèle est invalide.');
  }
  const updatedTitleRow = titleRow.replace(
    /<c\b(?=[^>]*\br="A1")[^>]*?(?:\/>|>[\s\S]*?<\/c>)/,
    createCell(
      'A',
      1,
      `CARTE DE CONTRÔLE — ${quizTitle || 'QCM'}`,
      getCellStyle(titleRow, 'A1'),
    ),
  );
  const dataRows = Array.from({ length: rowCount }, (_, index) => {
    const rowNumber = index + 4;
    const sourceRowNumber = index === 0 ? 4 : 5;
    const sourceRow = index === 0 ? firstDataRow : repeatedDataRow;
    return clearFormulaCaches(
      shiftWorksheetRow(sourceRow, sourceRowNumber, rowNumber, xml),
    );
  });
  const rows = [
    updatedTitleRow,
    ...(blankRow ? [blankRow] : []),
    headerRow,
    ...dataRows,
  ];
  return setDimension(
    replaceSheetData(xml, rows),
    `A1:U${Math.max(3, rowCount + 3)}`,
  );
}

function mergeGeneratedCells(
  original: string,
  generated: string,
  columns: string[],
): string {
  const columnPattern = columns.join('|');
  const withoutGeneratedColumns = original.replace(
    new RegExp(
      `<c\\b(?=[^>]*\\br="(?:${columnPattern})\\d+")[^>]*?(?:\\/>|>[\\s\\S]*?<\\/c>)`,
      'g',
    ),
    '',
  );
  const generatedCells =
    generated.match(/<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g)?.join('') ?? '';
  const opening = withoutGeneratedColumns.match(/^<row\b[^>]*>/)?.[0];
  if (!opening) return generated;
  return `${opening}${generatedCells}${withoutGeneratedColumns
    .slice(opening.length)
    .replace(/<\/row>$/, '')}</row>`;
}

function shiftWorksheetRow(
  row: string,
  fromRow: number,
  toRow: number,
  worksheetXml: string,
): string {
  const offset = toRow - fromRow;
  const expandedRow = expandSharedFormulaChildren(row, worksheetXml, fromRow);
  return expandedRow
    .replace(/(<row\b[^>]*\br=")\d+(")/, `$1${toRow}$2`)
    .replace(/(<c\b[^>]*\br="[A-Z]+)\d+(")/g, `$1${toRow}$2`)
    .replace(
      /<f\b((?:[^>/]|\/(?!>))*)>([\s\S]*?)<\/f>/g,
      (_match, attributes: string, formula: string) =>
        `<f${stripSharedAttributes(attributes)}>${shiftFormulaRows(formula, offset)}</f>`,
    );
}

function expandSharedFormulaChildren(row: string, worksheetXml: string, rowNumber: number): string {
  const sharedFormulaMasters = new Map<string, { row: number; formula: string }>();
  for (const cell of worksheetXml.matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)) {
    const reference = cell[1].match(/\br="([A-Z]+)(\d+)"/);
    const formula = cell[2].match(/<f\b([^>]*)>([\s\S]*?)<\/f>/);
    if (!reference || !formula || !/\bt="shared"/.test(formula[1])) continue;
    const sharedIndex = formula[1].match(/\bsi="(\d+)"/)?.[1];
    if (sharedIndex === undefined || !formula[2].trim()) continue;
    if (!sharedFormulaMasters.has(sharedIndex)) {
      sharedFormulaMasters.set(sharedIndex, {
        row: Number(reference[2]),
        formula: formula[2],
      });
    }
  }

  return row.replace(
    /(<c\b([^>]*)>)([\s\S]*?)(<\/c>)/g,
    (cell, opening: string, attributes: string, content: string, closing: string) => {
      const cellReference = attributes.match(/\br="([A-Z]+)(\d+)"/);
      if (!cellReference || Number(cellReference[2]) !== rowNumber) return cell;
      const sharedFormula = content.match(/<f\b([^>]*)\/>/);
      if (!sharedFormula || !/\bt="shared"/.test(sharedFormula[1])) return cell;
      const sharedIndex = sharedFormula[1].match(/\bsi="(\d+)"/)?.[1];
      const master =
        sharedIndex === undefined ? undefined : sharedFormulaMasters.get(sharedIndex);
      if (!master) {
        throw new Error(
          `La formule partagée de la cellule ${cellReference[1]}${rowNumber} est invalide.`,
        );
      }

      const formula = shiftFormulaRows(master.formula, rowNumber - master.row);
      return `${opening}${content.replace(
        sharedFormula[0],
        `<f${stripSharedAttributes(sharedFormula[1])}>${formula}</f>`,
      )}${closing}`;
    },
  );
}

/**
 * Un maître de formule partagée recopié sur plusieurs lignes créerait plusieurs maîtres
 * avec le même `si` et la même plage : on le transforme en formule ordinaire.
 */
function stripSharedAttributes(attributes: string): string {
  if (!/\bt="shared"/.test(attributes)) return attributes;
  return attributes.replace(/\s(?:t="shared"|ref="[^"]*"|si="\d+")/g, '');
}

function shiftFormulaRows(formula: string, offset: number): string {
  return formula.replace(
    /(^|[^A-Z0-9_])(\$?)([A-Z]{1,3})(\$?)(\d+)(?![A-Z0-9_])/g,
    (_match, prefix, columnAbsolute, column, rowAbsolute, row) =>
      `${prefix}${columnAbsolute}${column}${rowAbsolute}${rowAbsolute ? row : Number(row) + offset}`,
  );
}

/**
 * Supprime les valeurs en cache des cellules à formule (Excel les recalcule à l'ouverture).
 * Une cellule sans <v> ne porte pas non plus de type (t="str", "e"…), sinon elle serait invalide.
 */
function clearFormulaCaches(xml: string): string {
  return xml.replace(
    /<c\b((?:[^>/]|\/(?!>))*)>([\s\S]*?)<\/c>/g,
    (cell, attributes: string, inner: string) => {
      if (!/<f\b/.test(inner)) return cell;
      return `<c${attributes.replace(/\st="(?:str|e|b|n)"/, '')}>${inner.replace(/<v>[\s\S]*?<\/v>/, '')}</c>`;
    },
  );
}

function updateApplicationChartRanges(xml: string, lastDataRow: number): string {
  return xml
    .replace(
      /((?:'Données'|Données)!\$[A-Z]{1,3}\$4:\$[A-Z]{1,3}\$)\d+/g,
      `$1${lastDataRow}`,
    )
    // Keep series-name caches so WPS respects the template's hidden legend entries.
    .replace(/<c:numCache>[\s\S]*?<\/c:numCache>/g, '');
}

function writeDetailedRows(xml: string, rows: DetailedExportRow[]): string {
  const data = getSheetData(xml);
  const header = findRow(data, 1);
  const styleRow = findRow(data, 2);
  if (!header || !styleRow) {
    throw new Error('La structure du tableau détaillé du modèle est invalide.');
  }
  const headerWithQuestions = writeQuestionHeaders(
    header,
    rows[0]?.questionHeaders ?? [],
    DETAIL_COLUMNS,
    11,
  );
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
    replaceSheetData(xml, [headerWithQuestions, ...dataRows]),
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
  const heading = `CARTE DE CONTRÔLE — ÉVALUATION QCM - ${courseTitle || 'Consignes'}`;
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
    `CARTE DE CONTRÔLE — ÉVALUATION QCM - ${courseTitle || 'Consignes'}`,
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

function writeQuestionHeaders(
  row: string,
  headers: string[],
  columns: string[],
  firstQuestionColumn: number,
): string {
  const styles = getRowStyles(row, 1, columns);
  let updated = row;
  for (const [index, header] of headers.slice(0, 10).entries()) {
    const column = columns[firstQuestionColumn + index];
    if (!column) break;
    const reference = `${column}1`;
    const cellPattern = new RegExp(
      `<c\\b(?=[^>]*\\br="${reference}")[^>]*(?:\\/>|>[\\s\\S]*?<\\/c>)`,
    );
    const cell = createCell(column, 1, header, styles.get(column));
    updated = cellPattern.test(updated)
      ? updated.replace(cellPattern, cell)
      : updated.replace(/<\/row>$/, `${cell}</row>`);
  }
  return updated;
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

function excelMatricule(value: string): string | number {
  const matricule = value.trim();
  if (!/^\d+$/.test(matricule)) return value;
  const numericMatricule = Number(matricule);
  return Number.isSafeInteger(numericMatricule) ? numericMatricule : value;
}

export function acceptedThresholdForQuiz(quiz: Quiz): number {
  const maxGrade = Number(quiz.settings?.maxScore ?? 20);
  const configuredThreshold = quiz.settings?.passingScore;
  const passingScore =
    configuredThreshold === undefined || configuredThreshold === null
      ? (maxGrade * Number(quiz.settings?.passingGrade ?? 50)) / 100
      : Number(configuredThreshold);
  if (
    !Number.isFinite(maxGrade) ||
    maxGrade <= 0 ||
    !Number.isFinite(passingScore) ||
    passingScore < 0 ||
    passingScore > maxGrade
  ) {
    throw new Error('La note seuil accepté du QCM est invalide.');
  }
  return passingScore;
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

  export(course: CoursCatalogue, quiz: Quiz): Observable<void> {
    const templateUrl = new URL(DETAIL_TEMPLATE_URL, this.document.baseURI).toString();
    return forkJoin({
      participants: this.api.getCourseQuizTrackingParticipants(course.id, quiz.id),
      pendingParticipants: this.api.getCourseQuizPendingParticipants(
        course.id,
        quiz.id,
      ),
    }).pipe(
      switchMap(({ participants, pendingParticipants }) =>
        this.http
          .get(templateUrl, { responseType: 'arraybuffer' })
          .pipe(
            map((template) =>
              buildDetailedWorkbook(
                new Uint8Array(template),
                this.toExportRows(course, quiz, participants, pendingParticipants),
                course.titre,
                quiz.titre,
              ),
            ),
          ),
      ),
      tap((workbook) => this.download(workbook, course.titre, quiz.titre)),
      map(() => undefined),
    );
  }

  private toExportRows(
    course: CoursCatalogue,
    quiz: Quiz,
    participants: CourseQuizTrackingParticipant[],
    pendingParticipants: CourseQuizPendingParticipant[],
  ): DetailedExportRow[] {
    const maxGrade = Number(quiz.settings?.maxScore ?? 20);
    const passingScore = acceptedThresholdForQuiz(quiz);
    const questionHeaders = quiz.questions.slice(0, 10).map((question, index) => {
      const statement = question.title?.trim() || question.enonce.trim();
      return `Q${index + 1} - ${statement}`;
    });
    const rows: DetailedExportRow[] = [
      ...participants.map((participant) => ({
        course: course.titre,
        quiz: quiz.titre,
        process: course.processusLabel,
        learnerId: participant.matricule,
        learnerName: participant.nom_complet,
        startedAt: participant.demarree_le ?? '',
        submittedAt: participant.soumise_le ?? '',
        elapsedSeconds: participant.temps_utilise_secondes ?? null,
        status: 'Terminé',
        maxGrade,
        passingScore,
        // note_sur_20 est ramenée à l'échelle du QCM (maxScore) pour rester
        // comparable au seuil, qui est calculé sur maxGrade.
        grade: Math.round(((participant.note_sur_20 * maxGrade) / 20) * 100) / 100,
        hasAttempt: true,
        questionHeaders,
        questionResults: participant.questions.map(
          (question) => question.points_obtenus ?? (question.reussie ? 1 : 0),
        ),
      })),
      ...pendingParticipants.map((participant) => ({
        course: course.titre,
        quiz: quiz.titre,
        process: course.processusLabel,
        learnerId: participant.matricule,
        learnerName: participant.nom_complet,
        startedAt: '',
        submittedAt: '',
        elapsedSeconds: null,
        status: 'En attente',
        maxGrade,
        passingScore,
        grade: 0,
        hasAttempt: false,
        questionHeaders,
        questionResults: [],
      })),
    ];

    // Une carte I-MR suppose des observations ordonnées dans le temps : les participants
    // qui ont terminé sont triés par date de soumission (puis par nom), les participants
    // « En attente » suivent par ordre alphabétique. Pour garder l'ordre alphabétique
    // partout, supprimer le tri par date ci-dessous.
    const submittedTime = (row: DetailedExportRow): number => {
      const time = row.submittedAt ? new Date(row.submittedAt).getTime() : NaN;
      return Number.isNaN(time) ? Number.MAX_SAFE_INTEGER : time;
    };
    return rows.sort((first, second) => {
      const firstDone = first.hasAttempt !== false;
      const secondDone = second.hasAttempt !== false;
      if (firstDone !== secondDone) return firstDone ? -1 : 1;
      if (firstDone && submittedTime(first) !== submittedTime(second)) {
        return submittedTime(first) - submittedTime(second);
      }
      return (
        first.learnerName.localeCompare(second.learnerName, 'fr', {
          sensitivity: 'base',
        }) || first.learnerId.localeCompare(second.learnerId)
      );
    });
  }

  private download(workbook: Uint8Array, courseTitle: string, quizTitle: string): void {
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
    const safeQuizTitle = quizTitle.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim();
    const link = this.document.createElement('a');
    link.href = objectUrl;
    link.download = `export détaillé - ${safeTitle || 'cours'} - ${safeQuizTitle || 'qcm'}.xlsx`;
    this.document.body.appendChild(link);
    link.click();
    link.remove();
    browser.setTimeout(() => browser.URL.revokeObjectURL(objectUrl), 0);
  }
}