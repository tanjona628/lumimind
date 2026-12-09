import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CreationProgressComponent } from '../creation-progress/creation-progress.component';
import { ManagerGlobalSaveAction } from '../../shared/manager-global-save-action';

@Component({
  selector: 'app-manager-header',
  standalone: true,
  imports: [CreationProgressComponent],
  templateUrl: './header.component.html',
})
export class ManagerHeaderComponent {
  @Input() title = 'Dashboard Manager';
  @Input() panneauOuvert = true;
  @Input() afficherAvancementCreation = false;
  @Input() creationNavigable = true;
  @Input() etapeAvancementCreation = 1;
  @Input() etapesAvancementCreation: string[] | null = null;
  @Input() intituleAvancementCreation = 'de la consigne';
  @Input() commandesBloquees = false;
  @Input() globalSaveAction: ManagerGlobalSaveAction | null = null;

  @Output() toggleSidebar = new EventEmitter<void>();
  @Output() back = new EventEmitter<void>();
  @Output() logout = new EventEmitter<void>();
  @Output() etapeSelectionnee = new EventEmitter<number>();
  @Output() globalSave = new EventEmitter<void>();
}
