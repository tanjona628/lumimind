import '@angular/compiler';
import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';

import { acceptedThresholdForQuiz, convertirResultats } from './course-detail-export.service';
import { remplirModele, Resultat } from './export-qcm';
import {
  CourseQuizPendingParticipant,
  CourseQuizTrackingParticipant,
  Quiz,
} from '../../../services/api/api.services';
import { CoursCatalogue } from './cours-catalogue.facade';

const template = new Uint8Array(readFileSync('public/export/export_detaille.xlsx'));

function createQuiz(settings: Quiz['settings']): Quiz {
  return {
    id: 'quiz-1',
    titre: 'QCM de test',
    cours_id: 'course-1',
    questions: Array.from({ length: 1 }, (_, index) => ({
      id: `question-${index + 1}`,
      enonce: `Question ${index + 1}`,
      type_question: 'SINGLE_CHOICE',
      propositions: [],
      points: 1,
    })),
    niveau: 'INTERMEDIAIRE',
    langue: 'fr',
    statut: 'PUBLIE',
    cree_par: 'manager-1',
    cree_le: '2026-12-01T08:00:00Z',
    settings,
  };
}

function createResultat(participant: number, questionCount: number): Resultat {
  return {
    cours: 'Cours test',
    qcm: 'QCM test',
    processus: 'Production',
    matricule: 40_000 + participant,
    nom: `Participant ${participant}`,
    dateDebut: '21/12/2026 08:00',
    dateFin: '21/12/2026 08:10',
    duree: '00:10:00',
    statut: 'Terminé',
    noteQcm: 12,
    seuil: 10,
    total: 20,
    questions: Array.from({ length: questionCount }, (_, index) => index % 2),
  };
}

function lastColumn(questionCount: number): string {
  let number = 12 + questionCount;
  let column = '';
  while (number > 0) {
    const remainder = (number - 1) % 26;
    column = String.fromCharCode(65 + remainder) + column;
    number = Math.floor((number - 1) / 26);
  }
  return column;
}

function xmlCell(xml: string, reference: string): string {
  const rowNumber = Number(reference.match(/\d+$/)?.[0]);
  const row = xml.match(
    new RegExp(`<row\\b(?=[^>]*\\br="${rowNumber}")[^>]*>[\\s\\S]*?<\\/row>`),
  )?.[0];
  return (
    row?.match(new RegExp(`<c\\b(?=[^>]*\\br="${reference}")[^>]*>[\\s\\S]*?<\\/c>`))?.[0] ?? ''
  );
}

