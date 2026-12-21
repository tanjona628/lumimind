import '@angular/compiler';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';

import {
  acceptedThresholdForQuiz,
  buildDetailedWorkbook,
} from './course-detail-export.service';
import { Quiz } from '../../../services/api/api.services';

function createQuiz(settings: Quiz['settings']): Quiz {
  return {
    id: 'quiz-1',
    titre: 'QCM de test',
    cours_id: 'course-1',
    questions: [],
    niveau: 'INTERMEDIAIRE',
    langue: 'fr',
    statut: 'PUBLIE',
    cree_par: 'manager-1',
    cree_le: '2026-12-01T08:00:00Z',
    settings,
  };
}

function createTemplate(): Uint8Array {
  const detailSheet = [
    '<worksheet><dimension ref="A1:U22"/><sheetData>',
    '<row r="1"><c r="A1" s="1"/></row>',
    '<row r="2"><c r="D2" s="2"/><c r="E2"/><c r="J2" s="3"/><c r="K2" s="3"/><c r="L2" s="3"/></row>',
    '<row r="22"><c r="D22">old learner</c></row>',
    '</sheetData></worksheet>',
  ].join('');
  const controlSheet = [
    '<worksheet><dimension ref="A1:U35"/><sheetData>',
    '<row r="1"><c r="A1" s="1">Old title</c></row>',
    '<row r="4"><c r="P4" s="4"/></row>',
    '<row r="5"><c r="A5" s="5"/><c r="B5"/><c r="C5" s="6"/><c r="D5" s="7"/><c r="E5" s="8"/><c r="F5" s="8"/><c r="G5" s="8"/><c r="H5" s="8"/><c r="I5" s="8"/><c r="J5" s="8"/><c r="K5" s="8"/><c r="L5" s="8"/><c r="M5" s="8"/><c r="O5">preserved KPI</c><c r="P5" s="4"/><c r="R5"/><c r="S5"/><c r="T5"/></row>',
    '<row r="6"><c r="A6" s="9"/><c r="B6"/><c r="C6" s="10"/><c r="D6" s="11"/><c r="E6" s="12"/><c r="F6" s="12"/><c r="G6" s="12"/><c r="H6" s="12"/><c r="I6" s="12"/><c r="J6" s="12"/><c r="K6" s="12"/><c r="L6" s="12"/><c r="M6" s="12"/><c r="P6" s="4"/><c r="S6"/><c r="T6"/></row>',
    '<row r="7"><c r="P7" s="4"/><c r="S7"/><c r="T7"/></row>',
    '<row r="8"><c r="S8"/><c r="T8"/></row>',
    '<row r="12"><c r="O12">Action N°01</c><c r="P12" s="13"/><c r="Q12" s="14"/></row>',
    '<row r="13"><c r="O13">Action N°02</c><c r="P13" s="13"/><c r="Q13" s="14"/></row>',
    '<row r="14"><c r="O14">Action N°03</c><c r="P14" s="13"/><c r="Q14" s="14"/></row>',
    '</sheetData></worksheet>',
  ].join('');
  const dashboardSheet = [
    '<worksheet><dimension ref="A1:U35"/><sheetData><row r="1"><c r="B1"/><c r="U1"/></row>',
    ...Array.from({ length: 10 }, (_, index) =>
      `<row r="${index + 20}"><c r="U${index + 20}" s="15"><f>0</f><v>0</v></c></row>`,
    ),
    '</sheetData></worksheet>',
  ].join('');
  return zipSync({
    'xl/worksheets/sheet1.xml': strToU8(detailSheet),
    'xl/worksheets/sheet2.xml': strToU8(controlSheet),
    'xl/worksheets/sheet3.xml': strToU8(dashboardSheet),
    'xl/tables/table1.xml': strToU8(
      '<table ref="A1:U22"><autoFilter ref="A1:U22"/><tableColumn name="Total note"><calculatedColumnFormula>SUM(question results)</calculatedColumnFormula></tableColumn></table>',
    ),
    'xl/tables/table2.xml': strToU8(
      '<table ref="A4:M25"><autoFilter ref="A4:M25"/><tableColumn name="Total note (Xi)"><calculatedColumnFormula>old formula</calculatedColumnFormula></tableColumn></table>',
    ),
    'xl/workbook.xml': strToU8('<workbook><calcPr calcId="1"/></workbook>'),
    'xl/charts/chart1.xml': strToU8(
      '<chart><c:f>\'Carte de Contrôle\'!$A$5:$A$25</c:f><c:f>\'Carte de Contrôle\'!$D$5:$D$25</c:f><c:valAx><c:scaling><c:orientation val="minMax"/><c:max val="20"/><c:min val="0"/></c:scaling></c:valAx></chart>',
    ),
  });
}

