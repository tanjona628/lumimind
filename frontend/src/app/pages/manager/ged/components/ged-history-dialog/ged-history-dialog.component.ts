import { DatePipe } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';

import { GedDocument, GedHistoryEntry } from '../../../../../core/models/ged.model';
import { libelleAction } from '../../utils/ged-documents.utils';

/** Journal d'audit d'un document : créations et ajouts de version. */
@Component({
  selector: 'app-ged-history-dialog',
  standalone: true,
  imports: [DatePipe],
  templateUrl: './ged-history-dialog.component.html',
})
export class GedHistoryDialogComponent {
  @Input({ required: true }) document!: GedDocument;
  @Input() entrees: GedHistoryEntry[] = [];
  @Output() fermer = new EventEmitter<void>();

  libelleAction = libelleAction;
}
