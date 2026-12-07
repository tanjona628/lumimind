import '@angular/compiler';
import { describe, expect, it, vi } from 'vitest';
import { ModuleCours } from '../../creation-cours.models';
import { ArborescenceService } from '../../services/structure/arborescence.service';
import { ArborescenceComponent } from './arborescence.component';

describe('ArborescenceComponent', () => {
  const creerComposant = (modules: ModuleCours[] = []) => {
    const component = new ArborescenceComponent(new ArborescenceService());
    component.modules = modules;
    return component;
  };

  it('déplie et replie les chapitres d’un module', () => {
    const component = creerComposant([{
      code: '01',
      titre: 'Module',
      lecons: [{ code: '01.1', titre: 'Chapitre', complete: false, contenu: '' }],
    }]);

    component.ngOnChanges();
    expect(component.modulesOuverts.has('01')).toBe(true);

    component.toggleModule('01');
    expect(component.modulesOuverts.has('01')).toBe(false);

    component.toggleModule('01');
    expect(component.modulesOuverts.has('01')).toBe(true);
  });

  it('garde un document replié même quand la liste est rafraîchie', () => {
    const component = creerComposant([{
      code: 'document-1',
      titre: 'Cours.pdf',
      lecons: [{ code: 'document-1.module-1', titre: 'Introduction', complete: false, contenu: '' }],
    }]);

    component.ngOnChanges();
    component.toggleModule('document-1');
    component.ngOnChanges();

    expect(component.modulesOuverts.has('document-1')).toBe(false);
  });

  it('distingue le clic sur un groupe document de la sélection d’un module', () => {
    const component = creerComposant([{ code: 'document-1', titre: 'Cours.pdf', lecons: [] }]);
    component.modulesDocuments = true;
    const documentClique = vi.fn();
    const moduleSelectionne = vi.fn();
    component.groupeDocumentSelectionne.subscribe(documentClique);
    component.leconSelectionnee.subscribe(moduleSelectionne);

    component.selectionnerModuleOuDocument('document-1');

    expect(documentClique).toHaveBeenCalledWith('document-1');
    expect(moduleSelectionne).not.toHaveBeenCalled();
  });

  it('ignore la sélection des éléments en mode aperçu', () => {
    const component = creerComposant([{
      code: '01',
      titre: 'Module',
      lecons: [{ code: '01.1', titre: 'Page 1', complete: false, contenu: '' }],
    }]);
    component.selectionAutorisee = false;
    const selection = vi.fn();
    component.leconSelectionnee.subscribe(selection);

    component.selectionnerModuleOuDocument('01');
    component.selectionnerLecon('01.1');

    expect(selection).not.toHaveBeenCalled();
  });

  it('ajoute un module directement dans la table des matières', () => {
    const component = creerComposant();
    component.autoriserAjoutModule = true;
    const changement = vi.fn();
    component.modulesChange.subscribe(changement);

    component.ajouterModule();

    expect(changement).toHaveBeenCalledWith({
      modules: [{ code: '01', titre: 'Module 1', lecons: [] }],
      selectionCode: '01',
      ouvrirEditeur: false,
    });
  });

  it('liste chaque numéro de page de la plage de l’élément', () => {
    const component = creerComposant();
    component.afficherPages = true;

    expect(component.pagesPourPlage(16, 18)).toEqual([16, 17, 18]);
    expect(component.pagesPourPlage(16, 16)).toEqual([16]);
    expect(component.pagesPourPlage(16, 51)).toHaveLength(36);
    expect(component.pagesPourPlage(16, 51).at(-1)).toBe(51);
  });

  it('ne propose les pages que pour les éléments sans enfant en mode rognage', () => {
    const component = creerComposant();
    component.afficherPages = true;
    const moduleParent: ModuleCours = {
      code: '01',
      titre: 'Module parent',
      pagePdf: 1,
      pagePdfFin: 36,
      lecons: [{
        code: '01.1',
        titre: 'Chapitre parent',
        complete: false,
        contenu: '',
        pagePdf: 10,
        pagePdfFin: 36,
        sousChapitres: [{
          code: '01.1.1',
          titre: 'Dernier sous-chapitre',
          complete: false,
          contenu: '',
          pagePdf: 16,
          pagePdfFin: 36,
        }],
      }],
    };
    const chapitreParent = moduleParent.lecons[0];
    const sousChapitre = chapitreParent.sousChapitres![0];
    const moduleFeuille: ModuleCours = { code: '02', titre: 'Module feuille', pagePdf: 37, lecons: [] };

    expect(component.peutListerPagesModule(moduleParent)).toBe(false);
    expect(component.peutListerPagesLecon(chapitreParent)).toBe(false);
    expect(component.peutListerPagesLecon(sousChapitre)).toBe(true);
    expect(component.peutListerPagesModule(moduleFeuille)).toBe(true);
  });

  it('ouvre la liste de pages de la cible sélectionnée et ses ancêtres', () => {
    const component = creerComposant([{
      code: '01',
      titre: 'Module',
      pagePdf: 1,
      pagePdfFin: 36,
      lecons: [{
        code: '01.1',
        titre: 'Chapitre',
        complete: false,
        contenu: '',
        pagePdf: 10,
        pagePdfFin: 36,
        sousChapitres: [{
          code: '01.1.1',
          titre: 'Sous-chapitre',
          complete: false,
          contenu: '',
          pagePdf: 16,
          pagePdfFin: 36,
        }],
      }],
    }]);
    component.afficherPages = true;
    component.selectionCode = '01.1.1';

    component.ngOnChanges();

    expect(component.modulesOuverts.has('01')).toBe(true);
    expect(component.modulesOuverts.has('01.1')).toBe(true);
    expect(component.pagesOuvertes.has('01.1.1')).toBe(true);
  });

  it('émet la page sélectionnée avec le code de sa cible', () => {
    const component = creerComposant();
    const selection = vi.fn();
    component.pageSelectionnee.subscribe(selection);

    component.selectionnerPage('01.1', 18);

    expect(selection).toHaveBeenCalledWith({ code: '01.1', page: 18 });
  });

  it('dépose une page entière sur l’élément cible', () => {
    const component = creerComposant();
    const selection = vi.fn();
    const dataTransfer = {
      effectAllowed: '',
      dropEffect: '',
      setData: vi.fn(),
    };
    component.pageEntiereDeposee.subscribe(selection);

    component.commencerGlisserPage({ dataTransfer } as unknown as DragEvent, 21);
    const dragOver = { preventDefault: vi.fn() } as unknown as DragEvent;
    component.autoriserDepotPage(dragOver, '01.1');
    const drop = {
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    } as unknown as DragEvent;
    component.deposerPageEntiere(drop, '01.1');

    expect(dragOver.preventDefault).toHaveBeenCalledOnce();
    expect(dataTransfer.setData).toHaveBeenCalledWith('application/x-lumimind-page', '21');
    expect(selection).toHaveBeenCalledWith({ cibleCode: '01.1', page: 21 });
    expect(component.pageEnGlisser).toBeNull();
  });

  it('ajoute un chapitre et transmet la nouvelle structure ainsi que la sélection', () => {
    const component = creerComposant([{
      code: '01',
      titre: 'Module',
      lecons: [],
    }]);
    const changement = vi.fn();
    component.modulesChange.subscribe(changement);

    component.ajouterLecon('01');

    expect(changement).toHaveBeenCalledWith({
      modules: [expect.objectContaining({
        code: '01',
        lecons: [expect.objectContaining({ code: '01.1', titre: 'Chapitre 1' })],
      })],
      selectionCode: '01.1',
      ouvrirEditeur: true,
    });
    expect(component.modulesOuverts.has('01')).toBe(true);
  });

  it('ajoute un sous-chapitre et ouvre ses ancêtres dans l’arborescence', () => {
    const component = creerComposant([{
      code: '01',
      titre: 'Module',
      lecons: [{
        code: '01.1',
        titre: 'Chapitre',
        complete: false,
        contenu: '',
        sousChapitres: [{
          code: '01.1.1',
          titre: 'Sous-chapitre',
          complete: false,
          contenu: '',
          sousChapitres: [],
        }],
      }],
    }]);
    const changement = vi.fn();
    component.modulesChange.subscribe(changement);

    component.ajouterSousChapitre('01.1.1');

    expect(changement).toHaveBeenCalledWith(expect.objectContaining({
      selectionCode: '01.1.1.1',
      ouvrirEditeur: true,
    }));
    expect(component.modulesOuverts).toEqual(new Set(['01', '01.1', '01.1.1']));
  });

  it('renomme un élément dans le composant et transmet la structure mise à jour', () => {
    const component = creerComposant([{
      code: '01',
      titre: 'Ancien titre',
      lecons: [],
    }]);
    component.elementEnEdition = { type: 'module', code: '01' };
    component.titreEnEdition = 'Nouveau titre';
    const changement = vi.fn();
    component.modulesChange.subscribe(changement);
    const event = { stopPropagation: vi.fn() } as unknown as Event;

    component.terminerEdition(event);

    expect(changement).toHaveBeenCalledWith({
      modules: [{ code: '01', titre: 'Nouveau titre', lecons: [] }],
      selectionCode: undefined,
      ouvrirEditeur: false,
    });
    expect(component.elementEnEdition).toBeNull();
  });

  it('supprime un module et corrige la sélection qui lui appartenait', () => {
    const component = creerComposant([
      { code: '01', titre: 'Module 1', lecons: [{ code: '01.1', titre: 'Chapitre', complete: false, contenu: '' }] },
      { code: '02', titre: 'Module 2', lecons: [{ code: '02.1', titre: 'Chapitre 2', complete: false, contenu: '' }] },
    ]);
    component.selectionCode = '01.1';
    const changement = vi.fn();
    component.modulesChange.subscribe(changement);

    component.supprimerModule('01', { stopPropagation: vi.fn() } as unknown as Event);

    expect(changement).toHaveBeenCalledWith({
      modules: [expect.objectContaining({ code: '02' })],
      selectionCode: '02.1',
      ouvrirEditeur: false,
    });
  });

  it('supprime un chapitre et conserve la sélection lorsqu’elle reste valide', () => {
    const component = creerComposant([{
      code: '01',
      titre: 'Module',
      lecons: [
        { code: '01.1', titre: 'Chapitre 1', complete: false, contenu: '' },
        { code: '01.2', titre: 'Chapitre 2', complete: false, contenu: '' },
      ],
    }]);
    component.selectionCode = '01.2';
    const changement = vi.fn();
    component.modulesChange.subscribe(changement);

    component.supprimerLecon('01', '01.1', { stopPropagation: vi.fn() } as unknown as Event);

    expect(changement).toHaveBeenCalledWith({
      modules: [expect.objectContaining({
        lecons: [expect.objectContaining({ code: '01.2' })],
      })],
      selectionCode: '01.2',
      ouvrirEditeur: false,
    });
  });
});
