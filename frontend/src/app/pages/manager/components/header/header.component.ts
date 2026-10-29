import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CreationProgressComponent } from '../creation-progress/creation-progress.component';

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

  @Output() toggleSidebar = new EventEmitter<void>();
  @Output() back = new EventEmitter<void>();
  @Output() logout = new EventEmitter<void>();
}
