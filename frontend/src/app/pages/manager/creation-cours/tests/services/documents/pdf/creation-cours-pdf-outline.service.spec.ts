import '@angular/compiler';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CreationCoursPdfOutlineService } from '../../../../services/documents/pdf/creation-cours-pdf-outline.service';
import { structureContientModuleEtChapitre } from '../../../../creation-cours.models';

const pdfjsMock = vi.hoisted(() => ({
  GlobalWorkerOptions: { workerSrc: '' },
  getDocument: vi.fn(),
}));

vi.mock('pdfjs-dist', () => pdfjsMock);

describe('CreationCoursPdfOutlineService', () => {
  let service: CreationCoursPdfOutlineService;

  beforeEach(() => {
    service = new CreationCoursPdfOutlineService();
    vi.stubGlobal('document', { baseURI: 'http://localhost/' });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('utilise les libellés de page intégrés comme table des matières en l’absence de signets', async () => {
    const pdf = {
      numPages: 3,
      getOutline: vi.fn().mockResolvedValue(null),
      getPageLabels: vi.fn().mockResolvedValue(['i', 'ii', '1']),
    };
    const task = {
      promise: Promise.resolve(pdf),
      destroy: vi.fn().mockResolvedValue(undefined),
    };
    pdfjsMock.getDocument.mockReturnValue(task);

    const resultat = await service.extrairePlanPdf(new File([], 'support.pdf'));

    expect(resultat).toMatchObject({
      lectureSeule: false,
      erreur: null,
      modules: [
        {
          titre: 'Pagination — pages 1 à 3',
          pagePdf: 1,
          pagePdfFin: 3,
          lecons: [
            { titre: 'Page i', pagePdf: 1 },
            { titre: 'Page ii', pagePdf: 2 },
            { titre: 'Page 1', pagePdf: 3 },
          ],
        },
      ],
    });
    expect(task.destroy).toHaveBeenCalledOnce();
  });

  it('génère une entrée pour chaque page sans signets ni libellés intégrés', async () => {
    const pdf = {
      numPages: 4,
      getOutline: vi.fn().mockResolvedValue([]),
      getPageLabels: vi.fn().mockResolvedValue(null),
    };
    const task = {
      promise: Promise.resolve(pdf),
      destroy: vi.fn().mockResolvedValue(undefined),
    };
    pdfjsMock.getDocument.mockReturnValue(task);

    const resultat = await service.extrairePlanPdf(new File([], 'support.pdf'));

    expect(resultat).toMatchObject({
      lectureSeule: false,
      erreur: null,
      modules: [
        {
          titre: 'Pagination — pages 1 à 4',
          pagePdf: 1,
          pagePdfFin: 4,
          lecons: [
            { titre: 'Page 1', pagePdf: 1, pagePdfFin: 1 },
            { titre: 'Page 2', pagePdf: 2, pagePdfFin: 2 },
            { titre: 'Page 3', pagePdf: 3, pagePdfFin: 3 },
            { titre: 'Page 4', pagePdf: 4, pagePdfFin: 4 },
          ],
        },
      ],
    });
    expect(task.destroy).toHaveBeenCalledOnce();
  });

  it('crée aussi des entrées pour les pages sans étiquette intégrée', async () => {
    const pdf = {
      numPages: 3,
      getOutline: vi.fn().mockResolvedValue(null),
      getPageLabels: vi.fn().mockResolvedValue(['i']),
    };
    pdfjsMock.getDocument.mockReturnValue({
      promise: Promise.resolve(pdf),
      destroy: vi.fn().mockResolvedValue(undefined),
    });

    const resultat = await service.extrairePlanPdf(new File([], 'support.pdf'));

    expect(resultat.modules?.[0].lecons.map((lecon) => lecon.titre)).toEqual([
      'Page i',
      'Page 2',
      'Page 3',
    ]);
  });

  it('crée des chapitres par page pour les signets sans sous-chapitres', async () => {
    const pdf = {
      numPages: 8,
      getOutline: vi.fn().mockResolvedValue([
        { title: 'QCM LUMI-MIND', dest: [0], items: [] },
        { title: 'Merci pour votre attention', dest: [7], items: [] },
      ]),
      getPageLabels: vi.fn().mockResolvedValue(null),
    };
    pdfjsMock.getDocument.mockReturnValue({
      promise: Promise.resolve(pdf),
      destroy: vi.fn().mockResolvedValue(undefined),
    });

    const resultat = await service.extrairePlanPdf(new File([], 'Prez-QCM.pdf'));

    expect(resultat).toMatchObject({
      tableDesMatieresDetectee: true,
      modules: [
        {
          titre: 'QCM LUMI-MIND',
          pagePdf: 1,
          pagePdfFin: 7,
          lecons: Array.from({ length: 7 }, (_, index) => ({
            titre: `Page ${index + 1}`,
            pagePdf: index + 1,
          })),
        },
        {
          titre: 'Merci pour votre attention',
          pagePdf: 8,
          pagePdfFin: 8,
          lecons: [{ titre: 'Page 8', pagePdf: 8 }],
        },
      ],
    });
    expect(structureContientModuleEtChapitre(resultat.modules ?? [])).toBe(true);
  });
});
