import { Component, EventEmitter, Input, Output } from '@angular/core';
import {
  LucideArchive,
  LucideBookOpen,
  LucideCalendarDays,
  LucideClipboardList,
  LucideLayers,
  LucideListChecks,
  LucideShieldCheck,
} from '@lucide/angular';

@Component({
  selector: 'app-manager-sidebar',
  standalone: true,
  imports: [
    LucideArchive,
    LucideBookOpen,
    LucideCalendarDays,
    LucideClipboardList,
    LucideLayers,
    LucideListChecks,
    LucideShieldCheck,
  ],
  templateUrl: './sidebar.component.html',
  styles: [`
    /* Palette Luminess - fond sidebar */
    aside {
      background-color: #afecc8 !important;
    }

    @media (min-width: 768px) {
      :host ::ng-deep aside.panneau-ferme {
        width: 0;
        padding-left: 0;
        padding-right: 0;
        overflow: hidden;
        border: 0;
        box-shadow: none;
      }
    }
  `],
})
export class ManagerSidebarComponent {
  @Input() menus: Array<{ label: string; icon: string; children?: string[] }> = [];
  @Input() menuActif = 'Tableau de bord';
  @Input() sidebarOuvert = false;
  @Input() panneauOuvert = true;
  @Input() menusOuverts = new Set<string>();
  @Input() userDisplayName = '';
  @Input() userMatricule = '';
  @Input() userRoleLabel = 'Manager';

  @Output() menuSelected = new EventEmitter<string>();
  @Output() menuToggled = new EventEmitter<string>();
  @Output() logout = new EventEmitter<void>();
}
