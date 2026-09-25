import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../services/auth/auth.service';
import { ApiService, ParametrageOption } from '../../services/api/api.services';
import { environment } from '../../../environments/env.dev';
import { ManagerHeaderComponent } from './components/header/header.component';
import { ManagerSidebarComponent } from './components/sidebar/sidebar.component';
import { CoursPage } from './cours/cours.page';
import { CreationCoursPage } from './creation-cours/creation-cours.page';
import { GedPage } from './ged/ged.page';
import { QuizPage } from './quiz/quiz.page';
import { SondagePage } from './sondage/sondage.page';

@Component({
  selector: 'app-manager',
  standalone: true,
  imports: [FormsModule, ManagerHeaderComponent, ManagerSidebarComponent, CoursPage, CreationCoursPage, GedPage, QuizPage, SondagePage],
  templateUrl: './manager.html',
  styles: [`
    .creation-modal-backdrop {
      animation: modal-backdrop-in 180ms ease-out both;
    }

    .creation-modal-panel {
      animation: modal-panel-in 220ms cubic-bezier(0.2, 0.8, 0.2, 1) both;
    }

    .creation-modal-field {
      min-height: 48px;
      padding: 0.75rem 0.8rem;
      transition: border-color 160ms ease, box-shadow 160ms ease;
    }

    .creation-modal-field:focus {
      border-color: #242222;
      box-shadow: 0 0 0 3px rgba(36, 34, 34, 0.08);
    }

    @keyframes modal-backdrop-in {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    @keyframes modal-panel-in {
      from { opacity: 0; transform: translateY(8px) scale(0.99); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }

    @media (prefers-reduced-motion: reduce) {
      .creation-modal-backdrop,
      .creation-modal-panel { animation: none; }
    }
  `],
})
export class ManagerComponent {
  // Gestion de l'état de la sidebar et des panneaux de navigation.
  sidebarOuvert = false;
  panneauOuvert = true;

  // Sous-menus visibles par défaut dans le manager.
  menusOuverts = new Set([
    'Contenus',
    'Validations (N1 / N2)',
    'Sessions & Diffusion',
    'Suivi & Rapports',
  ]);

  // Contenu actif affiché dans le dashboard manager.
  menuActif = 'Cours & Formations';
  creationCoursOuverte = false;
  popupCreationOuvert = false;
  processus = '';
  ligneProduction = '';
  plan = '';
  fonction = '';
  processusOptions: ParametrageOption[] = [];
  lignesProduction: ParametrageOption[] = [];
  plans: ParametrageOption[] = [];
  fonctions: ParametrageOption[] = [];
  chargementPlpf: 'processus' | 'ligne' | 'plan' | 'fonction' | null = null;

  readonly menus = [
    { label: 'Banque Documentaire', icon: '▤' },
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

  constructor(public authService: AuthService, private readonly api: ApiService) {
    this.chargementPlpf = 'processus';
    this.api.getProcessus().subscribe({
      next: (options) => (this.processusOptions = options),
      complete: () => (this.chargementPlpf = null),
    });
  }

  selectionnerMenu(label: string): void {
    this.menuActif = label;
    this.creationCoursOuverte = false;
    this.popupCreationOuvert = false;
    this.sidebarOuvert = false;
  }

  commencerCreationCours(): void {
    this.menuActif = 'Cours & Formations';
    this.popupCreationOuvert = true;
    this.sidebarOuvert = false;
  }

  choisirProcessus(): void {
    this.ligneProduction = '';
    this.plan = '';
    this.fonction = '';
    this.lignesProduction = [];
    this.plans = [];
    this.fonctions = [];
    if (this.processus) {
      this.chargementPlpf = 'ligne';
      this.api.getLignesProduction(this.processus).subscribe({ next: (options) => (this.lignesProduction = options), complete: () => (this.chargementPlpf = null) });
    }
  }

  choisirLigne(): void {
    this.plan = '';
    this.fonction = '';
    this.plans = [];
    this.fonctions = [];
    if (this.ligneProduction) {
      this.chargementPlpf = 'plan';
      this.api.getPlans(this.ligneProduction).subscribe({ next: (options) => (this.plans = options), complete: () => (this.chargementPlpf = null) });
    }
  }

  choisirPlan(): void {
    this.fonction = '';
    this.fonctions = [];
    if (this.plan) {
      this.chargementPlpf = 'fonction';
      this.api.getFonctions(this.plan).subscribe({ next: (options) => (this.fonctions = options), complete: () => (this.chargementPlpf = null) });
    }
  }

  fermerPopupCreation(): void {
    this.popupCreationOuvert = false;
  }

  soumettreClassification(): void {
    if (this.processus && this.ligneProduction && this.plan && this.fonction) {
      this.popupCreationOuvert = false;
      this.creationCoursOuverte = true;
    }
  }

  get classificationPlpf() {
    return {
      processus: this.processusSelectionne?.label ?? '',
      ligne: this.ligneSelectionnee?.label ?? '',
      plan: this.planSelectionne?.label ?? '',
      fonction: this.fonctionSelectionnee?.label ?? '',
    };
  }

  get processusSelectionne(): ParametrageOption | undefined { return this.processusOptions.find((option) => String(option.id) === this.processus); }
  get ligneSelectionnee(): ParametrageOption | undefined { return this.lignesProduction.find((option) => String(option.id) === this.ligneProduction); }
  get planSelectionne(): ParametrageOption | undefined { return this.plans.find((option) => String(option.id) === this.plan); }
  get fonctionSelectionnee(): ParametrageOption | undefined { return this.fonctions.find((option) => String(option.id) === this.fonction); }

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
    const confirme = window.confirm('Voulez-vous vraiment vous déconnecter ?');
    if (!confirme) {
      return;
    }

    this.authService.logout();
  }
}
