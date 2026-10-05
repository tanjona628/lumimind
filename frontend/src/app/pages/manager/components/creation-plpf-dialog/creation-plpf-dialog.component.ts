import { Component, EventEmitter, inject, OnInit, Output } from '@angular/core';

import { PlpfSelectComponent } from '../plpf-select/plpf-select.component';
import { PlpfSelection, PlpfSelectionService } from '../../shared/plpf-selection.service';

/**
 * Modale de démarrage : fait choisir la classification PLPF avant de demander
 * les métadonnées du cours. Le service PLPF est fourni localement pour que
 * chaque ouverture reparte d'une classification vierge.
 */
@Component({
  selector: 'app-creation-plpf-dialog',
  standalone: true,
  imports: [PlpfSelectComponent],
  providers: [PlpfSelectionService],
  templateUrl: './creation-plpf-dialog.component.html',
  styleUrl: './creation-plpf-dialog.component.css',
})
export class CreationPlpfDialogComponent implements OnInit {
  @Output() fermer = new EventEmitter<void>();
  @Output() valider = new EventEmitter<PlpfSelection>();

  readonly plpf = inject(PlpfSelectionService);

  erreur = '';

  readonly onErreur = (message: string): void => {
    this.erreur = message;
  };

  ngOnInit(): void {
    this.plpf.chargerProcessus(this.onErreur);
  }

  get valide(): boolean {
    return this.plpf.complete;
  }

  soumettre(): void {
    this.valider.emit(this.plpf.snapshot());
  }
}
