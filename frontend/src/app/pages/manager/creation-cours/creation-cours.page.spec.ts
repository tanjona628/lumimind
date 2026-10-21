import '@angular/compiler';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { of } from 'rxjs';

import { CreationCoursPage } from './creation-cours.page';
import { ArborescenceService } from './services/arborescence.service';
import { CreationCoursHelpersService } from './services/creation-cours-helpers.service';
import { CreationCoursImportService } from './services/creation-cours-import.service';
import { CreationCoursPersistenceService } from './services/creation-cours-persistence.service';
import { CreationCoursSelectionService } from './services/creation-cours-selection.service';

const createPage = (coursSavingService: unknown = {}) => {
  const api = {
    getProcessus: vi.fn(() => of([])),
  } as any;

  return new CreationCoursPage(
    api,
    new ArborescenceService(),
    coursSavingService as any,
    new CreationCoursHelpersService(),
    new CreationCoursImportService(),
    new CreationCoursPersistenceService(),
    new CreationCoursSelectionService(),
    {
      bypassSecurityTrustResourceUrl: vi.fn((value: string) => value),
      sanitize: vi.fn((_context: unknown, value: string) => value),
    } as any,
    { markForCheck: vi.fn() } as any,
  );
};

describe('CreationCoursPage', () => {
  let page: CreationCoursPage;

  beforeEach(() => {
    page = createPage();
  });

  it('ouvre le PDF et se positionne sur la section ciblée quand une leçon a une page PDF', () => {
    page.modules = [
      {
        code: '01',
        titre: 'Module 1',
        pagePdf: 12,
        lecons: [
          {
            code: '01.1',
            titre: 'Chapitre 1',
            pagePdf: 12,
            complete: false,
            contenu: '',
            sousChapitres: [],
          },
        ],
      },
    ];
    page.documentSelection = new File(['pdf'], 'cours.pdf', { type: 'application/pdf' });
    page.pdfUrl = 'https://example.com/cours.pdf';

    page.selectionnerLecon('01.1');

    expect(page.selectionCode).toBe('01.1');
    expect(page.editorOuvert).toBe(false);
    expect(page.pdfOuvert).toBe(true);
  });

  it('trouve la page PDF d’un module via son chapitre même si le module n’a pas de page explicitement renseignée', () => {
    page.modules = [
      {
        code: '01',
        titre: 'Module 1',
        lecons: [
          {
            code: '01.1',
            titre: 'Chapitre 1',
            pagePdf: 18,
            complete: false,
            contenu: '',
            sousChapitres: [
              {
                code: '01.1.1',
                titre: 'Sous-chapitre 1',
                pagePdf: 18,
                complete: false,
                contenu: '',
                sousChapitres: [],
              },
            ],
          },
        ],
      },
    ];
    page.documentSelection = new File(['pdf'], 'cours.pdf', { type: 'application/pdf' });
    page.pdfUrl = 'https://example.com/cours.pdf';

    page.selectionnerLecon('01');

    expect(page.selectionCode).toBe('01');
    expect(page.pdfOuvert).toBe(true);
  });

  it('rafraîchit le lecteur lors du retour d’un chapitre à un autre', () => {
    page.modules = [
      {
        code: '01',
        titre: 'Module 1',
        lecons: [
          { code: '01.1', titre: 'Chapitre 1', pagePdf: 24, complete: false, contenu: '' },
          { code: '01.2', titre: 'Chapitre 2', pagePdf: 64, complete: false, contenu: '' },
        ],
      },
    ];
    page.pdfUrl = 'https://example.com/cours.pdf';

    page.selectionnerLecon('01.2');
    const versionApresChapitreDeux = page.pdfNavigationVersion;
    page.selectionnerLecon('01.1');

    expect(page.pdfUrlSecurisee).toContain('page=24');
    expect(page.pdfNavigationVersion).toBeGreaterThan(versionApresChapitreDeux);
  });

  it('ouvre les pages A4 en cliquant sur un module dans Structure', () => {
    page.modules = [
      { code: '01', titre: 'Module 1', pagePdf: 3, lecons: [] },
    ];
    const chargerApercu = vi
      .spyOn(page as any, 'chargerApercuPagesModule')
      .mockResolvedValue(undefined);

    page.selectionnerModuleStructure('01');

    expect(page.selectionCode).toBe('01');
    expect(page.modeApercuPdf).toBe('pages');
    expect(page.pdfOuvert).toBe(true);
    expect(chargerApercu).toHaveBeenCalledWith('01');
  });

  it('autorise la sauvegarde des chapitres extraits quand le PDF local en est le contenu', () => {
    const cours = { id: 'course-123', modules: [] } as any;
    const sauvegarder = vi.fn(() => of({ cours, lecons: [] }));
    const sauvegarderPdf = vi.fn(() => of(cours));
    page = createPage({ sauvegarder, sauvegarderPdf });
    page.processus = 'processus-1';
    page.titre = 'Formation PDF';
    page.documentSelection = new File(['pdf'], 'formation.pdf', { type: 'application/pdf' });
    page.modules = [
      {
        code: '01',
        titre: 'Module extrait',
        lecons: [
          { code: '01.1', titre: 'Chapitre extrait', complete: false, contenu: '', pagePdf: 4 },
        ],
      },
    ];

    page.sauvegarderCours();

    expect(sauvegarder).toHaveBeenCalledOnce();
    expect(sauvegarderPdf).toHaveBeenCalledWith('course-123', page.documentSelection);
    expect(page.erreurSauvegarde).toBe('');
  });
});
