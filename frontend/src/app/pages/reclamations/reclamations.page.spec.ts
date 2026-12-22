import '@angular/compiler';
import { ChangeDetectorRef } from '@angular/core';
import { throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { ApiService } from '../../services/api/api.services';
import { ReclamationsPageComponent } from './reclamations.page';

describe('ReclamationsPageComponent', () => {
  it('updates the view and stops loading when the list request fails', () => {
    const markForCheck = vi.fn();
    const api = {
      getReclamations: vi.fn(() => throwError(() => new Error('network unavailable'))),
    } as unknown as ApiService;
    const component = new ReclamationsPageComponent(api, {
      markForCheck,
    } as unknown as ChangeDetectorRef);

    component.chargerReclamations();

    expect(component.chargement).toBe(false);
    expect(component.erreur).toBe('Impossible de charger les réclamations.');
    expect(markForCheck).toHaveBeenCalled();
  });
});
