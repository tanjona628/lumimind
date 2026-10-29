import { Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize, take } from 'rxjs';

import { AuthService } from '../../core/auth/auth.service';
import { ApiService, Course } from '../../services/api/api.services';
import { environment } from '../../../environments/env.dev';
import { ManagerHeaderComponent } from '../manager/components/header/header.component';
import { ManagerSidebarComponent } from '../manager/components/sidebar/sidebar.component';
import { ConfirmationDialogComponent } from '../../shared/confirmation-dialog.component';

@Component({
  selector: 'app-user',
  standalone: true,
  imports: [
    FormsModule,
    ManagerHeaderComponent,
    ManagerSidebarComponent,
    ConfirmationDialogComponent,
  ],
  templateUrl: './apprenant.html',
  styleUrl: './apprenant.css',
})
export class UserComponent implements OnInit {
  readonly menus = [
    { label: 'Cours & Formations', icon: 'book-open' },
    { label: 'Sondages', icon: 'clipboard-list' },
    { label: 'Tests', icon: 'list-checks' },
  ];
  menuActif = 'Cours & Formations';
  sidebarOuvert = false;
  panneauOuvert = true;
  cours: Course[] = [];
  coursSelectionne: Course | null = null;
  chargement = true;
  erreur = '';
  recherche = '';
  confirmationDeconnexionOuverte = false;

  constructor(
    public readonly authService: AuthService,
    private readonly api: ApiService,
  ) {}

  ngOnInit(): void {
    this.chargerCours();
  }

  get descriptionMenu(): string {
    switch (this.menuActif) {
      case 'Sondages':
        return 'Retrouvez les questionnaires qui vous sont proposés.';
      case 'Tests':
        return 'Consultez les évaluations qui vous sont destinées.';
      default:
        return 'Retrouvez ici les formations publiées qui vous sont attribuées, ainsi que leur programme et leurs supports.';
    }
  }

  get coursFiltres(): Course[] {
    const terme = this.recherche.trim().toLocaleLowerCase('fr');
    if (!terme) {
      return this.cours;
    }

    return this.cours.filter((cours) =>
      [cours.titre, cours.description, cours.processus_label]
        .some((valeur) => valeur?.toLocaleLowerCase('fr').includes(terme)),
    );
  }

  chargerCours(): void {
    this.chargement = true;
    this.erreur = '';
    this.api
      .getAssignedCourses()
      .pipe(
        take(1),
        finalize(() => (this.chargement = false)),
      )
      .subscribe({
        next: (cours) => (this.cours = cours),
        error: (error) => {
          this.erreur =
            error.error?.detail ?? 'Une erreur est survenue pendant le chargement des formations.';
        },
      });
  }

  selectionnerMenu(menu: string): void {
    this.menuActif = menu;
    this.coursSelectionne = null;
    this.sidebarOuvert = false;
  }

  ouvrirCours(cours: Course): void {
    this.coursSelectionne = cours;
  }

  fermerCours(): void {
    this.coursSelectionne = null;
  }

  lienPdf(cours: Course): string {
    const pdfUrl = cours.pdf_url;
    if (!pdfUrl || /^https?:\/\//i.test(pdfUrl)) {
      return pdfUrl ?? '';
    }

    return `${environment.apiUrl}${pdfUrl.replace(/^\/api/, '')}`;
  }

  toggleSidebar(): void {
    this.sidebarOuvert = !this.sidebarOuvert;
  }

  togglePanneau(): void {
    if (window.innerWidth < 768) {
      this.sidebarOuvert = !this.sidebarOuvert;
      return;
    }

    this.panneauOuvert = !this.panneauOuvert;
  }

  demanderDeconnexion(): void {
    this.confirmationDeconnexionOuverte = true;
  }

  confirmerDeconnexion(): void {
    this.confirmationDeconnexionOuverte = false;
    this.authService.logout();
  }

  annulerDeconnexion(): void {
    this.confirmationDeconnexionOuverte = false;
  }

  retourAccueil(): void {
    this.menuActif = 'Cours & Formations';
    this.coursSelectionne = null;
  }
}
