import { Component, Input, Output, EventEmitter } from '@angular/core';

@Component({
  selector: 'app-manager-header',
  standalone: true,
  templateUrl: './header.component.html',
})
export class ManagerHeaderComponent {
  @Input() title = 'Dashboard Manager';
  @Input() panneauOuvert = true;

  @Output() toggleSidebar = new EventEmitter<void>();
  @Output() back = new EventEmitter<void>();
  @Output() logout = new EventEmitter<void>();
}
