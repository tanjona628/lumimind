import '@angular/compiler';
import { SimpleChange } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ParcoursDocumentCoursComponent } from './parcours-document-cours.component';
import { CreationCoursDocxPreviewService } from '../../services/documents/docx/creation-cours-docx-preview.service';
import { CreationCoursHelpersService } from '../../services/structure/creation-cours-helpers.service';
import { CreationCoursPdfOutlineService } from '../../services/documents/pdf/creation-cours-pdf-outline.service';
import { CreationCoursSelectionService } from '../../services/structure/creation-cours-selection.service';
import { CreationCoursLienGedService } from '../../services/documents/creation-cours-lien-ged.service';
import { ApiService } from '../../../../../services/api/api.services';

const creerParcours = (
  docxPreview: Partial<CreationCoursDocxPreviewService> = {},
  pdfOutline: Partial<CreationCoursPdfOutlineService> = {},
) =>
  new ParcoursDocumentCoursComponent(
    docxPreview as CreationCoursDocxPreviewService,
    pdfOutline as CreationCoursPdfOutlineService,
    new CreationCoursHelpersService(),
    new CreationCoursSelectionService(),
    new CreationCoursLienGedService({} as unknown as ApiService),
    { setTranslation: vi.fn(), use: vi.fn() } as unknown as TranslateService,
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

  it('sélectionne un PDF, extrait son plan et émet la structure à importer', async () => {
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
    component.importerPlan();

    expect(documentSelectionne).toHaveBeenCalledWith(fichier);
    expect(extrairePlanPdf).toHaveBeenCalledWith(fichier);
    expect(component.nombreElementsPlanPdf).toBe(1);
    expect(planImporte).toHaveBeenCalledWith(modules);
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

  it('signale un DOCX sans structure hiérarchisée au lieu de créer des leçons de pages', () => {
    const preparerApercu = vi.fn(
      (_file: File, onSuccess: Parameters<CreationCoursDocxPreviewService['preparerApercu']>[1]) =>
        onSuccess({
          planPdfExtrait: [],
          modeExtractionDocx: 'headings' as const,
          nombrePagesDocx: 4,
          sourceNumerosPagesDocx: 'page_breaks' as const,
          documentApercu: new File(['docx'], 'cours.docx'),
        }),
    );
    const component = creerParcours({ preparerApercu });

    component.selectionnerDocument(new File(['docx'], 'cours.docx'));

    expect(component.planPdfExtrait).toEqual([]);
    expect(component.erreurPlanPdf).toContain('Aucune table des matières hiérarchisée');
  });

  it('ouvre le DOCX GED avec docx-preview sans conversion PDF', async () => {
    const component = creerParcours();
    const fichierDocx = new File(['docx'], 'document.docx');
    const obtenirApercuPdf = vi.spyOn((component as any).lienGed, 'obtenirApercuPdf');
    component.modeLienGed = true;
    component.pdfUrl = 'https://ged.example/document.docx';
    (component as any).documentGedAnalyse = {
      file: fichierDocx,
      format: 'docx',
    };
    const documentApercuChange = vi.fn();
    const docxApercuDemande = vi.fn();
    component.documentApercuChange.subscribe(documentApercuChange);
    component.docxApercuGedDemande.subscribe(docxApercuDemande);

    await component.afficherApercuDocumentGed();

    expect(obtenirApercuPdf).not.toHaveBeenCalled();
    expect(documentApercuChange).toHaveBeenCalledWith(fichierDocx);
    expect(docxApercuDemande).toHaveBeenCalledOnce();
    expect(component.chargementApercuDocument).toBe(false);
  });

  it('ouvre un PDF GED chargé depuis un lien avec chemin encodé', async () => {
    const component = creerParcours();
    const fichierPdf = new File(['%PDF-1.7'], 'document.pdf', {
      type: 'application/pdf',
    });
    component.modeLienGed = true;
    component.pdfUrl =
      'http://192.168.12.172:3000/ged/open-files/uploads%2FDOCUMENTS%2FEXTERNE%2Fcours.pdf';
    (component as any).documentGedAnalyse = {
      file: fichierPdf,
      format: 'pdf',
    };
    const apercuDemande = vi.fn();
    component.pdfApercuGedDemande.subscribe(apercuDemande);

    await component.afficherApercuDocumentGed();

    expect(apercuDemande).toHaveBeenCalledWith(fichierPdf);
    expect(component.chargementApercuDocument).toBe(false);
  });

  it('permet d’enregistrer un lien GED PDF depuis son aperçu sans structure', () => {
    const component = creerParcours();
    component.vue = 'pdf';
    component.modeLienGed = true;
    component.formatDocumentGed = 'pdf';
    component.pdfUrl = 'https://ged.example/cours.pdf';

    expect(component.peutEnregistrerLienPdf).toBe(true);

    component.modeLienGed = false;
    expect(component.peutEnregistrerLienPdf).toBe(false);
  });

  it('ouvre le PPTX GED avec ses octets d’origine plutôt qu’une conversion PDF', async () => {
    const component = creerParcours();
    const fichierPptx = new File(['pptx-bytes'], 'presentation.pptx');
    component.modeLienGed = true;
    component.pdfUrl = 'https://ged.example/presentation.pptx';
    (component as any).documentGedAnalyse = { file: fichierPptx, format: 'pptx' };
    const apercuDemande = vi.fn();
    component.pptxApercuGedDemande.subscribe(apercuDemande);

    await component.afficherApercuDocumentGed();

    expect(apercuDemande).toHaveBeenCalledWith(await fichierPptx.arrayBuffer());
    expect(component.chargementApercuDocument).toBe(false);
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
    vi.spyOn((component as any).lienGed, 'extrairePlanExcel').mockResolvedValue(modules);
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

  it('importe automatiquement le plan PowerPoint GED avec des numéros de diapositives', async () => {
    const component = creerParcours();
    const fichier = new File(['pptx'], 'cours.pptx');
    const modules = [
      {
        code: '01',
        titre: 'Cours',
        lecons: [{ code: '01.1', titre: 'Diapositive 1', complete: false, contenu: '' }],
      },
    ];
    vi.spyOn((component as any).lienGed, 'chargerDocument').mockResolvedValue({
      file: fichier,
      format: 'pptx',
    });
    vi.spyOn((component as any).lienGed, 'extrairePlanPowerPoint').mockResolvedValue(modules);
    const planImporte = vi.fn();
    component.planImporte.subscribe(planImporte);
    component.modeLienGed = true;
    component.pdfUrl = 'https://ged.example/cours.pptx';

    await component.analyserLienGed();

    expect(planImporte).toHaveBeenCalledOnce();
    expect(planImporte.mock.calls[0][0][0].lecons[0].titre).toBe('Diapositive 1');
    expect(component.formatDocumentGed).toBe('pptx');
    expect(component.chargementPlanPdf).toBe(false);
  });

  it('ouvre un XLSX GED dans le lecteur Excel sans conversion PDF', async () => {
    const component = creerParcours();
    const fichierXlsx = new File(['xlsx-bytes'], 'tableur.xlsx');
    const obtenirApercuPdf = vi.spyOn((component as any).lienGed, 'obtenirApercuPdf');
    component.modeLienGed = true;
    component.pdfUrl = 'https://ged.example/tableur.xlsx';
    (component as any).documentGedAnalyse = { file: fichierXlsx, format: 'xlsx' };
    const apercuDemande = vi.fn();
    component.xlsxApercuGedDemande.subscribe(apercuDemande);

    await component.afficherApercuDocumentGed();

    expect(obtenirApercuPdf).not.toHaveBeenCalled();
    expect(apercuDemande).toHaveBeenCalledWith(fichierXlsx);
    expect(component.chargementApercuDocument).toBe(false);
  });

  it('ouvre un PPTX local dans le lecteur PowerPoint', async () => {
    const component = creerParcours();
    const fichier = new File(['pptx-bytes'], 'presentation-locale.pptx');
    component.modeLienGed = true;
    component.documentSelection = fichier;
    const apercuDemande = vi.fn();
    component.pptxApercuGedDemande.subscribe(apercuDemande);

    await component.ouvrirFichierLocal();

    expect(apercuDemande).toHaveBeenCalledWith(await fichier.arrayBuffer());
    expect(component.erreurApercuDocument).toBe('');
    expect(component.chargementApercuDocument).toBe(false);
  });

  it('ouvre un PDF local dans le lecteur PDF', async () => {
    const component = creerParcours();
    const fichier = new File(['%PDF'], 'document-local.pdf', { type: 'application/pdf' });
    component.modeLienGed = true;
    component.documentSelection = fichier;
    const apercuDemande = vi.fn();
    component.pdfApercuGedDemande.subscribe(apercuDemande);

    await component.ouvrirFichierLocal();

    expect(apercuDemande).toHaveBeenCalledWith(fichier);
  });

  it('ouvre un DOCX local dans son aperçu', async () => {
    const component = creerParcours();
    component.modeLienGed = true;
    component.documentSelection = new File(['docx-bytes'], 'document-local.docx');
    const apercuDemande = vi.fn();
    component.docxApercuGedDemande.subscribe(apercuDemande);

    await component.ouvrirFichierLocal();

    expect(apercuDemande).toHaveBeenCalledOnce();
  });

  it('ouvre un XLSX local dans son aperçu', async () => {
    const component = creerParcours();
    component.modeLienGed = true;
    const fichier = new File(['xlsx-bytes'], 'tableur-local.xlsx');
    component.documentSelection = fichier;
    const apercuDemande = vi.fn();
    component.xlsxApercuGedDemande.subscribe(apercuDemande);

    await component.ouvrirFichierLocal();

    expect(apercuDemande).toHaveBeenCalledWith(fichier);
    expect(component.erreurApercuDocument).toBe('');
  });

  it('ouvre un XLSX local sans activer le mode GED', async () => {
    const component = creerParcours();
    const fichier = new File(['xlsx-bytes'], 'tableur-local.xlsx');
    component.documentSelection = fichier;
    const apercuDemande = vi.fn();
    component.xlsxApercuGedDemande.subscribe(apercuDemande);

    await component.ouvrirFichierLocal();

    expect(apercuDemande).toHaveBeenCalledWith(fichier);
  });

  it('signale les formats locaux non pris en charge', async () => {
    const component = creerParcours();
    component.modeLienGed = true;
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
