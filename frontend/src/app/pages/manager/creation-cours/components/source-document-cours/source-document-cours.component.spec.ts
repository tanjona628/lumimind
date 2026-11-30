import '@angular/compiler';
import { describe, expect, it, vi } from 'vitest';
import { SourceDocumentCoursComponent } from './source-document-cours.component';

describe('SourceDocumentCoursComponent', () => {
  it('conserve la table des matières DOCX complète dans les sources retenues', () => {
    const component = new SourceDocumentCoursComponent();
    component.documentSelectionEstDocx = true;
    component.planPdfExtrait = [
      {
        code: '01',
        titre: 'Document',
        lecons: [
          { code: '01.1', titre: 'Introduction', complete: false, contenu: '', pagePdf: 1 },
          { code: '01.2', titre: 'Procédure', complete: false, contenu: '', pagePdf: 2 },
        ],
      },
    ];
    const importerPlan = vi.fn();
    component.importerPlan.subscribe(importerPlan);

    component.demanderImportPlan();

    expect(importerPlan).toHaveBeenCalledOnce();
  });

  it('exige une structure de cours pour autoriser l’enregistrement', () => {
    const component = new SourceDocumentCoursComponent();
    expect(component.peutEnregistrerCours).toBe(false);

    component.structureSuffisante = true;
    expect(component.peutEnregistrerCours).toBe(true);
  });

  it('n’autorise l’enregistrement direct du PDF qu’après son extraction', () => {
    const component = new SourceDocumentCoursComponent();
    component.structureSuffisante = true;
    component.documentSelectionEstPdf = true;
    component.planPdfExtrait = [
      {
        code: '01',
        titre: 'Module PDF',
        lecons: [{ code: '01.1', titre: 'Chapitre PDF', contenu: '', complete: false }],
      },
    ];

    expect(component.peutEnregistrerCours).toBe(false);

    component.peutRemplacerArborescence = false;
    expect(component.peutEnregistrerCours).toBe(true);

    component.chargementPlanPdf = true;
    expect(component.peutEnregistrerCours).toBe(false);
  });

  it('autorise l’enregistrement en lecture seule d’un PDF sans table ni pagination', () => {
    const component = new SourceDocumentCoursComponent();
    component.documentSelectionEstPdf = true;
    component.documentPdfSansStructure = true;
    component.planPdfExtrait = [];

    expect(component.peutEnregistrerCours).toBe(true);

    component.chargementPlanPdf = true;
    expect(component.peutEnregistrerCours).toBe(false);
  });

  it('transmet tous les fichiers choisis en une seule sélection multiple', () => {
    const component = new SourceDocumentCoursComponent();
    const files = [new File(['A'], 'a.pdf'), new File(['B'], 'b.docx')];
    const input = {
      files,
      value: 'files',
    } as unknown as HTMLInputElement;
    const selection = vi.fn();
    component.documentSelectionne.subscribe(selection);

    component.selectionnerFichier({ target: input } as unknown as Event);

    expect(selection.mock.calls.map(([file]) => file)).toEqual(files);
    expect(input.value).toBe('');
  });

  it('ne supprime un document qu’après confirmation', () => {
    const component = new SourceDocumentCoursComponent();
    const file = new File(['PDF'], 'support.pdf');
    const suppression = vi.fn();
    component.supprimerDocument.subscribe(suppression);

    component.demanderSuppressionDocument(file);

    expect(suppression).not.toHaveBeenCalled();
    expect(component.documentSuppressionDemandee).toBe(file);

    component.confirmerSuppressionDocument();

    expect(suppression).toHaveBeenCalledWith(file);
    expect(component.documentSuppressionDemandee).toBeNull();
  });

  it('annule la demande de suppression sans supprimer le document', () => {
    const component = new SourceDocumentCoursComponent();
    const file = new File(['PDF'], 'support.pdf');
    const suppression = vi.fn();
    component.supprimerDocument.subscribe(suppression);
    component.demanderSuppressionDocument(file);

    component.annulerSuppressionDocument();

    expect(suppression).not.toHaveBeenCalled();
    expect(component.documentSuppressionDemandee).toBeNull();
  });
});
