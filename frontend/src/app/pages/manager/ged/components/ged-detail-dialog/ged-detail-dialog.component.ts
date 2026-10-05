import { Component, EventEmitter, Input, Output } from '@angular/core';

import { GedDocument } from '../../../../../core/models/ged.model';

/** Fiche document : description, classification PLPF et versions téléchargeables. */
@Component({
  selector: 'app-ged-detail-dialog',
  standalone: true,
  templateUrl: './ged-detail-dialog.component.html',
})
export class GedDetailDialogComponent {
  @Input({ required: true }) document!: GedDocument;
  @Output() fermer = new EventEmitter<void>();
  @Output() telecharger = new EventEmitter<string>();
}
