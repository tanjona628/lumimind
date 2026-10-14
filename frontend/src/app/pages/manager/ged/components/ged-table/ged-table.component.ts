import { Component, EventEmitter, Input, Output } from '@angular/core';

import { GedDocument } from '../../../../../core/models/ged.model';

@Component({
  selector: 'app-ged-table',
  standalone: true,
  templateUrl: './ged-table.component.html',
})
export class GedTableComponent {
  @Input() documents: GedDocument[] = [];
  @Input() documentSelectionneId = '';
  @Input() pageIndex = 0;
  @Input() nombrePages = 1;
  @Input() premiereLigne = 0;
  @Input() derniereLigne = 0;
  @Input() total = 0;

  @Output() detailDemande = new EventEmitter<GedDocument>();
  @Output() historiqueDemande = new EventEmitter<GedDocument>();
  @Output() versionDemandee = new EventEmitter<GedDocument>();
  @Output() suppressionDemandee = new EventEmitter<GedDocument>();
  @Output() pageChange = new EventEmitter<number>();
}
