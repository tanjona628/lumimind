import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';

import { buildDetailedWorkbook } from './course-detail-export.service';

describe('buildDetailedWorkbook', () => {
  it('updates the extraction sheet and leaves the control sheet unchanged', () => {
    const controlSheet = '<worksheet><sheetData><row r="1"><c r="A1"><v>123</v></c></row></sheetData></worksheet>';
    const template = zipSync({
      'xl/worksheets/sheet1.xml': strToU8(
        '<worksheet><dimension ref="A1:U28"/><sheetData><row r="1"><c r="A1"/></row><row r="2"><c r="A2" s="50"><v>sample</v></c><c r="K2" s="53"><v>10</v></c></row><row r="28"><c r="D28">sample learner</c></row></sheetData></worksheet>',
      ),
      'xl/worksheets/sheet2.xml': strToU8(controlSheet),
      'xl/tables/table1.xml': strToU8(
        '<table ref="A1:U22"><autoFilter ref="A1:U22"/><tableColumn id="10" name="Total note"><calculatedColumnFormula>SUM(values)</calculatedColumnFormula></tableColumn></table>',
      ),
    });

    const result = unzipSync(
      buildDetailedWorkbook(template, [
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
          maxGrade: 20,
          grade: 15,
          questionResults: [1, 0],
        },
      ]),
    );
    const extraction = strFromU8(result['xl/worksheets/sheet1.xml']);
    const table = strFromU8(result['xl/tables/table1.xml']);

    expect(extraction).toContain('Cours publié');
    expect(extraction).toContain('QCM sécurité');
    expect(extraction).toContain('Apprenant Exemple');
    expect(extraction).toContain('40001');
    expect(extraction).not.toContain('sample learner');
    expect(extraction).toContain('v>15</v>');
    expect(table).toContain('ref="A1:U22"');
    expect(table).not.toContain('calculatedColumnFormula');
    expect(strFromU8(result['xl/worksheets/sheet2.xml'])).toBe(controlSheet);
  });
});
