import '@angular/compiler';
import { SimpleChange } from '@angular/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ParcoursDocumentCoursComponent } from './parcours-document-cours.component';
import { CreationCoursDocxPreviewService } from '../../services/documents/docx/creation-cours-docx-preview.service';
import { CreationCoursHelpersService } from '../../services/structure/creation-cours-helpers.service';
import { CreationCoursPdfOutlineService } from '../../services/documents/pdf/creation-cours-pdf-outline.service';
import { CreationCoursSelectionService } from '../../services/structure/creation-cours-selection.service';
import { CreationCoursDocumentService } from '../../services/documents/creation-cours-document.service';
import { PptxViewerLoaderService } from '../../../../../shared/pptx-viewer-loader.service';

const creerParcours = (
  docxPreview: Partial<CreationCoursDocxPreviewService> = {},
  pdfOutline: Partial<CreationCoursPdfOutlineService> = {},
) =>
  new ParcoursDocumentCoursComponent(
    docxPreview as CreationCoursDocxPreviewService,
    pdfOutline as CreationCoursPdfOutlineService,
    new CreationCoursHelpersService(),
    new CreationCoursSelectionService(),
    new CreationCoursDocumentService(),
    { preload: vi.fn() } as unknown as PptxViewerLoaderService,
  );

afterEach(() => {
  vi.useRealTimers();
});

