import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ModuleCours } from '../../creation-cours.models';
import { ArborescenceService } from '../../services/arborescence.service';
import { GestionModulesComponent } from './gestion-modules.component';

describe('GestionModulesComponent', () => {
  let component: GestionModulesComponent;

  beforeEach(() => {
    component = new GestionModulesComponent(new ArborescenceService());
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
    vi.spyOn(document, 'elementFromPoint').mockReturnValue(cibleSousChapitre);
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