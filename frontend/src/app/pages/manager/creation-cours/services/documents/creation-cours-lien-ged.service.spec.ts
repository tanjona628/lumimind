import '@angular/compiler';
import { JSDOM } from 'jsdom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { of, throwError } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { ApiService } from '../../../../../services/api/api.services';
import { CreationCoursLienGedService } from './creation-cours-lien-ged.service';

describe('CreationCoursLienGedService', () => {
  beforeEach(() => {
    vi.stubGlobal('DOMParser', new JSDOM('').window.DOMParser);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('charge le lien via le relais GED de l’API', async () => {
    const api = {
      getGedDocument: vi.fn(() => of(new Blob(['pdf'], { type: 'application/pdf' }))),
    };
    const service = new CreationCoursLienGedService(api as unknown as ApiService);

    const document = await service.chargerDocument('https://ged.example/cours.pdf');

    expect(document.format).toBe('pdf');
    expect(document.file.name).toBe('cours.pdf');
    expect(api.getGedDocument).toHaveBeenCalledWith('https://ged.example/cours.pdf');
  });

  it('accepte un lien PDF GED dont le chemin et le nom contiennent des caractères encodés', async () => {
    const api = {
      getGedDocument: vi.fn(() => of(new Blob(['%PDF-1.7'], { type: 'application/pdf' }))),
    };
    const service = new CreationCoursLienGedService(api as unknown as ApiService);
    const url =
      'http://192.168.12.172:3000/ged/open-files/uploads%2FDOCUMENTS%2FEXTERNE%2Fcours%2FProc%C3%A9dure%20Tri.pdf';

    const document = await service.chargerDocument(url);

    expect(document.format).toBe('pdf');
    expect(document.file.name).toBe('Procédure Tri.pdf');
    expect(api.getGedDocument).toHaveBeenCalledWith(url);
  });

  it('récupère un PDF de prévisualisation pour le lecteur', async () => {
    const api = {
      getGedDocumentPdf: vi.fn(() => of(new Blob(['%PDF-1.7'], { type: 'application/pdf' }))),
    };
    const service = new CreationCoursLienGedService(api as unknown as ApiService);

    const pdf = await service.obtenirApercuPdf('https://ged.example/cours.xlsx');

    expect(pdf.name).toBe('document.pdf');
    expect(pdf.type).toBe('application/pdf');
    expect(api.getGedDocumentPdf).toHaveBeenCalledWith('https://ged.example/cours.xlsx');
  });

  it('affiche le détail de refus renvoyé par le relais GED', async () => {
    const api = {
      getGedDocument: vi.fn(() =>
        throwError(
          () =>
            new HttpErrorResponse({
              status: 404,
              error: new Blob([
                JSON.stringify({ detail: 'Le document est introuvable dans la GED.' }),
              ]),
            }),
        ),
      ),
    };
    const service = new CreationCoursLienGedService(api as unknown as ApiService);

    await expect(service.chargerDocument('https://ged.example/cours.pdf')).rejects.toThrow(
      'Le document est introuvable dans la GED.',
    );
  });

  it('ne demande pas à l’API de récupérer une URL qui ne vient pas en HTTP(S)', async () => {
    const api = { getGedDocument: vi.fn(() => of(new Blob())) };
    const service = new CreationCoursLienGedService(api as unknown as ApiService);

    await expect(service.chargerDocument('javascript:alert(1)')).rejects.toThrow(
      'Le lien doit utiliser HTTP ou HTTPS',
    );
    expect(api.getGedDocument).not.toHaveBeenCalled();
  });

  it('utilise le numéro de chaque diapositive comme titre PPTX', async () => {
    const service = new CreationCoursLienGedService({} as unknown as ApiService);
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
      'Diapositive 1',
      'Diapositive 2',
    ]);
  });

  it('reprend les noms des feuilles visibles dans XLSX', async () => {
    const service = new CreationCoursLienGedService({} as unknown as ApiService);
    const archive = zipSync({
      'xl/workbook.xml': strToU8(
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheets><sheet name="Accueil" sheetId="1"/><sheet name="Archive" sheetId="2" state="hidden"/></sheets></workbook>',
      ),
    });

    const modules = await service.extrairePlanExcel(new File([archive], 'cours.xlsx'));

    expect(modules[0].lecons.map((lecon) => lecon.titre)).toEqual(['Accueil']);
  });
});
