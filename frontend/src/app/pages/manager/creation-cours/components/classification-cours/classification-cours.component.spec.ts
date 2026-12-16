import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { ClassificationCoursComponent } from './classification-cours.component';

describe('ClassificationCoursComponent', () => {
  it('charge les options PLPF dépendantes des valeurs sélectionnées', () => {
    const api = {
      getProcessus: vi.fn(() => of([{ id: 'processus-1', label: 'Production' }])),
      getLignesProduction: vi.fn(() => of([{ id: 'ligne-1', label: 'Ligne 1' }])),
      getPlans: vi.fn(() => of([{ id: 'plan-1', label: 'Plan 1' }])),
      getFonctions: vi.fn(() => of([{ id: 'fonction-1', label: 'Fonction 1' }])),
    };
    const component = new ClassificationCoursComponent(api as any);
    component.estProduction = true;
    component.processus = 'processus-1';
    component.ligne = 'ligne-1';
    component.plan = 'plan-1';

    component.ngOnChanges({
      processus: { currentValue: 'processus-1', previousValue: '', firstChange: true, isFirstChange: () => true },
    });

    expect(api.getLignesProduction).toHaveBeenCalledWith('processus-1');
    expect(api.getPlans).toHaveBeenCalledWith('ligne-1');
    expect(api.getFonctions).toHaveBeenCalledWith('plan-1');
    expect(component.processusSelectionne?.label).toBe('Production');
    expect(component.lignes).toHaveLength(1);
    expect(component.plans).toHaveLength(1);
    expect(component.fonctions).toHaveLength(1);
  });

  it('réinitialise les sélections dépendantes quand la ligne change', () => {
    const api = {
      getProcessus: vi.fn(() => of([])),
      getLignesProduction: vi.fn(() => of([])),
      getPlans: vi.fn(() => of([])),
      getFonctions: vi.fn(() => of([])),
    };
    const component = new ClassificationCoursComponent(api as any);
    const ligneChange = vi.spyOn(component.ligneChange, 'emit');
    const planChange = vi.spyOn(component.planChange, 'emit');
    const fonctionChange = vi.spyOn(component.fonctionChange, 'emit');
    component.plans = [{ id: 'old-plan', label: 'Ancien plan' }];
    component.fonctions = [{ id: 'old-function', label: 'Ancienne fonction' }];

    component.choisirLigne('ligne-2');

    expect(ligneChange).toHaveBeenCalledWith('ligne-2');
    expect(planChange).toHaveBeenCalledWith('');
    expect(fonctionChange).toHaveBeenCalledWith('');
    expect(component.plans).toEqual([]);
    expect(component.fonctions).toEqual([]);
  });

  it('efface une fonction facultative qui ne correspond plus au plan chargé', () => {
    const api = {
      getProcessus: vi.fn(() => of([])),
      getLignesProduction: vi.fn(() => of([])),
      getPlans: vi.fn(() => of([])),
      getFonctions: vi.fn(() => of([{ id: 'fonction-plan-2', label: 'Fonction 2' }])),
    };
    const component = new ClassificationCoursComponent(api as any);
    const fonctionChange = vi.spyOn(component.fonctionChange, 'emit');
    component.estProduction = true;
    component.plan = 'plan-2';
    component.fonction = 'fonction-plan-1';

    component.ngOnChanges({
      plan: {
        currentValue: 'plan-2',
        previousValue: 'plan-1',
        firstChange: false,
        isFirstChange: () => false,
      },
    });

    expect(api.getFonctions).toHaveBeenCalledWith('plan-2');
    expect(fonctionChange).toHaveBeenCalledWith('');
  });

  it('charge la ligne locale Administration sans charger de plan ni de fonction', () => {
    const api = {
      getProcessus: vi.fn(() => of([{ id: 'admin-process', label: 'Administration' }])),
      getLignesProduction: vi.fn(() =>
        of([{ id: 'admin-line', label: 'Approvisionnement' }]),
      ),
      getPlans: vi.fn(() => of([])),
      getFonctions: vi.fn(() => of([])),
    };
    const component = new ClassificationCoursComponent(api as any);
    component.estAdministration = true;
    component.processus = 'admin-process';

    component.ngOnChanges({
      processus: {
        currentValue: 'admin-process',
        previousValue: '',
        firstChange: true,
        isFirstChange: () => true,
      },
    });

    expect(api.getLignesProduction).toHaveBeenCalledWith('admin-process');
    expect(api.getPlans).not.toHaveBeenCalled();
    expect(api.getFonctions).not.toHaveBeenCalled();
    expect(component.lignes).toEqual([{ id: 'admin-line', label: 'Approvisionnement' }]);
    expect(component.plans).toEqual([]);
    expect(component.fonctions).toEqual([]);
  });
});
