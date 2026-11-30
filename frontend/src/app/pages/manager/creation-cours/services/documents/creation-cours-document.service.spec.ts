import '@angular/compiler';
import { JSDOM } from 'jsdom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { CreationCoursDocumentService } from './creation-cours-document.service';

describe('CreationCoursDocumentService', () => {
  beforeEach(() => {
    vi.stubGlobal('DOMParser', new JSDOM('').window.DOMParser);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('utilise le titre PPTX et retombe sur le numéro si le titre manque', async () => {
    const service = new CreationCoursDocumentService();
    const archive = zipSync({
      'ppt/presentation.xml': strToU8(
        '<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><p:sldIdLst><p:sldId r:id="rId1"/><p:sldId r:id="rId2"/></p:sldIdLst></p:presentation>',
      ),
      'ppt/_rels/presentation.xml.rels': strToU8(
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="slides/slide1.xml"/></Relationships>',
      ),
      'ppt/slides/slide1.xml': strToU8(
        '<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:sp><p:nvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:r><a:t>Introduction</a:t></a:r></a:p></p:txBody></p:sp></p:sld>',
      ),
    });

    const modules = await service.extrairePlanPowerPoint(new File([archive], 'cours.pptx'));

    expect(modules[0].lecons.map((lecon) => lecon.titre)).toEqual([
      'Introduction',
      'Diapositive 2',
    ]);
  });

  it('reprend les noms des feuilles visibles dans XLSX', async () => {
    const service = new CreationCoursDocumentService();
    const archive = zipSync({
      'xl/workbook.xml': strToU8(
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheets><sheet name="Accueil" sheetId="1"/><sheet name="Archive" sheetId="2" state="hidden"/></sheets></workbook>',
      ),
    });

    const modules = await service.extrairePlanExcel(new File([archive], 'cours.xlsx'));

    expect(modules[0].lecons.map((lecon) => lecon.titre)).toEqual(['Accueil']);
  });
});
