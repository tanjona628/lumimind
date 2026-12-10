import '@angular/compiler';

import { describe, expect, it, vi } from 'vitest';

import { CreationMetadataDialogComponent } from './creation-metadata-dialog.component';

describe('CreationMetadataDialogComponent', () => {
  it('transmet les objectifs saisis séparément de la description du cours', () => {
    const component = new CreationMetadataDialogComponent();
    component.initialMetadata = {
      titre: 'Formation',
      description: 'Description préexistante',
      objectifs: 'Ancien objectif',
      modeCreation: 'manuelle',
    };
    component.ngOnInit();
    component.metadata.objectifs = 'Identifier les risques et appliquer les consignes.';
    const valider = vi.fn();
    component.valider.subscribe(valider);

    component.soumettre();

    expect(valider).toHaveBeenCalledWith({
      titre: 'Formation',
      description: 'Description préexistante',
      objectifs: 'Identifier les risques et appliquer les consignes.',
      modeCreation: 'manuelle',
    });
  });
});
