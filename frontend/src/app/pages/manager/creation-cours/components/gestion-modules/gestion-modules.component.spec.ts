// @vitest-environment jsdom
import '@angular/compiler';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ModuleCours } from '../../creation-cours.models';
import { ArborescenceService } from '../../services/structure/arborescence.service';
import { GestionModulesComponent } from './gestion-modules.component';

describe('GestionModulesComponent', () => {
  let component: GestionModulesComponent;

  beforeEach(() => {
    component = new GestionModulesComponent(new ArborescenceService());
  });

  it('ajoute une consigne et émet la structure actualisée', () => {
    component.modules = [{ code: '01', titre: 'Module 1', lecons: [] }];
    const changement = vi.fn();
    component.modulesChange.subscribe(changement);

    component.ajouterModule();

    expect(changement).toHaveBeenCalledWith([
      { code: '01', titre: 'Module 1', lecons: [] },
      { code: '02', titre: 'Consignes 2', lecons: [] },
    ]);
  });

  it('dépose une page dans la consigne visée', () => {
    const pageEntiereDeposee = vi.fn();
    component.pageEntiereDeposee.subscribe(pageEntiereDeposee);
    const event = {
      dataTransfer: {
        types: ['application/x-lumimind-page'],
        dropEffect: '',
        getData: vi.fn().mockReturnValue('4'),
      },
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    } as unknown as DragEvent;

    component.deposerPagePdf(event, '01');

    expect(pageEntiereDeposee).toHaveBeenCalledWith({ cibleCode: '01', page: 4 });
    expect(component.erreurValidation).toBe('');
  });

  it('regroupe les pages et rognages du module et de ses chapitres', () => {
    component.toutesLesRognages = [
      { id: 'page', type: 'page', cibleCode: '01', cibleTitre: 'Consignes 1', page: 2 },
      { id: 'rognage', cibleCode: '01.1', cibleTitre: 'Chapitre', page: 3 },
      { id: 'autre', cibleCode: '010.1', cibleTitre: 'Autre', page: 4 },
    ];

    const contenus = component.rognagesPourModule({
      code: '01',
      titre: 'Consignes 1',
      lecons: [],
    });

    expect(contenus.map((contenu) => contenu.id)).toEqual(['page', 'rognage']);
  });

  it('ajoute à la fin un module déposé sur la zone racine', () => {
    component.modules = [
      { code: '01', titre: 'Premier déposé', lecons: [] },
      { code: '02', titre: 'Deuxième déposé', lecons: [] },
    ];
    component.sourceModules = [
      { code: '03', titre: 'Troisième déposé', lecons: [] },
    ];
    Object.defineProperty(document, 'elementFromPoint', {
      configurable: true,
      value: vi.fn().mockReturnValue(null),
    });
    const changement = vi.fn();
    component.modulesChange.subscribe(changement);

    component.deposer(
      {
        item: { data: { type: 'module', code: '03' } },
        previousContainer: { id: 'arborescence-source' },
        currentContainer: { id: 'gestion-modules-root' },
        dropPoint: { x: 10, y: 10 },
        previousIndex: 0,
        currentIndex: 0,
      } as any,
      component.cibleModules(),
    );

    expect((changement.mock.calls[0][0] as ModuleCours[]).map((module) => module.titre)).toEqual([
      'Premier déposé',
      'Deuxième déposé',
      'Troisième déposé',
    ]);
  });

  it('demande la sauvegarde du cours depuis les actions de structure', () => {
    component.structureSuffisante = true;
    const enregistrerCours = vi.fn();
    component.enregistrerCours.subscribe(enregistrerCours);

    component.validerStructure();

    expect(enregistrerCours).toHaveBeenCalledOnce();
    expect(component.erreurValidation).toBe('');
  });

  it('ne demande pas la sauvegarde sans module et chapitre', () => {
    const enregistrerCours = vi.fn();
    component.enregistrerCours.subscribe(enregistrerCours);

    component.validerStructure();

    expect(enregistrerCours).not.toHaveBeenCalled();
  });

  it('copie un élément dans le sous-chapitre visé même si le CDK rapporte la zone chapitre parente', () => {
    const sourceModules: ModuleCours[] = [
      {
        code: '02',
        titre: 'Module source',
        lecons: [
          { code: '02.1', titre: 'Chapitre source', complete: false, contenu: '' },
        ],
      },
    ];
    component.sourceModules = sourceModules;
    component.modules = [
      {
        code: '01',
        titre: 'Module cible',
        lecons: [
          { code: '01.1', titre: 'Chapitre parent', complete: false, contenu: '' },
        ],
      },
    ];

    const cibleSousChapitre = document.createElement('div');
    cibleSousChapitre.dataset['cibleSousChapitre'] = '01.1';
    Object.defineProperty(document, 'elementFromPoint', {
      configurable: true,
      value: vi.fn().mockReturnValue(cibleSousChapitre),
    });
    const changement = vi.fn();
    component.modulesChange.subscribe(changement);

    component.deposer(
      {
        item: { data: { type: 'lecon', code: '02.1' } },
        previousContainer: { id: 'arborescence-source' },
        container: { id: 'gestion-module-01-chapitres' },
        dropPoint: { x: 10, y: 10 },
        previousIndex: 0,
        currentIndex: 0,
      } as any,
      { kind: 'lecons', parentCode: '01' },
    );

    const modules = changement.mock.calls[0][0] as ModuleCours[];
    expect(modules[0].lecons[0].sousChapitres?.map((item) => item.titre)).toEqual([
      'Chapitre source',
    ]);
    expect(modules[0].lecons.map((item) => item.titre)).toEqual(['Chapitre parent']);
  });
});