function createApplicationTemplate(): Uint8Array {
  const detailSheet = [
    '<worksheet><dimension ref="A1:V4"/><sheetData>',
    '<row r="1"><c r="A1"/></row>',
    '<row r="2"><c r="A2" s="1"/><c r="K2" s="2"/></row>',
    '<row r="4"><c r="A4">old example</c></row>',
    '</sheetData></worksheet>',
  ].join('');
  const synthesisSheet = [
    '<worksheet><dimension ref="A1:M25"/><sheetData>',
    '<row r="1"><c r="A1"/><c r="G1"/></row>',
    '<row r="2"><c r="A2" s="1"/><c r="B2"/><c r="C2"/><c r="D2"/><c r="E2"/><c r="F2"/><c r="G2"/><c r="I2">Action N°01</c><c r="K2"><f>COUNTIF(G:G,I2)</f><v>99</v></c></row>',
    '<row r="3"><c r="A3" s="2"/><c r="B3"/><c r="C3"/><c r="D3"/><c r="E3"/><c r="F3"/><c r="G3"/><c r="I3">Action N°02</c></row>',
    '</sheetData></worksheet>',
  ].join('');
  const controlSheet = [
    '<worksheet><dimension ref="B1:U36"/><sheetData>',
    '<row r="1"><c r="B1"><f>Données!A1</f><v>old title</v></c></row>',
    '<row r="4"><c r="T4"><f>COUNT(Synthèse!A:A)</f><v>99</v></c></row>',
    '</sheetData></worksheet>',
  ].join('');
  const dataSheet = [
    '<worksheet><dimension ref="A1:U24"/><sheetData>',
    '<row r="1"><c r="A1" s="1" t="inlineStr"><is><t>Old title</t></is></c></row>',
    '<row r="2"></row>',
    '<row r="3"><c r="A3">Matricule</c></row>',
    '<row r="4"><c r="A4" s="2"><f>\'Extraction détaillée\'!D2</f><v>old</v></c><c r="I4"/><c r="J4"><f t="shared" ref="J4:J5" si="0">ABS(E4-E3)</f><v>99</v></c></row>',
    '<row r="5"><c r="A5" s="2"><f>\'Extraction détaillée\'!D3</f><v>old</v></c><c r="I5"><f>ABS(E5-E4)</f><v>99</v></c><c r="J5"><f t="shared" si="0"/><v>99</v></c></row>',
    '</sheetData></worksheet>',
  ].join('');
  return zipSync({
    'xl/worksheets/sheet1.xml': strToU8(detailSheet),
    'xl/worksheets/sheet2.xml': strToU8(synthesisSheet),
    'xl/worksheets/sheet3.xml': strToU8(controlSheet),
    'xl/worksheets/sheet4.xml': strToU8(dataSheet),
    'xl/tables/table1.xml': strToU8('<table ref="A1:V4"><autoFilter ref="A1:V4"/></table>'),
    'xl/tables/table2.xml': strToU8('<table ref="A1:G2"><autoFilter ref="A1:G2"/></table>'),
    'xl/tables/table4.xml': strToU8('<table ref="A3:U5"><autoFilter ref="A3:U5"/></table>'),
    'xl/workbook.xml': strToU8('<workbook><calcPr calcId="1"/></workbook>'),
    'xl/charts/chart1.xml': strToU8(
      '<chart><c:legend><c:legendEntry><c:idx val="0"/><c:delete val="1"/></c:legendEntry></c:legend><c:ser><c:tx><c:strRef><c:f>Données!$J$3</c:f><c:strCache><c:ptCount val="1"/><c:pt idx="0"><c:v>Zone rouge_1</c:v></c:pt></c:strCache></c:strRef></c:tx></c:ser><c:f>\'Données\'!$A$4:$A$24</c:f><c:numCache><c:ptCount val="21"/></c:numCache></chart>',
    ),
  });
}

