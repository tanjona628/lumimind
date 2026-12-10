import '@angular/compiler';
import { JSDOM } from 'jsdom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { of } from 'rxjs';

import { CreationCoursPage } from './creation-cours.page';
import { ArborescenceService } from './services/structure/arborescence.service';
import { CreationCoursCoordinatorService } from './services/workflow/creation-cours-coordinator.service';
import { CreationCoursHelpersService } from './services/structure/creation-cours-helpers.service';
import { CreationCoursPdfPreviewService } from './services/documents/pdf/creation-cours-pdf-preview.service';
import { CreationCoursPersistenceService } from './services/persistence/creation-cours-persistence.service';
import { CreationCoursRognageService } from './services/documents/pdf/creation-cours-rognage.service';
import { CreationCoursPdfWorkflowService } from './services/documents/pdf/creation-cours-pdf-workflow.service';
import { CreationCoursPdfViewerService } from './services/documents/pdf/creation-cours-pdf-viewer.service';
import { CreationCoursPdfPageRangeService } from './services/documents/pdf/creation-cours-pdf-page-range.service';

vi.mock('dompurify', () => ({
  default: { sanitize: (value: string) => value },
}));

const createPage = (
  coursSavingService: unknown = {},
  course: Record<string, unknown> = { id: 'course-existing', modules: [] },
) => {
  const api = {
    getProcessus: vi.fn(() => of([])),
    getCoursePdf: vi.fn(() => of(new Blob(['pdf']))),
  } as any;
  const coordinator = new CreationCoursCoordinatorService(
    { getCourse: vi.fn(() => of(course)) } as any,
    coursSavingService as any,
    new CreationCoursPersistenceService(),
  );
  const pdfPreview = new CreationCoursPdfPreviewService(api);
  const pdfWorkflow = new CreationCoursPdfWorkflowService(new CreationCoursRognageService());
  const sanitizer = {
    bypassSecurityTrustResourceUrl: vi.fn((value: string) => value),
    sanitize: vi.fn((_context: unknown, value: string) => value),
  } as any;

  return new CreationCoursPage(
    new ArborescenceService(),
    coordinator,
    new CreationCoursHelpersService(),
    pdfPreview,
    pdfWorkflow,
    new CreationCoursPdfViewerService(api, sanitizer),
    { markForCheck: vi.fn() } as any,
  );
};

