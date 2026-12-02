import '@angular/compiler';

import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';

import { GlobalContentExportRow } from '../../../services/api/api.services';
import { buildGlobalContentWorkbook } from './global-content-export.service';

describe('buildGlobalContentWorkbook', () => {
  it('replaces template examples and updates the workbook table range', () => {
    const template = zipSync({
      'xl/worksheets/sheet1.xml': strToU8(
        '<worksheet><dimension ref="A1:K18"/><cols><col min="1" max="1" width="10" customWidth="1"/><col min="2" max="16384" width="10" customWidth="1"/></cols><sheetData><row r="1"><c r="A1"/></row><row r="2"><c r="H2"><v>99</v></c></row><row r="18"><c r="B18">ADMIN</c></row></sheetData></worksheet>',
      ),
      'xl/tables/table1.xml': strToU8(
        '<table ref="A1:K18"><autoFilter ref="A1:K18"/></table>',
      ),
    });
    const data: GlobalContentExportRow[] = [
      {
        course_name: 'Cours & QCM',
        quiz_name: 'Contrôle',
        process: 'Production',
        created_at: '2026-11-30T09:00:00',
        author: 'Administrateur',
        question_count: 5,
        learner_count: 3,
        max_grade: 20,
        min_grade: 8,
        average_grade: 12.5,
        max_learner_grade: 18,
      },
    ];

    const result = unzipSync(buildGlobalContentWorkbook(template, data));
    const worksheet = strFromU8(result['xl/worksheets/sheet1.xml']);
    const table = strFromU8(result['xl/tables/table1.xml']);

    expect(worksheet).toContain('dimension ref="A1:K2"');
    expect(worksheet).toContain('Cours &amp; QCM');
    expect(worksheet).toContain('30/11/2026');
    expect(worksheet).not.toContain('ADMIN');
    expect(worksheet).not.toContain('<v>99</v>');
    expect(worksheet).toContain('<col min="1" max="1" width="13" customWidth="1"/>');
    expect(worksheet).toContain('<col min="2" max="11" width="16" customWidth="1"/>');
    expect(worksheet).toContain('<col min="12" max="16384" width="10" customWidth="1"/>');
    expect(table).toContain('ref="A1:K2"');
  });
});
