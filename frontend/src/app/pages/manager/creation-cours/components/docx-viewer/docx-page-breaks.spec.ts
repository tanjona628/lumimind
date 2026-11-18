import { JSDOM } from 'jsdom';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ajouterSautsDePageAuxSections } from './docx-page-breaks';

const WORD_NAMESPACE = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

const creerDocx = (documentXml: string): Blob => new Blob([zipSync({
  '[Content_Types].xml': strToU8('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'),
  'word/document.xml': strToU8(documentXml),
})]);

beforeEach(() => {
  const dom = new JSDOM('');
  vi.stubGlobal('DOMParser', dom.window.DOMParser);
  vi.stubGlobal('XMLSerializer', dom.window.XMLSerializer);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ajouterSautsDePageAuxSections', () => {
  it('convertit une coupure de section Word en saut de page pour l’aperçu', async () => {
    const input = creerDocx(
      `<w:document xmlns:w="${WORD_NAMESPACE}"><w:body>` +
      '<w:p><w:pPr><w:sectPr><w:type w:val="nextPage"/></w:sectPr></w:pPr>' +
      '<w:r><w:t>Fin de la couverture</w:t></w:r></w:p>' +
      '<w:p><w:r><w:t>Table des matières</w:t></w:r></w:p>' +
      '</w:body></w:document>',
    );

    const result = await ajouterSautsDePageAuxSections(input);
    const archive = unzipSync(new Uint8Array(await result.arrayBuffer()));
    const xml = new DOMParser().parseFromString(
      strFromU8(archive['word/document.xml']),
      'application/xml',
    );
    const pageBreaks = xml.getElementsByTagNameNS(WORD_NAMESPACE, 'br');

    expect(pageBreaks).toHaveLength(1);
    expect(pageBreaks[0].getAttributeNS(WORD_NAMESPACE, 'type')).toBe('page');
  });

  it('laisse inchangées les sections continues', async () => {
    const input = creerDocx(
      `<w:document xmlns:w="${WORD_NAMESPACE}"><w:body>` +
      '<w:p><w:pPr><w:sectPr><w:type w:val="continuous"/></w:sectPr></w:pPr></w:p>' +
      '</w:body></w:document>',
    );

    expect(await ajouterSautsDePageAuxSections(input)).toBe(input);
  });
});
