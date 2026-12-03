import { JSDOM } from 'jsdom';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { normaliserDimensionsXlsx } from './xlsx-preview-normalizer';

const NAMESPACE_SPREADSHEET =
  'http://schemas.openxmlformats.org/spreadsheetml/2006/main';

beforeEach(() => {
  const dom = new JSDOM('');
  vi.stubGlobal('DOMParser', dom.window.DOMParser);
  vi.stubGlobal('XMLSerializer', dom.window.XMLSerializer);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('normaliserDimensionsXlsx', () => {
  it('borne une dimension démesurée tout en conservant les cellules de l’aperçu', () => {
    const contenu = zipSync({
      'xl/worksheets/sheet1.xml': strToU8(
        `<worksheet xmlns="${NAMESPACE_SPREADSHEET}">` +
        '<dimension ref="A1:XFD1048576"/><sheetData>' +
        '<row r="1"><c r="A1"><v>Garde</v></c><c r="AO1"><v>Hors aperçu</v></c></row>' +
        '<row r="301"><c r="A301"><v>Hors aperçu</v></c></row>' +
        '</sheetData></worksheet>',
      ),
    });

    const fichier = contenu.buffer.slice(
      contenu.byteOffset,
      contenu.byteOffset + contenu.byteLength,
    );
    const resultat = normaliserDimensionsXlsx(fichier);
    const archive = unzipSync(new Uint8Array(resultat.contenu));
    const xml = new DOMParser().parseFromString(
      strFromU8(archive['xl/worksheets/sheet1.xml']),
      'application/xml',
    );

    expect(xml.getElementsByTagNameNS(NAMESPACE_SPREADSHEET, 'dimension')[0].getAttribute('ref'))
      .toBe('A1:A1');
    expect(Array.from(xml.getElementsByTagNameNS(NAMESPACE_SPREADSHEET, 'c'))
      .map((cellule) => cellule.getAttribute('r'))).toEqual(['A1']);
    expect(resultat.feuillesTronquees).toEqual([true]);
  });

  it('ne reconditionne pas les feuilles dont la dimension est raisonnable', () => {
    const contenu = zipSync({
      'xl/worksheets/sheet1.xml': strToU8(
        `<worksheet xmlns="${NAMESPACE_SPREADSHEET}">` +
        '<dimension ref="A1:C10"/><sheetData/></worksheet>',
      ),
    });
    const fichier = contenu.buffer.slice(
      contenu.byteOffset,
      contenu.byteOffset + contenu.byteLength,
    );

    const resultat = normaliserDimensionsXlsx(fichier);

    expect(resultat.contenu).toBe(fichier);
    expect(resultat.feuillesTronquees).toEqual([false]);
  });

  it('corrige une dimension trop petite pour inclure une cellule réelle', () => {
    const contenu = zipSync({
      'xl/worksheets/sheet1.xml': strToU8(
        `<worksheet xmlns="${NAMESPACE_SPREADSHEET}">` +
        '<dimension ref="A1:B3"/><sheetData>' +
        '<row r="18"><c r="S18"><v>Valeur conservée</v></c></row>' +
        '</sheetData></worksheet>',
      ),
    });
    const fichier = contenu.buffer.slice(
      contenu.byteOffset,
      contenu.byteOffset + contenu.byteLength,
    );

    const resultat = normaliserDimensionsXlsx(fichier);
    const archive = unzipSync(new Uint8Array(resultat.contenu));
    const xml = new DOMParser().parseFromString(
      strFromU8(archive['xl/worksheets/sheet1.xml']),
      'application/xml',
    );

    expect(xml.getElementsByTagNameNS(NAMESPACE_SPREADSHEET, 'dimension')[0].getAttribute('ref'))
      .toBe('A1:S18');
    expect(xml.getElementsByTagNameNS(NAMESPACE_SPREADSHEET, 'c')[0].getAttribute('r'))
      .toBe('S18');
    expect(resultat.feuillesTronquees).toEqual([false]);
  });
});
