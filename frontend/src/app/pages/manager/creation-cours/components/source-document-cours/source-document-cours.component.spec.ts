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

  it('permet d’enregistrer un document GED vérifié sans structure importée', () => {
    const component = new SourceDocumentCoursComponent();
    component.modeLienGed = true;
    component.formatDocumentGed = 'pdf';
    component.pdfUrl = 'http://ged.example/ged/open-files/uploads%2Fcours.pdf';

    expect(component.peutEnregistrerCours).toBe(true);

    component.formatDocumentGed = null;
    expect(component.peutEnregistrerCours).toBe(false);
  });
});
