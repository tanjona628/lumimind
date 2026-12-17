import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';

import { SurveyResponseExportData } from '../../../services/api/api.services';
import { createSurveyResponseWorkbook, surveyExportFilename } from './survey-response-export';

const responseData = (
  responseMode: SurveyResponseExportData['responseMode'],
): SurveyResponseExportData => ({
  title: 'Retour formation sécurité',
  responseMode,
  questions: [{ id: 'question-1', title: 'Avez-vous participé ?' }],
  responses: [
    {
      id: 'response-1',
      startedAt: '2026-10-23T09:00:00Z',
      submittedAt: '2026-10-23T09:02:30Z',
      ipAddress: '192.0.2.10',
      durationSeconds: 150,
      matricule: responseMode === 'IDENTIFIED' ? 'EMP-12' : null,
      name: responseMode === 'IDENTIFIED' ? 'Amina Diallo' : null,
      answers: { 'question-1': 'Oui' },
    },
  ],
});

describe('survey response Excel export', () => {
  it('omits identity columns but keeps IP and response values for anonymous surveys', () => {
    const files = unzipSync(createSurveyResponseWorkbook(responseData('ANONYMOUS')));
    const sheet = strFromU8(files['xl/worksheets/sheet1.xml']);

    expect(sheet).toContain('Adresse IP');
    expect(sheet).toContain('192.0.2.10');
    expect(sheet).toContain('Oui');
    expect(sheet).not.toContain('Matricule');
    expect(sheet).not.toContain('Amina Diallo');
  });

  it('includes identity, date and duration columns for identified surveys', () => {
    const files = unzipSync(createSurveyResponseWorkbook(responseData('IDENTIFIED')));
    const sheet = strFromU8(files['xl/worksheets/sheet1.xml']);

    expect(sheet).toContain('Matricule');
    expect(sheet).toContain('EMP-12');
    expect(sheet).toContain('Amina Diallo');
    expect(sheet).toContain('s="2" t="n"');
    expect(sheet).toContain('s="3" t="n"');
  });

  it('creates a safe readable filename', () => {
    expect(surveyExportFilename('Retour formation sécurité')).toBe(
      'reponses-retour-formation-securite.xlsx',
    );
  });
});
