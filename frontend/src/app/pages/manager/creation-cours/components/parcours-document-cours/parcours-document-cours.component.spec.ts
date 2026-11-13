import '@angular/compiler';
import { SimpleChange } from '@angular/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ParcoursDocumentCoursComponent } from './parcours-document-cours.component';
import { CreationCoursDocxPreviewService } from '../../services/documents/docx/creation-cours-docx-preview.service';
import { CreationCoursHelpersService } from '../../services/structure/creation-cours-helpers.service';
import { CreationCoursPdfOutlineService } from '../../services/documents/pdf/creation-cours-pdf-outline.service';
import { CreationCoursSelectionService } from '../../services/structure/creation-cours-selection.service';

const creerParcours = (
  docxPreview: Partial<CreationCoursDocxPreviewService> = {},
  pdfOutline: Partial<CreationCoursPdfOutlineService> = {},
) => new ParcoursDocumentCoursComponent(
  docxPreview as CreationCoursDocxPreviewService,
  pdfOutline as CreationCoursPdfOutlineService,
  new CreationCoursHelpersService(),
  new CreationCoursSelectionService(),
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
    const modules = [{
      code: '01',
      titre: 'Module PDF',
      lecons: [{
        code: '01.1',
        titre: 'Chapitre PDF',
        complete: false,
        contenu: '',
        sousChapitres: [],
      }],
    }];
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

  it('demande une confirmation applicative avant de remplacer une structure existante', () => {
    const component = creerParcours();
    const planImporte = vi.fn();
    component.modules = [{
      code: '01',
      titre: 'Structure existante',
      lecons: [],
    }];
    component.planPdfExtrait = [{
      code: '01',
      titre: 'Nouvelle structure',
      lecons: [{
        code: '01.1',
        titre: 'Chapitre',
        complete: false,
        contenu: '',
        sousChapitres: [],
      }],
    }];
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
      planPdfExtrait: [{
        code: '01',
        titre: 'Module DOCX',
        lecons: [{
          code: '01.1',
          titre: 'Chapitre DOCX',
          complete: false,
          contenu: '',
          sousChapitres: [],
        }],
      }],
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

    expect(preparerApercu).toHaveBeenCalledWith(fichier, expect.any(Function), expect.any(Function));
    expect(component.planPdfExtrait).toEqual(preview.planPdfExtrait);
    expect(component.modeExtractionDocx).toBe('headings');
    expect(component.nombrePagesDocx).toBe(2);
    expect(component.sourceNumerosPagesDocx).toBe('table_of_contents');
    expect(documentApercuChange).toHaveBeenNthCalledWith(1, null);
    expect(documentApercuChange).toHaveBeenLastCalledWith(documentApercu);
  });
});
