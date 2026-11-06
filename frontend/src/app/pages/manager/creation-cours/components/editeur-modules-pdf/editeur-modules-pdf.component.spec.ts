import '@angular/compiler';
import { describe, expect, it, vi } from 'vitest';
import { CreationCoursModuleEditorService } from '../../services/workflow/creation-cours-module-editor.service';
import { CreationCoursPdfPreviewService } from '../../services/documents/pdf/creation-cours-pdf-preview.service';
import { EditeurModulesPdfComponent } from './editeur-modules-pdf.component';

const moduleCours = {
  id: 'module-1',
  code: '01',
  titre: 'Module 1',
  lecons: [],
};

const creerComposant = () => {
  const api = {
    getCoursePdf: vi.fn(),
    getCourseModulePage: vi.fn(),
    uploadCourseModulePage: vi.fn(),
  };
  const moduleEditor = new CreationCoursModuleEditorService(api as any);
  const pdfPreview = new CreationCoursPdfPreviewService(api as any);
  const component = new EditeurModulesPdfComponent(
    moduleEditor,
    pdfPreview,
    { markForCheck: vi.fn() } as any,
  );
  return { component, moduleEditor, pdfPreview };
};

describe('EditeurModulesPdfComponent', () => {
  it('prépare le contenu du module sélectionné pour TinyMCE', async () => {
    const { component, moduleEditor } = creerComposant();
    const preparerContenu = vi.spyOn(moduleEditor, 'preparerContenu').mockResolvedValue({
      contenuEditeur: '<p>Pages du module</p>',
    });
    component.coursId = 'course-1';
    component.modulesGestion = [moduleCours];
    component.modules = [moduleCours];
    component.selectionCode = '01';

    component.ngOnChanges({
      selectionCode: {
        currentValue: '01',
        previousValue: '',
        firstChange: true,
        isFirstChange: () => true,
      },
    });
    await Promise.resolve();

    expect(preparerContenu).toHaveBeenCalledWith(
      moduleCours,
      'course-1',
      expect.any(Function),
    );
    expect(component.contenuEditeur).toBe('<p>Pages du module</p>');
    expect(component.chargement).toBe(false);
  });

  it('ne neutralise pas le chargement quand le PDF et le module arrivent ensemble', async () => {
    const { component, pdfPreview } = creerComposant();
    const module = { ...moduleCours, pagePdf: 1 };
    vi.spyOn(pdfPreview, 'genererApercuPagesModule').mockResolvedValue({
      code: '01',
      titre: 'Module 1',
      pageDebut: 1,
      pageFin: 1,
      pages: [],
    });
    component.coursId = 'course-1';
    component.modules = [module];
    component.modulesGestion = [module];
    component.documentSelection = new File(['pdf'], 'cours.pdf', { type: 'application/pdf' });
    component.selectionCode = '01';

    component.ngOnChanges({
      selectionCode: {
        currentValue: '01',
        previousValue: '',
        firstChange: true,
        isFirstChange: () => true,
      },
      modules: {
        currentValue: [module],
        previousValue: [],
        firstChange: true,
        isFirstChange: () => true,
      },
      documentSelection: {
        currentValue: component.documentSelection,
        previousValue: null,
        firstChange: true,
        isFirstChange: () => true,
      },
    });

    await vi.waitFor(() => expect(component.chargement).toBe(false));

    expect(component.erreur).toBe('');
    expect(pdfPreview.genererApercuPagesModule).toHaveBeenCalledOnce();
  });

  it('synchronise le contenu persistant dans les deux arbres après édition', () => {
    const { component, moduleEditor } = creerComposant();
    vi.spyOn(moduleEditor, 'rendrePersistant').mockReturnValue('<p>Contenu sauvegardé</p>');
    component.selectionCode = '01';
    component.modules = [moduleCours];
    component.modulesGestion = [moduleCours];
    const modulesChange = vi.spyOn(component.modulesChange, 'emit');

    component.mettreAJourContenu('<p>Contenu temporaire</p>');

    expect(modulesChange).toHaveBeenCalledWith({
      modules: [{ ...moduleCours, contenu: '<p>Contenu sauvegardé</p>' }],
      modulesGestion: [{ ...moduleCours, contenu: '<p>Contenu sauvegardé</p>' }],
    });
  });

  it('charge le HTML du chapitre rogné sans marqueur et sans générer les pages du module', async () => {
    const { component, moduleEditor, pdfPreview } = creerComposant();
    const chapitre = {
      code: '01.1',
      titre: 'Chapitre rogné',
      complete: false,
      contenu: '<p><strong>Texte rogné modifiable</strong></p>',
    };
    const module = { ...moduleCours, lecons: [chapitre] };
    component.coursId = 'course-1';
    component.modulesGestion = [module];
    component.modules = [module];
    component.selectionCode = chapitre.code;
    const preparerContenu = vi.spyOn(moduleEditor, 'preparerContenu');
    const chargerApercu = vi.spyOn(pdfPreview, 'chargerApercuModule');

    component.ngOnChanges({
      selectionCode: {
        currentValue: chapitre.code,
        previousValue: '',
        firstChange: true,
        isFirstChange: () => true,
      },
    });
    await vi.waitFor(() => expect(component.contenuEditeur).toContain('Texte rogné modifiable'));

    expect(preparerContenu).toHaveBeenCalledWith(chapitre, 'course-1', expect.any(Function));
    expect(chargerApercu).not.toHaveBeenCalled();
    expect(component.erreur).toBe('');
  });

  it('ignore le contenu arrivé en retard après la sélection d’un autre chapitre', async () => {
    const { component, moduleEditor } = creerComposant();
    const chapitreA = {
      code: '01.1',
      titre: 'Chapitre A',
      complete: false,
      contenu: '<figure data-rognage="true"></figure>',
    };
    const chapitreB = {
      code: '01.2',
      titre: 'Chapitre B',
      complete: false,
      contenu: '<figure data-rognage="true"></figure>',
    };
    component.modulesGestion = [{
      ...moduleCours,
      lecons: [chapitreA, chapitreB],
    }];
    let terminerA!: (contenu: { contenuEditeur: string }) => void;
    vi.spyOn(moduleEditor, 'preparerContenu').mockImplementation((element) =>
      new Promise((resolve) => {
        if (element === chapitreA) terminerA = resolve;
        else resolve({ contenuEditeur: '<p>Contenu B</p>' });
      }),
    );

    component.selectionCode = chapitreA.code;
    component.ngOnChanges({
      selectionCode: {
        currentValue: chapitreA.code,
        previousValue: '',
        firstChange: true,
        isFirstChange: () => true,
      },
    });
    component.selectionCode = chapitreB.code;
    component.ngOnChanges({
      selectionCode: {
        currentValue: chapitreB.code,
        previousValue: chapitreA.code,
        firstChange: false,
        isFirstChange: () => false,
      },
    });
    await vi.waitFor(() => expect(component.contenuEditeur).toBe('<p>Contenu B</p>'));

    terminerA({ contenuEditeur: '<p>Contenu A</p>' });
    await Promise.resolve();

    expect(component.contenuEditeur).toBe('<p>Contenu B</p>');
  });

  it('enregistre le contenu du chapitre quitté sur ce chapitre, pas sur le suivant', async () => {
    const { component, moduleEditor } = creerComposant();
    const contenuA = '<figure data-rognage="true"><img src="data:image/png;base64,a" /></figure>';
    const contenuB = '<figure data-rognage="true"><img src="data:image/png;base64,b" /></figure>';
    const chapitreA = {
      code: '01.1',
      titre: 'Chapitre A',
      complete: false,
      contenu: contenuA,
    };
    const chapitreB = {
      code: '01.2',
      titre: 'Chapitre B',
      complete: false,
      contenu: contenuB,
    };
    const module = { ...moduleCours, lecons: [chapitreA, chapitreB] };
    component.modulesGestion = [module];
    component.modules = [module];
    component.modulesChange.subscribe((changement) => {
      component.modules = changement.modules;
      component.modulesGestion = changement.modulesGestion;
    });
    vi.spyOn(moduleEditor, 'preparerContenu').mockImplementation(async (element) => ({
      contenuEditeur: element.contenu ?? '',
    }));

    component.selectionCode = chapitreA.code;
    component.ngOnChanges({
      selectionCode: {
        currentValue: chapitreA.code,
        previousValue: '',
        firstChange: true,
        isFirstChange: () => true,
      },
    });
    await vi.waitFor(() => expect(component.chargement).toBe(false));
    component['editeur'] = {
      emettreContenu: () => component.mettreAJourContenu(contenuA),
    } as any;

    component.selectionCode = chapitreB.code;
    component.ngOnChanges({
      selectionCode: {
        currentValue: chapitreB.code,
        previousValue: chapitreA.code,
        firstChange: false,
        isFirstChange: () => false,
      },
    });
    await vi.waitFor(() => expect(component.contenuEditeur).toBe(contenuB));

    expect(component.modulesGestion[0].lecons[0].contenu).toBe(contenuA);
    expect(component.modulesGestion[0].lecons[1].contenu).toBe(contenuB);
  });
});
