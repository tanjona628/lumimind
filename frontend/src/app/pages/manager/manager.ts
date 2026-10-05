import { Component } from '@angular/core';

import { AuthService } from '../../core/auth/auth.service';
import { CourseMetadata } from '../../core/models/cours.model';
import { CoursPage } from './cours/cours.page';
import { CreationCoursPage } from './creation-cours/creation-cours.page';
import { CreationPlpfDialogComponent } from './components/creation-plpf-dialog/creation-plpf-dialog.component';
import { CreationMetadataDialogComponent } from './components/creation-metadata-dialog/creation-metadata-dialog.component';
import { ManagerHeaderComponent } from './components/header/header.component';
import { ManagerSidebarComponent } from './components/sidebar/sidebar.component';
import { PlpfSelection } from './shared/plpf-selection.service';
import { GedPage } from './ged/ged.page';
import { QuizPage } from './quiz/quiz.page';
import { SondagePage } from './sondage/sondage.page';
import { MENUS_MANAGER } from './manager.menu';

interface MenuManager {
  label: string;
  icon: string;
  children?: string[];
}

/** Étape de la création de cours affichée en surimpression. */
type EtapeCreation = 'plpf' | 'metadonnees';

@Component({
  selector: 'app-manager',
  standalone: true,
  imports: [
    ManagerHeaderComponent,
    ManagerSidebarComponent,
    CreationPlpfDialogComponent,
    CreationMetadataDialogComponent,
    CoursPage,
    CreationCoursPage,
    GedPage,
    QuizPage,
    SondagePage,
  ],
  templateUrl: './manager.html',
})
export class ManagerComponent {
  sidebarOuvert = false;
  panneauOuvert = true;
  menuActif = 'Cours & Formations';

  creationCoursOuverte = false;
  etapeCreation: EtapeCreation | null = null;
  selectionPlpf: PlpfSelection | null = null;
  metadonneesCours: CourseMetadata | null = null;

  readonly menus: MenuManager[] = MENUS_MANAGER;
  readonly menusOuverts = new Set(['Contenus']);

  constructor(public readonly authService: AuthService) {}

  selectionnerMenu(label: string): void {
    this.menuActif = label;
    this.annulerCreationCours();
    this.sidebarOuvert = false;
  }

  commencerCreationCours(): void {
    this.menuActif = 'Cours & Formations';
    this.metadonneesCours = null;
    this.etapeCreation = 'plpf';
    this.sidebarOuvert = false;
  }

  /** Étape 1 validée : on enchaîne sur la saisie des métadonnées. */
  soumettreClassification(selection: PlpfSelection): void {
    this.selectionPlpf = selection;
    this.etapeCreation = 'metadonnees';
  }

  /** Retour depuis les métadonnées vers la classification PLPF. */
  revenirAuPlpf(): void {
    this.etapeCreation = 'plpf';
  }

  /** Étape 2 validée : la page d'édition s'ouvre avec la classification et les métadonnées. */
  validerMetadonnees(metadonnees: CourseMetadata): void {
    this.metadonneesCours = metadonnees;
    this.etapeCreation = null;
    this.creationCoursOuverte = true;
  }

  annulerCreationCours(): void {
    this.etapeCreation = null;
    this.creationCoursOuverte = false;
    this.selectionPlpf = null;
    this.metadonneesCours = null;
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

  retour(): void {
    if (window.history.length > 1) {
      window.history.back();
      return;
    }

    this.selectionnerMenu('Cours & Formations');
  }

  logout(): void {
    if (window.confirm('Voulez-vous vraiment vous déconnecter ?')) {
      this.authService.logout();
    }
  }
}
