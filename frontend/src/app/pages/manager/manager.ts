import { Component } from '@angular/core';
import { AuthService } from '../../services/auth/auth.service';
import { ManagerHeaderComponent } from './components/header/header.component';
import { ManagerSidebarComponent } from './components/sidebar/sidebar.component';
import { CoursPage } from './cours/cours.page';
import { CreationCoursPage } from './creation-cours/creation-cours.page';
import { ParametragePage } from './parametrage/parametrage.page';

@Component({
  selector: 'app-manager',
  standalone: true,
  imports: [ManagerHeaderComponent, ManagerSidebarComponent, CoursPage, CreationCoursPage, ParametragePage],
  templateUrl: './manager.html',
})
export class ManagerComponent {
  sidebarOuvert = false;
  panneauOuvert = true;
  menusOuverts = new Set([
    'Contenus',
    'Validations (N1 / N2)',
    'Sessions & Diffusion',
    'Suivi & Rapports',
  ]);
  menuActif = 'Cours & Formations';
  creationCoursOuverte = false;

  readonly menus = [
    { label: 'Banque Documentaire', icon: '▤' },
    { label: 'Paramétrage', icon: '⚙' },
    {
      label: 'Contenus',
      icon: '✦',
      children: ['Cours & Formations', 'Sondages', 'Banque de Quiz'],
    },
    // {
    //   label: 'Validations (N1 / N2)',
    //   icon: '✓',
    //   children: ['En attente N1 (Contenu)', 'En attente N2 (Quiz)'],
    // },
    // {
    //   label: 'Sessions & Diffusion',
    //   icon: '◷',
    //   children: ['Planification & Publications', 'Inscriptions & Ciblage'],
    // },
    // {
    //   label: 'Suivi & Rapports',
    //   icon: '▥',
    //   children: ['Résultats des cours', 'Réponses aux sondages'],
    // },
  ];

  constructor(public authService: AuthService) {}

  selectionnerMenu(label: string): void {
    this.menuActif = label;
    this.creationCoursOuverte = false;
    this.sidebarOuvert = false;
  }

  commencerCreationCours(): void {
    this.menuActif = 'Cours & Formations';
    this.creationCoursOuverte = true;
    this.sidebarOuvert = false;
  }

  toggleMenu(label: string): void {
    if (this.menusOuverts.has(label)) {
      this.menusOuverts.delete(label);
    } else {
      this.menusOuverts.add(label);
    }
  }

  toggleSidebar(): void {
    this.sidebarOuvert = !this.sidebarOuvert;
  }

  togglePanneau(): void {
    this.panneauOuvert = !this.panneauOuvert;
    this.sidebarOuvert = this.panneauOuvert;
  }

  get userDisplayName(): string {
    return this.authService.getDisplayName();
  }

  get userFirstName(): string {
    return this.authService.getFirstName();
  }

  get userMatricule(): string {
    return this.authService.getMatricule();
  }

  logout(): void {
    this.authService.logout();
  }
}