describe('CreationCoursPage', () => {
  let page: CreationCoursPage;

  beforeEach(() => {
    vi.stubGlobal('DOMParser', new JSDOM('').window.DOMParser);
    page = createPage();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('autorise le remplacement après une nouvelle sélection, même du même document', async () => {
    const modulesExtraits = [{
      code: '01',
      titre: 'Module PDF',
      pagePdf: 2,
      lecons: [{
        code: '01.1',
        titre: 'Chapitre PDF',
        pagePdf: 3,
        complete: false,
        contenu: '',
        sousChapitres: [],
      }],
    }];
    const fichier = new File(['contenu PDF original'], 'cours.pdf', { type: 'application/pdf' });
    page.selectionnerDocument(fichier);
    page.importerPlanPdfDansArborescence(modulesExtraits);

    expect(page.modules).toMatchObject(modulesExtraits);
    expect(page.modulesTableDesMatieres).toMatchObject(modulesExtraits);
    expect(page.modulesTableDesMatieres).not.toBe(modulesExtraits);
    expect(page.modulesTableDesMatieres[0].lecons).not.toBe(modulesExtraits[0].lecons);
    expect(page.modules[0].idSource).toBeTruthy();
    expect(page.modulesTableDesMatieres[0].idSource).toBe(page.modules[0].idSource);
    expect(page.modules[0].lecons[0].idSource).toBe(page.modulesTableDesMatieres[0].lecons[0].idSource);
    expect(page.selectionCode).toBe('01.1');
    expect(page.arborescenceValidee).toBe(false);
    expect(page.peutRemplacerArborescence).toBe(false);

    page.selectionnerDocument(
      new File(['contenu PDF original'], 'cours.pdf', { type: 'application/pdf' }),
    );
    expect(page.peutRemplacerArborescence).toBe(true);
    expect(page.modulesTableDesMatieres).toEqual([]);

    const nouvelleStructure = [{ ...modulesExtraits[0], titre: 'Structure réimportée' }];
    page.importerPlanPdfDansArborescence(nouvelleStructure);
    expect(page.modules).toMatchObject(nouvelleStructure);
    expect(page.modulesTableDesMatieres).toMatchObject(nouvelleStructure);
    expect(page.modulesGestion).toEqual([]);
    expect(page.modeWorkspaceInitial).toBe('source');
    expect(page.peutRemplacerArborescence).toBe(false);
  });

  it('résout le chapitre sélectionné dans la structure de création manuelle', () => {
    page.modeCreation = 'manuelle';
    page.modulesGestion = [{
      code: '01',
      titre: 'Module 1',
      lecons: [{
        code: '01.1',
        titre: 'Chapitre 1',
        complete: false,
        contenu: '',
      }],
    }];
    page.selectionCode = '01.1';

    expect(page.modeCreationManuelle).toBe(true);
    expect(page.leconSelectionnee?.titre).toBe('Chapitre 1');
  });

  it('ne traite pas un cours PDF enregistré comme une création manuelle', () => {
    page.modeCreation = 'manuelle';
    page.pdfUrl = '/lumimind/api/courses/123e4567-e89b-12d3-a456-426614174000/pdf';

    expect(page.modeCreationManuelle).toBe(false);
    expect(page.peutRognerPdf).toBe(true);
  });

  it('enregistre le contenu dans un module manuel sans chapitre', () => {
    page.modeCreation = 'manuelle';
    page.modulesGestion = [{ code: '01', titre: 'Module 1', lecons: [] }];
    page.selectionCode = '01';

    page.mettreAJourContenu('<p>Contenu du module</p>');

    expect(page.modulesGestion[0].contenu).toBe('<p>Contenu du module</p>');
    expect(page.leconSelectionnee?.contenu).toBe('<p>Contenu du module</p>');
  });

  it('change le document affiché dans le lecteur en rechargeant sa table des matières', () => {
    const firstFile = new File(['PDF A'], 'cours-a.pdf');
    const secondFile = new File(['PDF B'], 'cours-b.pdf');
    page.selectionnerDocument(firstFile);
    page.modules = [{
      code: 'A',
      titre: 'Module A',
      contenu: '<p>Contenu du module</p>',
      lecons: [{
        code: 'A.1',
        titre: 'Chapitre A',
        contenu: '<p>Contenu de la leçon</p>',
        complete: false,
        sousChapitres: [{
          code: 'A.1.1',
          titre: 'Sous-chapitre',
          contenu: '<p>Contenu imbriqué</p>',
          complete: false,
        }],
      }],
    }];
    page.selectionnerDocument(secondFile);
    page.modules = [{
      code: 'B',
      titre: 'Module B',
      lecons: [{ code: 'B.1', titre: 'Chapitre B', contenu: '', complete: false }],
    }];
    page.modeWorkspaceInitial = 'pdf';

    page.selectionnerDocumentDepuisApercu(firstFile);

    expect(page.documentSelection).toBe(firstFile);
    expect(page.modules[0].titre).toBe('Module A');
    expect(page.modules[0].contenu).toBe('');
    expect(page.modules[0].lecons[0].contenu).toBe('');
    expect(page.modules[0].lecons[0].sousChapitres?.[0].contenu).toBe('');
    expect(page.modules[0].lecons[0].sousChapitres?.[0].titre).toBe('Sous-chapitre');
    expect(page.modeWorkspaceInitial).toBe('pdf');
    expect(page.sourcesDocuments.map((source) => source.fichier.name)).toEqual([
      'cours-a.pdf',
      'cours-b.pdf',
    ]);
  });

  it('adapte la vue au format choisi dans la liste du lecteur', () => {
    const excel = new File(['XLSX'], 'cours.xlsx');
    const pdf = new File(['PDF'], 'cours.pdf');
    page.selectionnerDocument(excel);
    page.modeWorkspaceInitial = 'xlsx';

    page.selectionnerDocumentDepuisApercu(pdf);

    expect(page.documentSelection).toBe(pdf);
    expect(page.modeWorkspaceInitial).toBe('pdf');
  });

  it('conserve le mode aperçu lors de l’import automatique du plan du document', () => {
    page.modeWorkspaceInitial = 'pdf';

    page.importerPlanPdfDansArborescence([{
      code: '01',
      titre: 'Module PDF',
      lecons: [],
    }]);

    expect(page.modeWorkspaceInitial).toBe('pdf');
  });

  it('supprime un document importé et sélectionne le suivant', () => {
    const firstFile = new File(['PDF A'], 'cours-a.pdf');
    const secondFile = new File(['PDF B'], 'cours-b.pdf');
    page.selectionnerDocument(firstFile);
    page.selectionnerDocument(secondFile);

    page.supprimerDocumentImporte(secondFile);

    expect(page.documentsSelectionnes).toEqual([firstFile]);
    expect(page.documentSelection).toBe(firstFile);
    expect(page.sourcesDocuments.map((source) => source.fichier.name)).toEqual(['cours-a.pdf']);
  });

  it('ouvre le lecteur PDF avec les documents enregistrés du cours', () => {
    const course = {
      id: 'course-multi',
      titre: 'Cours multi-document',
      modules: [],
      documents: [
        {
          id: 'document-a',
          nom: 'support-a.pdf',
          format: 'pdf',
          source_modules: [],
        },
        {
          id: 'document-b',
          nom: 'support-b.pdf',
          format: 'pdf',
          source_modules: [],
        },
      ],
    };
    const page = createPage(
      { chargerDocument: vi.fn((_: string, id: string) => of(new Blob([id]))) },
      course,
    );
    page.courseId = 'course-multi';

    page.ngOnInit();

    expect(page.modeWorkspaceInitial).toBe('pdf');
    expect(page.pdfApercuDocument?.name).toBe('support-a.pdf');
    expect(page.sourcesDocuments.map(({ fichier }) => fichier.name)).toEqual([
      'support-a.pdf',
      'support-b.pdf',
    ]);
  });

  it('ajoute un nouveau document sans remplacer le PDF principal ni sa table des matières', () => {
    const courseId = '123e4567-e89b-12d3-a456-426614174000';
    const course = {
      id: courseId,
      titre: 'Consigne existante',
      processus_id: 'processus-1',
      pdf_url: `/api/courses/${courseId}/pdf`,
      source_modules: [{
        id: 'source-module',
        titre: 'Table des matières existante',
        ordre: 1,
        page_pdf: 1,
        lecons: [{
          id: 'source-lesson',
          titre: 'Ancien chapitre',
          ordre: 1,
          contenu_texte: null,
          sous_chapitres: [],
        }],
      }],
      modules: [{
        id: 'course-module',
        titre: 'Consigne conservée',
        ordre: 1,
        lecons: [{
          id: 'course-lesson',
          titre: 'Chapitre conservé',
          ordre: 1,
          statut: 'BROUILLON',
          contenu_texte: '<p>Contenu existant</p>',
          sous_chapitres: [],
        }],
      }],
    };
    const sauvegarder = vi.fn(() => of({ cours: course, lecons: [] }));
    const sauvegarderPdf = vi.fn(() => of(course));
    const sauvegarderDocument = vi.fn(() => of({ id: 'document-ajoute' }));
    page = createPage({
      chargerPdf: vi.fn(() => of(new Blob(['PDF existant']))),
      sauvegarder,
      sauvegarderPdf,
      sauvegarderDocument,
    }, course);
    page.courseId = courseId;
    page.ngOnInit();

    const nouveauDocument = new File(['nouveau PDF'], 'annexe.pdf', {
      type: 'application/pdf',
    });
    page.selectionnerDocument(nouveauDocument);
    page.importerPlanPdfDansArborescence([{
      code: '02',
      titre: 'Table des matières annexe',
      lecons: [{ code: '02.1', titre: 'Nouveau chapitre', complete: false, contenu: '' }],
    }]);
    page.processus = 'processus-1';
    page.sauvegarderCours();

    expect(page.modeDocumentsMultiples).toBe(true);
    expect(page.modulesGestion[0].titre).toBe('Consigne conservée');
    expect(sauvegarder).toHaveBeenCalledWith(
      expect.objectContaining({
        pdf_url: `/api/courses/${courseId}/pdf`,
        source_modules: [expect.objectContaining({ titre: 'Table des matières existante' })],
        modules: [expect.objectContaining({ titre: 'Consigne conservée' })],
      }),
      courseId,
    );
    expect(sauvegarderPdf).not.toHaveBeenCalled();
    expect(sauvegarderDocument).toHaveBeenCalledWith(
      courseId,
      nouveauDocument,
      [expect.objectContaining({ titre: 'Table des matières annexe' })],
    );
  });

  it('ne demande pas de remplacer la structure quand on revient à un document déjà analysé', () => {
    const fichierA = new File(['A'], 'document-a.pdf', { type: 'application/pdf' });
    const fichierB = new File(['B'], 'document-b.pdf', { type: 'application/pdf' });
    const planA = [{
      code: '01',
      titre: 'Structure A',
      lecons: [{ code: '01.1', titre: 'Chapitre A', complete: false, contenu: '' }],
    }];
    const planB = [{
      code: '02',
      titre: 'Structure B',
      lecons: [{ code: '02.1', titre: 'Chapitre B', complete: false, contenu: '' }],
    }];

    page.selectionnerDocument(fichierA);
    page.importerPlanPdfDansArborescence(planA);
    page.selectionnerDocument(fichierB);
    page.importerPlanPdfDansArborescence(planB);
    page.selectionnerDocument(fichierA);

    expect(page.peutRemplacerArborescence).toBe(false);
    expect(page.modules[0].titre).toBe('Structure A');
    expect(page.modulesTableDesMatieres).toEqual([]);
  });

  it('applique les changements de structure émis par le workspace', () => {
    const modules = [{
      code: '01',
      titre: 'Module',
      lecons: [{ code: '01.1', titre: 'Chapitre', complete: false, contenu: '' }],
    }];

    page.recevoirChangementArborescence({
      modules,
      selectionCode: '01.1',
    });

    expect(page.modules).toEqual(modules);
    expect(page.selectionCode).toBe('01.1');
    expect(page.arborescenceValidee).toBe(false);
  });

  it('conserve l’import et le rognage des PDF locaux dans le mode Documents', () => {
    page.modeCreation = 'pdf';
    page.documentSelection = new File(['PDF'], 'cours.pdf', { type: 'application/pdf' });
    expect(page.peutRognerPdf).toBe(true);
    expect(page.documentSelectionPeutExtraire).toBe(true);
  });

  it('déplace la sélection vers un sous-chapitre quand le chapitre sélectionné reçoit des enfants', () => {
    page.selectionCode = '01.1';

    page.mettreAJourModules([{
      code: '01',
      titre: 'Module',
      lecons: [{
        code: '01.1',
        titre: 'Chapitre parent',
        complete: false,
        contenu: '',
        sousChapitres: [{
          code: '01.1.1',
          titre: 'Sous-chapitre',
          complete: false,
          contenu: '',
        }],
      }],
    }]);

    expect(page.selectionCode).toBe('01.1.1');
  });

  it('crée un cours manuel à partir du contenu saisi et ne téléverse aucun document', () => {
    const cours = { id: 'course-manuel', modules: [] };
    const sauvegarder = vi.fn(() => of({ cours, lecons: [] }));
    const sauvegarderPdf = vi.fn(() => of(cours));
    page = createPage({ sauvegarder, sauvegarderPdf });
    page.processus = 'processus-1';
    page.titre = 'Formation manuelle';
    const banqueQuestionsDemandee = vi.fn();
    page.banqueQuestionsDemandee.subscribe(banqueQuestionsDemandee);
    page.modules = [{
      code: '01',
      titre: 'Module manuel',
      lecons: [{
        code: '01.1',
        titre: 'Chapitre manuel',
        complete: false,
        contenu: '',
      }],
    }];
    page.selectionCode = '01.1';

    page.mettreAJourContenu('<p>Contenu de la formation</p>');
    page.sauvegarderCours();

    expect(sauvegarder).toHaveBeenCalledWith(expect.objectContaining({
      titre: 'Formation manuelle',
      modules: [expect.objectContaining({
        titre: 'Module manuel',
        lecons: [expect.objectContaining({
          titre: 'Chapitre manuel',
          contenu_texte: '<p>Contenu de la formation</p>',
        })],
      })],
    }));
    expect(sauvegarderPdf).not.toHaveBeenCalled();
    expect(page.sauvegardeEnCours).toBe(false);
    expect(banqueQuestionsDemandee).toHaveBeenCalledWith('course-manuel');
  });

  it('sauvegarde le cours et le document DOCX remis par le parcours documentaire', async () => {
    const cours = {
      id: 'course-docx',
      modules: [{
        id: 'module-docx',
        titre: 'Module DOCX',
        ordre: 1,
        lecons: [{
          id: 'lesson-docx',
          titre: 'Chapitre DOCX',
          ordre: 1,
          statut: 'BROUILLON',
          contenu_texte: '<p>Contenu DOCX</p>',
          sous_chapitres: [],
        }],
      }],
    };
    const sauvegarder = vi.fn(() => of({ cours, lecons: [] }));
    const sauvegarderDocx = vi.fn(() => of({
      ...cours,
      pdf_url: null,
      docx_url: '/api/courses/course-docx/docx',
    }));
    page = createPage({ sauvegarder, sauvegarderDocx });
    page.processus = 'processus-1';
    page.titre = 'Formation DOCX';
    const docx = new File(['docx'], 'formation.docx', {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    });
    page.selectionnerDocument(docx);
    page.documentApercu = docx;
    page.modules = [{
      code: '01',
      titre: 'Module DOCX',
      lecons: [{ code: '01.1', titre: 'Chapitre DOCX', complete: true, contenu: '<p>Texte DOCX</p>' }],
    }];
    page.modulesGestion = structuredClone(page.modules);
    page.selectionCode = '01.1';
    page.sauvegarderCours();

    expect(page.documentPourApercu?.name).toBe('formation.docx');
    expect(sauvegarder).toHaveBeenCalledWith(expect.objectContaining({
      modules: [expect.objectContaining({ titre: 'Module DOCX' })],
    }));
    expect(sauvegarderDocx).toHaveBeenCalledWith('course-docx', docx);
    expect(page.pdfUrl).toBe('');
    expect(page.modeEditionModulesPdf).toBe(false);
    expect(page.modeEditionDocx).toBe(false);
    expect(page.modeWorkspaceInitial).toBe('source');
    expect(page.leconSelectionnee?.code).toBe('01.1');
    expect(page.modulesGestion[0].lecons[0].contenu).toBe('<p>Contenu DOCX</p>');
    expect(page.sauvegardeEnCours).toBe(false);
  });

  it('conserve les chapitres DOCX sans contenu sans afficher la confirmation de rognage PDF', () => {
    const cours = { id: 'course-docx-empty', modules: [] };
    const sauvegarder = vi.fn(() => of({ cours, lecons: [] }));
    const sauvegarderDocx = vi.fn(() => of(cours));
    page = createPage({ sauvegarder, sauvegarderDocx });
    page.processus = 'processus-1';
    page.titre = 'Formation DOCX';
    const docx = new File(['docx'], 'formation.docx', {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    });
    page.selectionnerDocument(docx);
    page.documentApercu = docx;
    page.modules = [{
      code: '01',
      titre: 'Introduction',
      lecons: [{ code: '01.1', titre: 'Contenu', complete: false, contenu: '' }],
    }];
    page.modulesGestion = structuredClone(page.modules);

    page.sauvegarderCours();

    expect(page.afficherConfirmationSuppression).toBe(false);
    expect(sauvegarder).toHaveBeenCalledWith(expect.objectContaining({
      modules: [expect.objectContaining({
        titre: 'Introduction',
        lecons: [expect.objectContaining({ titre: 'Contenu', contenu_texte: '' })],
      })],
    }));
    expect(sauvegarderDocx).toHaveBeenCalledWith('course-docx-empty', docx);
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
          { code: '01.1', titre: 'Chapitre extrait', complete: true, contenu: '<p>Texte</p>', pagePdf: 4 },
        ],
      },
    ];
    page.modulesGestion = structuredClone(page.modules);

    page.sauvegarderCours();

    expect(sauvegarder).toHaveBeenCalledOnce();
    expect(sauvegarderPdf).toHaveBeenCalledWith('course-123', page.documentSelection);
    expect(page.erreurSauvegarde).toBe('');
  });

  it('enregistre un PDF directement et ouvre le lecteur PDF sans passer par le rognage', () => {
    const cours = {
      id: '123e4567-e89b-12d3-a456-426614174000',
      pdf_url: '/api/courses/123e4567-e89b-12d3-a456-426614174000/pdf',
      modules: [],
    } as any;
    const sauvegarder = vi.fn(() => of({ cours, lecons: [] }));
    const sauvegarderPdf = vi.fn(() => of(cours));
    page = createPage({ sauvegarder, sauvegarderPdf });
    page.processus = 'processus-1';
    page.titre = 'Formation PDF';
    const fichier = new File(['pdf'], 'formation.pdf', { type: 'application/pdf' });
    page.documentSelection = fichier;
    page.modules = [
      {
        code: '01',
        titre: 'Module extrait',
        lecons: [{ code: '01.1', titre: 'Chapitre extrait', complete: false, contenu: '' }],
      },
    ];
    const ouvrirPdf = vi.spyOn(page, 'ouvrirPdfCours').mockImplementation(() => {});

    page.sauvegarderPdfDirectement();

    expect(sauvegarder).toHaveBeenCalledWith(
      expect.objectContaining({
        pdf_url: null,
        modules: [
          expect.objectContaining({
            titre: 'Module extrait',
            lecons: [expect.objectContaining({ titre: 'Chapitre extrait', contenu_texte: '' })],
          }),
        ],
      }),
    );
    expect(sauvegarderPdf).toHaveBeenCalledWith(cours.id, fichier);
    expect(page.modeWorkspaceInitial).toBe('pdf');
    expect(page.modeEditionModulesPdf).toBe(false);
    expect(ouvrirPdf).toHaveBeenCalledOnce();
  });

  it('met à jour un cours existant avec le contenu manuel modifié', () => {
    const cours = { id: 'course-existing', modules: [] };
    const sauvegarder = vi.fn(() => of({ cours, lecons: [] }));
    page = createPage({ sauvegarder });
    page.processus = 'processus-1';
    page.titre = 'Cours existant';
    page.coursEnregistreId = 'course-existing';
    page.modules = [{
      code: '01',
      titre: 'Module',
      lecons: [{
        code: '01.1',
        titre: 'Chapitre',
        complete: false,
        contenu: '',
      }],
    }];
    page.selectionCode = '01.1';

    page.mettreAJourContenu('<p>Contenu révisé</p>');
    page.sauvegarderCours();

    expect(sauvegarder).toHaveBeenCalledWith(expect.objectContaining({
      modules: [expect.objectContaining({
        lecons: [expect.objectContaining({ contenu_texte: '<p>Contenu révisé</p>' })],
      })],
    }), 'course-existing');
    expect(page.sauvegardeEnCours).toBe(false);
  });

  it('demande confirmation avant de retirer les chapitres vides à la sauvegarde', () => {
    const cours = { id: 'course-with-empty-items', modules: [] };
    const sauvegarder = vi.fn(() => of({ cours, lecons: [] }));
    page = createPage({ sauvegarder });
    page.processus = 'processus-1';
    page.titre = 'Formation';
    page.documentSelection = new File(['pdf'], 'source.pdf', { type: 'application/pdf' });
    page.modulesGestion = [{
      code: '01',
      titre: 'Module',
      lecons: [
        { code: '01.1', titre: 'Chapitre utilisé', contenu: '<p>Texte</p>', complete: true },
        { code: '01.2', titre: 'Chapitre importé vide', contenu: '', complete: false },
      ],
    }];

    page.sauvegarderCours();

    expect(page.afficherConfirmationSuppression).toBe(true);
    expect(page.elementsSansContenu).toEqual(['Module > Chapitre importé vide']);
    expect(sauvegarder).not.toHaveBeenCalled();

    page.confirmerSuppressionEtSauvegarder();

    expect(page.afficherConfirmationSuppression).toBe(false);
    expect(sauvegarder).toHaveBeenCalledWith(expect.objectContaining({
      modules: [expect.objectContaining({
        lecons: [expect.objectContaining({ titre: 'Chapitre utilisé' })],
      })],
    }));
  });

  it('applique le nouvel ordre des rognages au contenu déjà intégré', () => {
    const rognagePage = {
      id: 'page-1',
      type: 'page' as const,
      ordre: 1,
      cibleCode: '01.1',
      cibleTitre: 'Chapitre',
      page: 1,
      contenuHtml: '<p>Page</p>',
      integre: true,
    };
    const rognageZone = {
      id: 'zone-2',
      type: 'rognage' as const,
      ordre: 2,
      cibleCode: '01.1',
      cibleTitre: 'Chapitre',
      page: 2,
      contenuHtml: '<p>Zone</p>',
      integre: true,
    };
    const modules: any = [{
      code: '01',
      titre: 'Module',
      lecons: [{
        code: '01.1',
        titre: 'Chapitre',
        complete: true,
        contenu: '<div data-rognage-id="page-1"><p>Page</p></div><div data-rognage-id="zone-2"><p>Zone</p></div>',
      }],
    }];
    page.rognagesPdf = [rognagePage, rognageZone];
    page.modules = structuredClone(modules);
    page.modulesGestion = structuredClone(modules);

    page.reordonnerRognagesPdf(['zone-2', 'page-1']);

    expect(page.rognagesPdf.map((rognage) => rognage.id)).toEqual(['zone-2', 'page-1']);
    expect(page.modulesGestion[0].lecons[0].contenu.indexOf('data-rognage-id="zone-2"'))
      .toBeLessThan(page.modulesGestion[0].lecons[0].contenu.indexOf('data-rognage-id="page-1"'));
    expect(page.modulesGestion[0].lecons[0].complete).toBe(true);
  });

  it('prépare le PDF de rognage sans sauvegarder le cours', async () => {
    const sauvegarder = vi.fn(() => of({ cours: { id: 'course-123' }, lecons: [] }));
    page = createPage({ sauvegarder });
    const fichier = new File(['pdf'], 'formation.pdf', { type: 'application/pdf' });
    page.documentSelection = fichier;
    const tableDesMatieres = [{
      code: 'TOC',
      titre: 'Table des matières',
      lecons: [{ code: 'TOC.1', titre: 'Chapitre source', complete: false, contenu: '' }],
    }];
    page.modules = tableDesMatieres;
    page.selectionCode = '01.1';
    page.modulesGestion = [
      {
        code: '01',
        titre: 'Module validé',
        lecons: [{ code: '01.1', titre: 'Chapitre', complete: false, contenu: '' }],
      },
    ];
    const rognageConserve = {
      id: 'crop-conserve',
      cibleCode: '01.1',
      cibleTitre: 'Chapitre',
      page: 2,
      zone: { x: 0.1, y: 0.1, largeur: 0.4, hauteur: 0.3 },
      apercu: 'data:image/png;base64,crop',
    };
    page.rognagesPdf = [rognageConserve];
    vi.spyOn((page as any).creationCoursPdfPreviewService, 'obtenirFichierPdf')
      .mockResolvedValue(fichier);

    await page.preparerRognagePdf();
    expect(page.modules).toBe(tableDesMatieres);
    expect(page.selectionCode).toBe('01.1');
    expect(page.fichierSourceExtrait).toBe(fichier);
    expect(page.rognagesPdf).toEqual([rognageConserve]);
    expect(page.elementRognageSelectionne?.titre).toBe('Chapitre');
    expect(page.ciblesRognage.map((cible) => cible.code)).toEqual(['01', '01.1']);
    expect(sauvegarder).not.toHaveBeenCalled();

    expect(page.selectionCode).toBe('01.1');
  });

  it('insère chaque rognage dans le contenu de son élément sans modifier le PDF source', async () => {
    const cours = { id: 'course-123', modules: [] } as any;
    const sauvegarder = vi.fn((_payload: unknown) => of({ cours, lecons: [] }));
    const sauvegarderPdf = vi.fn(() => of(cours));
    page = createPage({ sauvegarder, sauvegarderPdf });
    const fichier = new File(['pdf source'], 'formation.pdf', { type: 'application/pdf' });
    page.processus = 'processus-1';
    page.titre = 'Formation PDF';
    page.documentSelection = fichier;
    page.fichierSourceExtrait = fichier;
    const tableDesMatieresSource = [
      {
        code: 'TOC',
        titre: 'Table des matières complète',
        lecons: [{ code: 'TOC.1', titre: 'Chapitre source', complete: false, contenu: '' }],
      },
    ];
    page.importerPlanPdfDansArborescence(tableDesMatieresSource);
    const tableDesMatieresConservee = page.modulesTableDesMatieres;
    page.modulesGestion = [
      {
        code: '01',
        titre: 'Module validé',
        lecons: [{ code: '01.1', titre: 'Chapitre <A>', complete: false, contenu: '' }],
      },
    ];
    page.rognagesPdf = [
      {
        id: 'crop-1',
        cibleCode: '01.1',
        cibleTitre: 'Chapitre <A>',
        page: 3,
        zone: { x: 0.1, y: 0.1, largeur: 0.5, hauteur: 0.4 },
        apercu: 'data:image/png;base64,aW1hZ2U=',
        contenuHtml: '<table><tr><td>Tableau source</td></tr></table>',
      },
      {
        id: 'page-figure',
        type: 'page',
        ordre: 2,
        cibleCode: '01.1',
        cibleTitre: 'Chapitre <A>',
        page: 4,
      },
      {
        id: 'page-text',
        type: 'page',
        ordre: 3,
        cibleCode: '01.1',
        cibleTitre: 'Chapitre <A>',
        page: 5,
      },
    ];
    const extrairePages = vi.spyOn(
      (page as any).creationCoursCoordinator,
      'extrairePagesPdfCommeContenu',
    ).mockReturnValue(of({
      pages: [
        {
          numero: 4,
          html: '<figure><img src="data:image/png;base64,figure" alt="Figure"><figcaption>Légende</figcaption></figure>',
        },
        { numero: 5, html: '<p>Texte de la page cinq</p>' },
      ],
    }));

    await page.finaliserRognagesPdf();

    expect(extrairePages).toHaveBeenCalledOnce();
    expect(extrairePages).toHaveBeenCalledWith(fichier, [4, 5]);
    expect(page.erreurSauvegarde).toBe('');
    expect(sauvegarder).toHaveBeenCalledWith(expect.objectContaining({
      modules: [expect.objectContaining({
        contenu_texte: '',
        lecons: [expect.objectContaining({
          contenu_texte: expect.stringContaining('Tableau source'),
        })],
      })],
      source_modules: [expect.objectContaining({
        titre: 'Module validé',
        lecons: [expect.objectContaining({ titre: 'Chapitre <A>' })],
      })],
    }));
    expect(sauvegarder.mock.calls[0][0]).toMatchObject({
      modules: [expect.objectContaining({
        lecons: [expect.objectContaining({
          contenu_texte: expect.stringContaining('<img src="data:image/png;base64,figure"'),
        })],
      })],
    });

    expect(sauvegarder.mock.calls[0][0].modules[0].lecons[0].contenu_texte)
      .toContain('Texte de la page cinq');
    expect(sauvegarderPdf).toHaveBeenCalledWith('course-123', fichier);
    expect(page.documentSelection).toBe(fichier);
    expect(page.versionOuvertureEditeur).toBe(1);
    expect(page.modulesTableDesMatieres).toBe(tableDesMatieresConservee);
    expect(page.modulesTableDesMatieres).toMatchObject(tableDesMatieresSource);
  });

  it('associe le contenu d’une page DOCX au chapitre existant sans créer de leçon page', () => {
    page.documentSelection = new File(['docx'], 'formation.docx');
    page.modulesGestion = [{
      code: '01',
      titre: 'Module retenu',
      lecons: [{
        code: '01.1',
        titre: 'Chapitre retenu',
        complete: false,
        contenu: '',
      }],
    }];

    page.ajouterPagePdfCommeContenu({
      cibleCode: '01.1',
      page: 2,
      contenuHtml: '<p>Contenu de la page entière</p>',
    });

    expect(page.rognagesPdf).toHaveLength(1);
    expect(page.rognagesPdf[0]).toMatchObject({
      type: 'page',
      page: 2,
      cibleCode: '01.1',
      contenuHtml: '<p>Contenu de la page entière</p>',
    });
    expect(page.modulesGestion[0].lecons).toHaveLength(1);
    expect(page.modulesGestion[0].lecons[0].titre).toBe('Chapitre retenu');
  });

  it('fige les plages de la table des matières et les met à jour dans les trois arbres par identité source', () => {
    const source = [{
      code: 'TOC.1',
      titre: 'Module source',
      pagePdf: 22,
      pagePdfFin: 65,
      idSource: 'module-source',
      lecons: [{
        code: 'TOC.1.1',
        titre: 'Leçon source',
        pagePdf: 24,
        complete: false,
        contenu: '',
        idSource: 'lesson-source',
      }],
    }, {
      code: 'TOC.2',
      titre: 'Module suivant',
      pagePdf: 98,
      idSource: 'module-next',
      lecons: [],
    }];
    page.modulesTableDesMatieres = source;
    page.modules = [{
      code: '01',
      titre: 'Module réorganisé',
      idSource: 'module-source',
      lecons: [{
        code: '01.1',
        titre: 'Leçon renommée',
        complete: false,
        contenu: '',
        idSource: 'lesson-source',
      }],
    }];
    page.modulesGestion = structuredClone(page.modules);

    page.recevoirPlagesSource(
      new CreationCoursPdfPageRangeService().figerPlagesSource(source, 120),
    );

    expect(page.plagesSourceFigees).toBe(true);
    expect(page.modulesTableDesMatieres[0].pagePdfFin).toBe(97);
    expect(page.modules[0].pagePdfFin).toBe(97);
    expect(page.modulesGestion[0].pagePdfFin).toBe(97);

    page.mettreAJourPlagePagesPdf({
      cibleCode: '01.1',
      idSource: 'lesson-source',
      pageDebut: 30,
      pageFin: 40,
    });

    expect(page.modules[0].lecons[0]).toMatchObject({ pagePdf: 30, pagePdfFin: 40 });
    expect(page.modulesGestion[0].lecons[0]).toMatchObject({ pagePdf: 30, pagePdfFin: 40 });
    expect(page.modulesTableDesMatieres[0].lecons[0]).toMatchObject({ pagePdf: 30, pagePdfFin: 40 });
  });

  it('retire un rognage intégré de la liste et du contenu de la structure', () => {
    page.modules = [{
      code: '01',
      titre: 'Module',
      lecons: [{
        code: '01.1',
        titre: 'Chapitre',
        complete: true,
        contenu: '<p>Texte conservé</p><div data-rognage-id="crop-1"><p>Extrait à retirer</p></div>',
      }],
    }];
    page.modulesGestion = structuredClone(page.modules);
    page.rognagesPdf = [{
      id: 'crop-1',
      cibleCode: '01.1',
      cibleTitre: 'Chapitre',
      page: 2,
      zone: { x: 0, y: 0, largeur: 1, hauteur: 1 },
      apercu: 'data:image/png;base64,crop',
      integre: true,
    }];

    page.supprimerRognagePdf('crop-1');

    expect(page.rognagesPdf).toEqual([]);
    expect(page.modulesGestion[0].lecons[0].contenu).toBe('<p>Texte conservé</p>');
    expect(page.modules[0].lecons[0].contenu).toBe('<p>Texte conservé</p>');
  });
});