describe('export détaillé des QCM', () => {
  it('uses the configured accepted score and converts legacy percentages', () => {
    expect(
      acceptedThresholdForQuiz(createQuiz({ maxScore: 12, passingScore: 7.5, passingGrade: 50 })),
    ).toBe(7.5);
    expect(acceptedThresholdForQuiz(createQuiz({ maxScore: 12, passingGrade: 50 }))).toBe(6);
  });

  it('converts existing API fields and exports numeric matricules', async () => {
    const course = {
      id: 'course-1',
      titre: 'Cours test',
      processusLabel: 'Production',
    } as CoursCatalogue;
    const quiz = createQuiz({ maxScore: 20, passingScore: 14 });
    const participant: CourseQuizTrackingParticipant = {
      matricule: '004001',
      nom_complet: 'Apprenant Exemple',
      note_sur_20: 16,
      demarree_le: '2026-12-21T08:00:00Z',
      soumise_le: '2026-12-21T08:10:00Z',
      temps_utilise_secondes: 600,
      questions: [
        {
          id: 'question-1',
          enonce: 'Question 1',
          reussie: true,
          points_obtenus: 1,
          reponse: 'A',
          reponse_correcte: 'A',
        },
      ],
    };
    const pending: CourseQuizPendingParticipant = {
      matricule: '4002',
      nom_complet: 'Apprenant en attente',
    };

    const results = convertirResultats(course, quiz, [participant], [pending]);

    expect(results).toHaveLength(2);
    expect(results[0]).toMatchObject({
      matricule: 4001,
      noteQcm: 20,
      seuil: 14,
      total: 16,
      questions: [1],
      statut: 'Terminé',
      duree: '00:10:00',
    });
    expect(results[1]).toMatchObject({
      matricule: 4002,
      statut: 'En attente',
      questions: [0],
      noteQcm: 20,
      total: 0,
    });
    expect(() =>
      convertirResultats(course, quiz, [{ ...participant, matricule: 'MAT-01' }], []),
    ).toThrow('doit être numérique');
    expect(() =>
      convertirResultats(course, quiz, [{ ...participant, matricule: '1234567890123456' }], []),
    ).toThrow('précision numérique');

    const secondParticipant = { ...results[0], matricule: 4003, nom: 'Deuxième apprenant' };
    const workbook = await remplirModele(template, [results[0], secondParticipant, results[1]]);
    const zip = await JSZip.loadAsync(workbook);
    const detail = await zip.file('xl/worksheets/sheet1.xml')!.async('string');
    expect(xmlCell(detail, 'J2')).toContain('<v>20</v>');
    expect(xmlCell(detail, 'K2')).toContain('<v>14</v>');
    expect(xmlCell(detail, 'L2')).toContain('<v>16</v>');
    expect(xmlCell(detail, 'J3')).toContain('<v>20</v>');
    expect(xmlCell(detail, 'K3')).toContain('<v>14</v>');
    expect(xmlCell(detail, 'L3')).toContain('<v>16</v>');
    expect(xmlCell(detail, 'J4')).toContain('<v>20</v>');
    expect(xmlCell(detail, 'K4')).toContain('<v>14</v>');
    expect(xmlCell(detail, 'L4')).toContain('<v>0</v>');
  });

  it.each([
    [2, 1],
    [2, 10],
    [2, 30],
    [8, 1],
    [8, 10],
    [8, 30],
    [40, 1],
    [40, 10],
    [40, 30],
  ])('fills the preserved template for %i participants and %i questions', async (count, q) => {
    const results = Array.from({ length: count }, (_, index) => createResultat(index + 1, q));
    const output = await remplirModele(template, results);
    const zip = await JSZip.loadAsync(output);
    const detail = await zip.file('xl/worksheets/sheet1.xml')!.async('string');
    const synthesis = await zip.file('xl/worksheets/sheet2.xml')!.async('string');
    const data = await zip.file('xl/worksheets/sheet4.xml')!.async('string');
    const chart = await zip.file('xl/charts/chart1.xml')!.async('string');
    const table1 = await zip.file('xl/tables/table1.xml')!.async('string');
    const table2 = await zip.file('xl/tables/table2.xml')!.async('string');
    const table4 = await zip.file('xl/tables/table4.xml')!.async('string');
    const workbook = await zip.file('xl/workbook.xml')!.async('string');
    const last = lastColumn(q);

    expect(detail).toContain(`<dimension ref="A1:${last}${count + 1}"/>`);
    expect(detail).toContain(`r="${last}${count + 1}"`);
    expect(detail).toContain(`t="inlineStr"><is><t xml:space="preserve">Participant ${count}</t>`);
    expect(table1).toContain(`ref="A1:${last}${count + 1}"`);
    expect(table1).toContain(`count="${12 + q}"`);
    expect(table2).toContain(`ref="A1:G${count + 1}"`);
    expect(table4).toContain(`ref="A3:U${count + 3}"`);
    expect(synthesis).toContain(`r="A${count + 1}"`);
    expect(synthesis).toContain(`'Extraction détaillée'!D${count + 1}`);
    expect(data).toContain(`'Extraction détaillée'!D${count + 1}`);
    expect(chart).toContain(`Données!$A$4:$A$${count + 3}`);
    expect(chart).not.toContain('<c:numCache>');
    expect(workbook).toContain('name="Données" sheetId="3" state="hidden"');
    expect(workbook).toContain('fullCalcOnLoad="1"');
    if (q > 10) {
      expect(detail).toContain(`<c r="${last}1"`);
      expect(detail).toContain(`Q${q}</t>`);
    }
  });

  it('exports results for a single completed participant', async () => {
    const output = await remplirModele(template, [createResultat(1, 1)]);
    const zip = await JSZip.loadAsync(output);
    const detail = await zip.file('xl/worksheets/sheet1.xml')!.async('string');
    const chart = await zip.file('xl/charts/chart1.xml')!.async('string');
    const table4 = await zip.file('xl/tables/table4.xml')!.async('string');

    expect(detail).toContain('Participant 1');
    expect(detail).toContain('<dimension ref="A1:M2"/>');
    expect(chart).toContain('Données!$A$4:$A$4');
    expect(table4).toContain('ref="A3:U4"');
  });

  it('rejects exports without completed participants, zero questions, or consistent question counts', async () => {
    await expect(remplirModele(template, [])).rejects.toThrow(
      'Il faut au moins 1 participant ayant terminé le QCM',
    );
    await expect(
      remplirModele(template, [{ ...createResultat(1, 1), statut: 'En attente' }]),
    ).rejects.toThrow('Il faut au moins 1 participant ayant terminé le QCM');
    await expect(
      remplirModele(template, [createResultat(1, 0), createResultat(2, 0)]),
    ).rejects.toThrow('Il faut au moins 1 question');
    await expect(
      remplirModele(template, [createResultat(1, 1), createResultat(2, 2)]),
    ).rejects.toThrow('Tous les participants doivent avoir le même nombre de questions');
  });

  it('keeps pending learners in the detailed sheet but excludes them from the control chart', async () => {
    const completed = [createResultat(1, 1), createResultat(2, 1)];
    const pending = { ...createResultat(3, 1), statut: 'En attente', questions: [0] };
    const output = await remplirModele(template, [...completed, pending]);
    const zip = await JSZip.loadAsync(output);
    const detail = await zip.file('xl/worksheets/sheet1.xml')!.async('string');
    const chart = await zip.file('xl/charts/chart1.xml')!.async('string');
    const table4 = await zip.file('xl/tables/table4.xml')!.async('string');

    expect(detail).toContain('Participant 3');
    expect(detail).toContain('En attente');
    expect(chart).toContain('Données!$A$4:$A$5');
    expect(table4).toContain('ref="A3:U5"');
    const singleCompletedOutput = await remplirModele(template, [completed[0], pending]);
    const singleCompletedZip = await JSZip.loadAsync(singleCompletedOutput);
    const singleCompletedDetail = await singleCompletedZip
      .file('xl/worksheets/sheet1.xml')!
      .async('string');
    expect(singleCompletedDetail).toContain('Participant 1');
    expect(singleCompletedDetail).toContain('Participant 3');
  });
});