function xmlCell(xml: string, reference: string): string {
  const row = Number(reference.match(/\d+$/)?.[0]);
  const rowXml = xml.match(new RegExp(`<row\\b(?=[^>]*\\br="${row}")[^>]*>[\\s\\S]*?<\\/row>`))?.[0];
  return rowXml?.match(new RegExp(`<c\\b(?=[^>]*\\br="${reference}")[^>]*>[\\s\\S]*?<\\/c>`))?.[0] ?? '';
}

describe('buildDetailedWorkbook', () => {
  it('uses the configured accepted score directly and converts legacy percentages', () => {
    expect(
      acceptedThresholdForQuiz(
        createQuiz({ maxScore: 12, passingScore: 7.5, passingGrade: 50 }),
      ),
    ).toBe(7.5);
    expect(
      acceptedThresholdForQuiz(createQuiz({ maxScore: 12, passingGrade: 50 })),
    ).toBe(6);
  });

  it('updates chart ranges while preserving the template series names', () => {
    const template = createApplicationTemplate();
    const result = unzipSync(buildDetailedWorkbook(template, [], 'Cours', 'QCM'));
    const chart = strFromU8(result['xl/charts/chart1.xml']);

    expect(chart).toContain('Zone rouge_1');
    expect(chart).toContain('<c:delete val="1"/>');
    expect(chart).toContain("'Données'!$A$4:$A$4");
    expect(chart).not.toContain('numCache');
  });

  it('fills the detailed and synthesis tables while preserving the rest of the template', () => {
    const template = createApplicationTemplate();
    const templateFiles = unzipSync(template);
    const result = unzipSync(
      buildDetailedWorkbook(
        template,
        [
          {
            course: 'Cours publié',
            quiz: 'QCM choisi',
            process: 'Production',
            learnerId: '40001',
            learnerName: 'Apprenant Exemple',
            startedAt: '2026-11-30T06:00:00Z',
            submittedAt: '2026-11-30T06:03:00Z',
            elapsedSeconds: 180,
            status: 'Terminé',
            maxGrade: 10,
            passingScore: 7.5,
            grade: 6,
            hasAttempt: true,
            questionResults: [2, 1, 0],
            questionHeaders: [
              'Q1 - Quel est le risque principal ?',
              'Q2 - Quelle protection faut-il porter ?',
              'Q3 - Où se trouve le bouton d’arrêt ?',
            ],
          },
          {
            course: 'Cours publié',
            quiz: 'QCM choisi',
            process: 'Production',
            learnerId: '40002',
            learnerName: 'Apprenant en attente',
            startedAt: '',
            submittedAt: '',
            elapsedSeconds: null,
            status: 'En attente',
            maxGrade: 10,
            passingScore: 7.5,
            grade: 0,
            hasAttempt: false,
            questionResults: [],
          },
        ],
        'Cours publié',
        'QCM choisi',
      ),
    );
    const detail = strFromU8(result['xl/worksheets/sheet1.xml']);
    const synthesis = strFromU8(result['xl/worksheets/sheet2.xml']);
    const control = strFromU8(result['xl/worksheets/sheet3.xml']);
    const data = strFromU8(result['xl/worksheets/sheet4.xml']);
    const chart = strFromU8(result['xl/charts/chart1.xml']);

    expect(detail).toContain('QCM choisi');
    expect(detail).toContain('Apprenant Exemple');
    expect(detail).toContain('Apprenant en attente');
    expect(detail).not.toContain('old example');
    expect(xmlCell(detail, 'D2')).toContain('t="n"><v>40001</v>');
    expect(xmlCell(detail, 'J2')).toContain('t="n"><v>10</v>');
    expect(xmlCell(detail, 'K2')).toContain('t="n"><v>7.5</v>');
    expect(xmlCell(detail, 'L2')).toContain('<v>6</v>');
    expect(xmlCell(detail, 'M1')).toContain('Q1 - Quel est le risque principal ?');
    expect(xmlCell(detail, 'N1')).toContain('Q2 - Quelle protection faut-il porter ?');
    expect(xmlCell(detail, 'O1')).toContain('Q3 - Où se trouve le bouton d’arrêt ?');
    expect(xmlCell(detail, 'M2')).toContain('<v>2</v>');
    expect(xmlCell(detail, 'N2')).toContain('<v>1</v>');
    expect(xmlCell(detail, 'O2')).toContain('<v>0</v>');
    expect(xmlCell(detail, 'I3')).toContain('En attente');
    expect(xmlCell(detail, 'L3')).not.toContain('<v>0</v>');
    expect(strFromU8(result['xl/tables/table1.xml'])).toContain('ref="A1:V3"');
    expect(strFromU8(result['xl/tables/table1.xml'])).toBe(
      strFromU8(templateFiles['xl/tables/table1.xml']).replace(
        /A1:V4/g,
        'A1:V3',
      ),
    );
    expect(xmlCell(synthesis, 'A2')).toContain('<v>40001</v>');
    expect(xmlCell(synthesis, 'B2')).toContain('Apprenant Exemple');
    expect(xmlCell(synthesis, 'E2')).toContain('<v>6</v>');
    expect(xmlCell(synthesis, 'F2')).toContain('À surveiller');
    expect(xmlCell(synthesis, 'G2')).toContain('Action N°02');
    expect(xmlCell(synthesis, 'A3')).toContain('<v>40002</v>');
    expect(xmlCell(synthesis, 'I2')).toContain('Action N°01');
    expect(xmlCell(synthesis, 'K2')).toContain('<v>99</v>');
    expect(strFromU8(result['xl/tables/table2.xml'])).toBe(
      strFromU8(templateFiles['xl/tables/table2.xml']).replace(
        /A1:G2/g,
        'A1:G3',
      ),
    );
    expect(control).toContain('<f>COUNT(Synthèse!A:A)</f>');
    expect(control).not.toContain('<v>99</v>');
    expect(data).toContain('CARTE DE CONTRÔLE — QCM choisi');
    expect(xmlCell(data, 'A4')).toContain("'Extraction détaillée'!D2");
    expect(xmlCell(data, 'A5')).toBe('');
    expect(xmlCell(data, 'J4')).toContain('<f>ABS(E4-E3)</f>');
    expect(xmlCell(data, 'J4')).not.toContain('<v>99</v>');
    expect(strFromU8(result['xl/tables/table4.xml'])).toBe(
      strFromU8(templateFiles['xl/tables/table4.xml']).replace(
        /A3:U5/g,
        'A3:U4',
      ),
    );
    expect(chart).toContain("'Données'!$A$4:$A$4");
    expect(chart).toContain('Zone rouge_1');
    expect(chart).not.toContain('numCache');
    expect(strFromU8(result['xl/workbook.xml'])).toContain('fullCalcOnLoad="1"');
    expect(Object.keys(result).sort()).toEqual(Object.keys(templateFiles).sort());
    for (const path of Object.keys(templateFiles)) {
      if (
        path === 'xl/worksheets/sheet1.xml' ||
        path === 'xl/tables/table1.xml' ||
        path === 'xl/worksheets/sheet2.xml' ||
        path === 'xl/tables/table2.xml' ||
        path === 'xl/worksheets/sheet3.xml' ||
        path === 'xl/worksheets/sheet4.xml' ||
        path === 'xl/tables/table4.xml' ||
        path === 'xl/charts/chart1.xml' ||
        path === 'xl/workbook.xml'
      ) {
        continue;
      }
      expect(Array.from(result[path])).toEqual(Array.from(templateFiles[path]));
    }
  });

  it('fills the current detailed table and recalculates the control card from real learners', () => {
    const result = unzipSync(
      buildDetailedWorkbook(
        createTemplate(),
        [
          {
            course: 'Cours publié',
            quiz: 'QCM sécurité',
            process: 'Production',
            learnerId: '40001',
            learnerName: 'Apprenant Exemple',
            startedAt: '2026-11-30T06:00:00Z',
            submittedAt: '2026-11-30T06:03:00Z',
            elapsedSeconds: 180,
            status: 'Terminé',
            maxGrade: 10,
            grade: 6,
            questionResults: [1, 0],
          },
          {
            course: 'Cours publié',
            quiz: 'QCM avancé',
            process: 'Production',
            learnerId: '40002',
            learnerName: 'Deuxième Apprenant',
            startedAt: '',
            submittedAt: '2026-11-30T07:03:00Z',
            elapsedSeconds: null,
            status: 'Terminé',
            maxGrade: 20,
            grade: 14,
            questionResults: [1, 1, 0],
          },
        ],
        'Cours publié',
      ),
    );
    const detail = strFromU8(result['xl/worksheets/sheet1.xml']);
    const control = strFromU8(result['xl/worksheets/sheet2.xml']);
    const dashboard = strFromU8(result['xl/worksheets/sheet3.xml']);
    const detailTable = strFromU8(result['xl/tables/table1.xml']);
    const controlTable = strFromU8(result['xl/tables/table2.xml']);

    expect(detail).toContain('Cours publié');
    expect(detail).toContain('QCM avancé');
    expect(detail).toContain('Apprenant Exemple');
    expect(xmlCell(detail, 'J2')).toContain('<v>10</v>');
    expect(xmlCell(detail, 'K2')).toContain('<v>6</v>');
    expect(xmlCell(detail, 'L2')).toContain('<v>1</v>');
    expect(xmlCell(detail, 'M2')).toContain('<v>0</v>');
    expect(detail).not.toContain('old learner');
    expect(detailTable).toContain('ref="A1:U3"');
    expect(detailTable).not.toContain('calculatedColumnFormula');

    expect(control).toContain('CARTE DE CONTRÔLE');
    expect(control).toContain('Cours publié');
    expect(xmlCell(control, 'A5')).toContain('40001');
    expect(xmlCell(control, 'B6')).toContain('Deuxième Apprenant');
    expect(xmlCell(control, 'C6')).toContain('<v>20</v>');
    expect(xmlCell(control, 'D6')).toContain('<v>14</v>');
    expect(xmlCell(control, 'L5')).toContain(
      '<f>MAX(0,30-Tbl_CartedeControle[[#This Row],[LSC  (+3σ)]])</f>',
    );
    expect(xmlCell(control, 'L5')).toContain('<v>11.682638447283452</v>');
    expect(xmlCell(control, 'P4')).toContain('<v>2</v>');
    expect(xmlCell(control, 'P5')).toContain('<v>13</v>');
    expect(xmlCell(control, 'P6')).toContain('<v>1.4142135623730951</v>');
    expect(xmlCell(control, 'P7')).toContain('<v>0.5</v>');
    expect(xmlCell(control, 'P12')).toContain('ROUND($Q$12,2)');
    expect(xmlCell(control, 'P12')).toContain('<v>Note ≤ 7,68</v>');
    expect(xmlCell(control, 'P13')).toContain('<v>7,68 &lt; Note &lt; 18,32</v>');
    expect(xmlCell(control, 'P14')).toContain('<v>Note ≥ 18,32</v>');
    expect(xmlCell(control, 'Q12')).toContain('<f>&apos;Tableau de bord&apos;!$U$29</f>');
    expect(xmlCell(control, 'Q13')).toContain('<f>&apos;Tableau de bord&apos;!$U$22</f>');
    expect(xmlCell(control, 'Q14')).toContain('<f>&apos;Tableau de bord&apos;!$U$28</f>');
    expect(xmlCell(control, 'S5')).toContain('<v>0</v>');
    expect(xmlCell(control, 'S6')).toContain('<v>2</v>');
    expect(xmlCell(control, 'S7')).toContain('<v>0</v>');
    expect(control).toContain('preserved KPI');
    expect(controlTable).toContain('ref="A4:M6"');
    expect(controlTable).not.toContain('calculatedColumnFormula');

    expect(xmlCell(dashboard, 'U22')).toContain('<v>13</v>');
    expect(xmlCell(dashboard, 'U28')).toContain('<f>U22+3*U27</f>');
    const chart = strFromU8(result['xl/charts/chart1.xml']);
    expect(chart).toContain('$A$5:$A$6');
    expect(chart).toContain('<c:max val="30"/>');
    expect(strFromU8(result['xl/worksheets/sheet3.xml'])).toContain('CARTE DE CONTRÔLE');
    expect(strFromU8(result['xl/workbook.xml'])).toContain('fullCalcOnLoad="1"');
  });

  it('clears sample learners and shows zero evaluated participants for an empty export', () => {
    const result = unzipSync(buildDetailedWorkbook(createTemplate(), [], 'Cours vide'));
    const detail = strFromU8(result['xl/worksheets/sheet1.xml']);
    const control = strFromU8(result['xl/worksheets/sheet2.xml']);

    expect(detail).not.toContain('old learner');
    expect(control).toContain('Cours vide');
    expect(control).not.toContain('40001');
    expect(xmlCell(control, 'P4')).toContain('<v>0</v>');
    expect(strFromU8(result['xl/tables/table1.xml'])).toContain('ref="A1:U1"');
    expect(strFromU8(result['xl/tables/table2.xml'])).toContain('ref="A4:M5"');
  });
});
