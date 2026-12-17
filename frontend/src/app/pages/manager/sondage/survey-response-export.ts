import { strToU8, zipSync } from 'fflate';

import { SurveyResponseExportData } from '../../../services/api/api.services';

type ExcelCell =
  | string
  | { kind: 'date'; value: string | null }
  | { kind: 'duration'; seconds: number | null };

function xmlEscape(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function columnName(index: number): string {
  let name = '';
  let value = index + 1;
  while (value > 0) {
    const remainder = (value - 1) % 26;
    name = String.fromCharCode(65 + remainder) + name;
    value = Math.floor((value - 1) / 26);
  }
  return name;
}

function cellXml(reference: string, value: ExcelCell, header = false): string {
  if (header) {
    return `<c r="${reference}" s="1" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(String(value))}</t></is></c>`;
  }
  if (typeof value !== 'string' && value.kind === 'date' && value.value) {
    const timestamp = Date.parse(value.value);
    if (Number.isFinite(timestamp)) {
      const excelDate = timestamp / 86400000 + 25569;
      return `<c r="${reference}" s="2" t="n"><v>${excelDate}</v></c>`;
    }
  }
  if (typeof value !== 'string' && value.kind === 'duration' && value.seconds !== null) {
    const excelDuration = Math.max(0, value.seconds) / 86400;
    return `<c r="${reference}" s="3" t="n"><v>${excelDuration}</v></c>`;
  }
  const text =
    typeof value === 'string'
      ? value
      : value.kind === 'date'
        ? value.value ?? ''
        : value.seconds === null
          ? ''
          : '';
  return `<c r="${reference}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(text)}</t></is></c>`;
}

function answerText(value: string | undefined): string {
  return value ?? '';
}

export function createSurveyResponseWorkbook(data: SurveyResponseExportData): Uint8Array {
  const identified = data.responseMode === 'IDENTIFIED';
  const headers = [
    'ID de la réponse',
    'Date de lancement',
    'Date de soumission',
    'Adresse IP',
    ...(identified ? ['Matricule', 'Nom et prénoms'] : []),
    'Durée totale',
    ...data.questions.map(
      (question, index) =>
        `Question ${index + 1} — ${question.title} (${question.id})`,
    ),
  ];
  const rows: ExcelCell[][] = [
    headers,
    ...data.responses.map((response) => [
      response.id,
      { kind: 'date' as const, value: response.startedAt },
      { kind: 'date' as const, value: response.submittedAt },
      response.ipAddress ?? '',
      ...(identified ? [response.matricule ?? '', response.name ?? ''] : []),
      { kind: 'duration' as const, seconds: response.durationSeconds },
      ...data.questions.map((question) => answerText(response.answers[question.id])),
    ]),
  ];
  const columnWidths = headers.map((header, index) => {
    if (index >= headers.length - data.questions.length) {
      return Math.min(60, Math.max(24, header.length + 2));
    }
    if (header === 'Nom et prénoms') return 26;
    if (header === 'Adresse IP') return 20;
    if (header === 'Durée totale') return 16;
    return 23;
  });
  const maxColumn = columnName(Math.max(0, headers.length - 1));
  const maxRow = Math.max(1, rows.length);
  const worksheetRows = rows
    .map((row, rowIndex) => {
      const cells = row
        .map((value, columnIndex) =>
          cellXml(`${columnName(columnIndex)}${rowIndex + 1}`, value, rowIndex === 0),
        )
        .join('');
      return rowIndex === 0
        ? `<row r="1" ht="32" customHeight="1">${cells}</row>`
        : `<row r="${rowIndex + 1}">${cells}</row>`;
    })
    .join('');
  const worksheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <dimension ref="A1:${maxColumn}${maxRow}"/>
  <sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
  <sheetFormatPr defaultRowHeight="19"/>
  <cols>${columnWidths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`).join('')}</cols>
  <sheetData>${worksheetRows}</sheetData>
  <autoFilter ref="A1:${maxColumn}${maxRow}"/>
</worksheet>`;
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="2"><numFmt numFmtId="164" formatCode="yyyy-mm-dd hh:mm:ss"/><numFmt numFmtId="165" formatCode="[h]:mm:ss"/></numFmts>
  <fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts>
  <fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1F5C45"/><bgColor indexed="64"/></patternFill></fill></fills>
  <borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFE7E9E5"/></left><right style="thin"><color rgb="FFE7E9E5"/></right><top style="thin"><color rgb="FFE7E9E5"/></top><bottom style="thin"><color rgb="FFE7E9E5"/></bottom><diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf><xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/></cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`,
    ),
    '_rels/.rels': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ),
    'xl/workbook.xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Réponses" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    ),
    'xl/worksheets/sheet1.xml': strToU8(worksheet),
    'xl/styles.xml': strToU8(styles),
  };
  return zipSync(files, { level: 6 });
}

export function surveyExportFilename(title: string): string {
  const safeTitle = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
  return `reponses-${safeTitle || 'sondage'}.xlsx`;
}
