import '@angular/compiler';
import { describe, expect, it, vi } from 'vitest';
import { ModuleCours } from '../../creation-cours.models';
import { ArborescenceService } from '../../services/arborescence.service';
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