describe('ParcoursDocumentCoursComponent', () => {
  it('affiche les notifications en flottant puis les masque après cinq secondes', () => {
    vi.useFakeTimers();
    const component = creerParcours();

    component.messageExtractionPdf = 'Page ajoutée.';
    component.ngOnChanges({
      messageExtractionPdf: new SimpleChange('', component.messageExtractionPdf, true),
    });
    expect(component.notificationFlottante).toBe('Page ajoutée.');
    expect(component.notificationFlottanteEstErreur).toBe(false);
    vi.advanceTimersByTime(4999);
    expect(component.notificationFlottante).toBe('Page ajoutée.');
    vi.advanceTimersByTime(1);
    expect(component.notificationFlottante).toBe('');

    component.erreurSauvegarde = 'Échec de la sauvegarde.';
    component.ngOnChanges({
      erreurSauvegarde: new SimpleChange('', component.erreurSauvegarde, true),
    });
    expect(component.notificationFlottante).toBe('Échec de la sauvegarde.');
    expect(component.notificationFlottanteEstErreur).toBe(true);
    vi.advanceTimersByTime(5000);
    expect(component.notificationFlottante).toBe('');
  });

  it('importe automatiquement le plan extrait du PDF sélectionné', async () => {
    const modules = [
      {
        code: '01',
        titre: 'Module PDF',
        lecons: [
          {
            code: '01.1',
            titre: 'Chapitre PDF',
            complete: false,
            contenu: '',
            sousChapitres: [],
          },
        ],
      },
    ];
    const extrairePlanPdf = vi.fn().mockResolvedValue({ modules, erreur: null });
    const component = creerParcours({}, { extrairePlanPdf });
    const documentSelectionne = vi.fn();
    const planImporte = vi.fn();
    component.documentSelectionne.subscribe(documentSelectionne);
    component.planImporte.subscribe(planImporte);
    const fichier = new File(['pdf'], 'cours.pdf', { type: 'application/pdf' });

    component.selectionnerDocument(fichier);
    await vi.waitFor(() => expect(component.chargementPlanPdf).toBe(false));

    expect(documentSelectionne).toHaveBeenCalledWith(fichier);
    expect(extrairePlanPdf).toHaveBeenCalledWith(fichier);
    expect(component.nombreElementsPlanPdf).toBe(1);
    expect(planImporte).toHaveBeenCalledWith(modules);
  });

  it('propose les documents importés et signale le choix depuis le lecteur', () => {
    const component = creerParcours();
    const firstFile = new File(['pdf-a'], 'cours-a.pdf');
    const secondFile = new File(['pdf-b'], 'cours-b.pdf');
    const selection = vi.fn();
    vi.spyOn(component, 'ouvrirFichierLocal').mockResolvedValue();
    component.sourcesDocuments = [
      { fichier: firstFile, modules: [] },
      { fichier: secondFile, modules: [] },
    ];
    component.documentSelection = firstFile;
    component.documentApercuSelectionne.subscribe(selection);

    expect(component.indexDocumentSelectionne).toBe('0');
    component.selectionnerDocumentApercu({
      target: { value: '1' },
    } as unknown as Event);

    expect(component.documentSelection).toBe(secondFile);
    expect(selection).toHaveBeenCalledWith(secondFile);
  });

  it('importe toute la table des matières DOCX sans créer de leçons à partir des pages', () => {
    const component = creerParcours();
    component.documentSelection = new File(['docx'], 'cours.docx');
    const tableDesMatieres = [
      {
        code: '01',
        titre: 'Module DOCX',
        lecons: [
          {
            code: '01.1',
            titre: 'Introduction',
            complete: false,
            contenu: '<p>Un</p>',
            pagePdf: 1,
          },
          { code: '01.2', titre: 'Procédure', complete: false, contenu: '<p>Deux</p>', pagePdf: 2 },
        ],
      },
    ];
    component.planPdfExtrait = tableDesMatieres;
    const planImporte = vi.fn();
    component.planImporte.subscribe(planImporte);

    component.importerPlan();

    expect(planImporte).toHaveBeenCalledOnce();
    expect(planImporte.mock.calls[0][0][0].titre).toBe('Module DOCX');
    expect(
      planImporte.mock.calls[0][0][0].lecons.map((lecon: { titre: string }) => lecon.titre),
    ).toEqual(['Introduction', 'Procédure']);
    expect(
      planImporte.mock.calls[0][0][0].lecons.every(
        (lecon: { titre: string }) => !lecon.titre.startsWith('Page '),
      ),
    ).toBe(true);
  });

  it('importe les pages DOCX sans ouvrir automatiquement leur édition', () => {
    const plan = [
      {
        code: '01',
        titre: 'Document DOCX',
        lecons: [
          {
            code: '01.1',
            titre: 'Page 1',
            complete: false,
            contenu: '<p>Contenu de la page</p>',
            pagePdf: 1,
          },
        ],
      },
    ];
    const preparerApercu = vi.fn(
      (_file: File, onSuccess: Parameters<CreationCoursDocxPreviewService['preparerApercu']>[1]) =>
        onSuccess({
          planPdfExtrait: plan,
          modeExtractionDocx: 'pages' as const,
          nombrePagesDocx: 1,
          sourceNumerosPagesDocx: 'page_breaks' as const,
          documentApercu: new File(['docx'], 'cours.docx'),
        }),
    );
    const component = creerParcours({ preparerApercu });
    const planImporte = vi.fn();
    const modifierDocument = vi.fn();
    component.planImporte.subscribe(planImporte);
    component.modifierDocument.subscribe(modifierDocument);

    component.selectionnerDocument(new File(['docx'], 'cours.docx'));

    expect(component.planPdfExtrait).toEqual(plan);
    expect(planImporte).toHaveBeenCalledOnce();
    expect(modifierDocument).not.toHaveBeenCalled();
    expect(component.erreurPlanPdf).toBe('');
  });

  it('importe automatiquement les onglets d’un classeur Excel local', async () => {
    const component = creerParcours();
    const modules = [
      {
        code: '01',
        titre: 'Classeur',
        lecons: [
          { code: '01.1', titre: 'Résumé', complete: false, contenu: '' },
          { code: '01.2', titre: 'Données', complete: false, contenu: '' },
        ],
      },
    ];
    vi.spyOn((component as any).documentService, 'extrairePlanExcel').mockResolvedValue(modules);
    const planImporte = vi.fn();
    component.planImporte.subscribe(planImporte);

    component.selectionnerDocument(new File(['xlsx'], 'cours.xlsx'));
    await vi.waitFor(() => expect(planImporte).toHaveBeenCalledOnce());

    expect(component.planPdfExtrait).toEqual(modules);
    expect(
      planImporte.mock.calls[0][0][0].lecons.map((lecon: { titre: string }) => lecon.titre),
    ).toEqual(['Résumé', 'Données']);
    expect(component.documentSelectionPeutExtraire).toBe(false);
  });

  it('n’ouvre pas automatiquement l’éditeur DOCX après analyse', () => {
    const plan = [
      {
        code: '01',
        titre: 'Document DOCX',
        lecons: [{ code: '01.1', titre: 'Chapitre', complete: false, contenu: '' }],
      },
    ];
    const preparerApercu = vi.fn(
      (_file: File, onSuccess: Parameters<CreationCoursDocxPreviewService['preparerApercu']>[1]) =>
        onSuccess({
          planPdfExtrait: plan,
          modeExtractionDocx: 'headings' as const,
          nombrePagesDocx: 1,
          sourceNumerosPagesDocx: 'table_of_contents' as const,
          documentApercu: new File(['docx'], 'cours-a.docx'),
        }),
    );
    const component = creerParcours({ preparerApercu });
    const fichierA = new File(['docx-a'], 'cours-a.docx');
    const modifierDocument = vi.fn();
    component.modifierDocument.subscribe(modifierDocument);

    component.selectionnerDocument(fichierA);

    expect(component.planPdfExtrait).toEqual(plan);
    expect(modifierDocument).not.toHaveBeenCalled();
  });

  it('ouvre un PPTX local dans le lecteur PowerPoint', async () => {
    const component = creerParcours();
    const fichier = new File(['pptx-bytes'], 'presentation-locale.pptx');
    component.documentSelection = fichier;
    const apercuDemande = vi.fn();
    component.pptxApercuDocumentDemandee.subscribe(apercuDemande);

    await component.ouvrirFichierLocal();

    expect(apercuDemande).toHaveBeenCalledWith(await fichier.arrayBuffer());
    expect(component.erreurApercuDocument).toBe('');
    expect(component.chargementApercuDocument).toBe(false);
  });

  it('ouvre un PDF local dans le lecteur PDF', async () => {
    const component = creerParcours();
    const fichier = new File(['%PDF'], 'document-local.pdf', { type: 'application/pdf' });
    component.documentSelection = fichier;
    const apercuDemande = vi.fn();
    component.pdfApercuDocumentDemandee.subscribe(apercuDemande);

    await component.ouvrirFichierLocal();

    expect(apercuDemande).toHaveBeenCalledWith(fichier);
  });

  it('ouvre un DOCX local dans son aperçu', async () => {
    const component = creerParcours();
    component.documentSelection = new File(['docx-bytes'], 'document-local.docx');
    const apercuDemande = vi.fn();
    component.docxApercuDemandee.subscribe(apercuDemande);

    await component.ouvrirFichierLocal();

    expect(apercuDemande).toHaveBeenCalledOnce();
  });

  it('ouvre un XLSX local dans son aperçu', async () => {
    const component = creerParcours();
    const fichier = new File(['xlsx-bytes'], 'tableur-local.xlsx');
    component.documentSelection = fichier;
    const apercuDemande = vi.fn();
    component.xlsxApercuDemandee.subscribe(apercuDemande);

    await component.ouvrirFichierLocal();

    expect(apercuDemande).toHaveBeenCalledWith(fichier);
    expect(component.erreurApercuDocument).toBe('');
  });

  it('signale les formats locaux non pris en charge', async () => {
    const component = creerParcours();
    component.documentSelection = new File(['csv-bytes'], 'tableur.csv');

    await component.ouvrirFichierLocal();

    expect(component.erreurApercuDocument).toContain('PDF, DOCX, PPTX ou XLSX');
  });

  it('associe une page DOCX déposée au module choisi avec son contenu', () => {
    const component = creerParcours();
    component.vue = 'docx';
    component.ciblesRognage = [{ code: '01.1', titre: 'Procédure' }];
    component.cibleNavigationPdfCode = '01.1';
    (component as any).docxViewer = {
      exporterContenuPage: vi.fn(() => '<p>Page entière</p>'),
    };
    const pageImportee = vi.fn();
    component.pageEntiereDeposee.subscribe(pageImportee);
    const event = {
      dataTransfer: {
        types: ['application/x-lumimind-page'],
        getData: vi.fn(() => '2'),
      },
      preventDefault: vi.fn(),
    } as unknown as DragEvent;

    component.deposerPageDansPanneau(event);

    expect(pageImportee).toHaveBeenCalledWith({
      cibleCode: '01.1',
      page: 2,
      contenuHtml: '<p>Page entière</p>',
    });
  });

  it('demande une confirmation applicative avant de remplacer une structure existante', () => {
    const component = creerParcours();
    const planImporte = vi.fn();
    component.modules = [
      {
        code: '01',
        titre: 'Structure existante',
        lecons: [],
      },
    ];
    component.planPdfExtrait = [
      {
        code: '01',
        titre: 'Nouvelle structure',
        lecons: [
          {
            code: '01.1',
            titre: 'Chapitre',
            complete: false,
            contenu: '',
            sousChapitres: [],
          },
        ],
      },
    ];
    component.planImporte.subscribe(planImporte);

    component.importerPlan();

    expect(component.confirmationRemplacementOuverte).toBe(true);
    expect(planImporte).not.toHaveBeenCalled();

    component.confirmerRemplacement();

    expect(component.confirmationRemplacementOuverte).toBe(false);
    expect(planImporte).toHaveBeenCalledOnce();
  });

  it('retrouve l’identité source de l’élément choisi dans la structure', () => {
    const component = creerParcours();
    component.ciblesRognage = [
      { code: '01.1', titre: 'Cible', idSource: 'source-lesson-1' },
      { code: '01.2', titre: 'Destinataire', idSource: 'source-lesson-2' },
    ];
    component.selectionCode = '01.1';
    component.cibleNavigationPdfCode = '01.2';

    expect(component.idSourceNavigationPdf).toBe('source-lesson-1');
  });

  it('émet le destinataire choisi sans changer la source affichée', () => {
    const component = creerParcours();
    component.ciblesRognage = [
      { code: '01.1', titre: 'Chapitre' },
      { code: '01.2', titre: 'Autre chapitre' },
    ];
    component.selectionCode = '01.1';
    const selection = vi.fn();
    component.cibleRedirectionChange.subscribe(selection);

    component.selectionnerCibleRedirection({
      target: { value: '01.2' },
    } as unknown as Event);

    expect(selection).toHaveBeenCalledWith('01.2');
    expect(component.selectionCode).toBe('01.1');
  });

  it('accepte une page déposée sur le destinataire du panneau droit', () => {
    const component = creerParcours();
    component.ciblesRognage = [{ code: '01.2', titre: 'Destinataire' }];
    component.cibleNavigationPdfCode = '01.2';
    const pageDeposee = vi.fn();
    component.pageEntiereDeposee.subscribe(pageDeposee);
    const dataTransfer = {
      types: ['application/x-lumimind-page'],
      getData: vi.fn(() => '23'),
    };
    const dragOver = {
      dataTransfer,
      preventDefault: vi.fn(),
    } as unknown as DragEvent;
    const drop = {
      dataTransfer,
      preventDefault: vi.fn(),
    } as unknown as DragEvent;

    component.autoriserDepotPage(dragOver);
    component.deposerPageDansPanneau(drop);

    expect(dragOver.preventDefault).toHaveBeenCalledOnce();
    expect(pageDeposee).toHaveBeenCalledWith({ cibleCode: '01.2', page: 23 });
  });

  it('émet le nouvel ordre des pages et rognages après un déplacement', () => {
    const component = creerParcours();
    component.cibleNavigationPdfCode = '01.1';
    component.toutesLesRognages = [
      { id: 'page-1', cibleCode: '01.1', cibleTitre: 'Chapitre', page: 1 },
      { id: 'crop-2', cibleCode: '01.1', cibleTitre: 'Chapitre', page: 2 },
      { id: 'page-3', cibleCode: '01.1', cibleTitre: 'Chapitre', page: 3 },
    ];
    const ordreChange = vi.fn();
    component.ordreRognagesChange.subscribe(ordreChange);

    component.reordonnerRognages({
      previousIndex: 0,
      currentIndex: 2,
    } as never);

    expect(ordreChange).toHaveBeenCalledWith(['crop-2', 'page-3', 'page-1']);
  });

  it('prépare le plan DOCX et conserve le document pour son aperçu navigateur', () => {
    const documentApercu = new File(['docx'], 'cours.docx');
    const preview = {
      planPdfExtrait: [
        {
          code: '01',
          titre: 'Module DOCX',
          lecons: [
            {
              code: '01.1',
              titre: 'Chapitre DOCX',
              complete: false,
              contenu: '',
              sousChapitres: [],
            },
          ],
        },
      ],
      modeExtractionDocx: 'headings' as const,
      nombrePagesDocx: 2,
      sourceNumerosPagesDocx: 'table_of_contents' as const,
      documentApercu,
    };
    const preparerApercu = vi.fn((_file: File, success: (result: typeof preview) => void) => {
      success(preview);
    });
    const component = creerParcours({ preparerApercu });
    const documentApercuChange = vi.fn();
    component.documentApercuChange.subscribe(documentApercuChange);
    const fichier = new File(['docx'], 'cours.docx');

    component.selectionnerDocument(fichier);

    expect(preparerApercu).toHaveBeenCalledWith(
      fichier,
      expect.any(Function),
      expect.any(Function),
    );
    expect(component.planPdfExtrait).toEqual(preview.planPdfExtrait);
    expect(component.modeExtractionDocx).toBe('headings');
    expect(component.nombrePagesDocx).toBe(2);
    expect(component.sourceNumerosPagesDocx).toBe('table_of_contents');
    expect(documentApercuChange).toHaveBeenNthCalledWith(1, null);
    expect(documentApercuChange).toHaveBeenLastCalledWith(documentApercu);
  });
});
