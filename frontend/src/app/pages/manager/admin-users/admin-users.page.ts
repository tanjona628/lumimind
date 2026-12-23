import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, HostListener, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize, take } from 'rxjs';

import {
  ApiService,
  GpaoUserAccess,
  ManagerPlpfScope,
  ParametrageOption,
  ReclamationProcessResponsibility,
  UserRoleAssignmentPayload,
} from '../../../services/api/api.services';

@Component({
  selector: 'app-admin-users',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './admin-users.page.html',
})
export class AdminUsersPageComponent implements OnInit {
  readonly limite = 10;
  utilisateurs: GpaoUserAccess[] = [];
  utilisateurSelectionne: GpaoUserAccess | null = null;
  ongletActif: 'acces' | 'reclamations' = 'acces';
  processusOptions: ParametrageOption[] = [];
  lignesOptions: ParametrageOption[] = [];
  readonly scopeDraft: ManagerPlpfScope = {
    processus_id: '',
    ligne_id: '',
  };
  managerScopes: ManagerPlpfScope[] = [];
  reclamationProcesses: ReclamationProcessResponsibility[] = [];
  processusResponsableDraft = '';
  rolesAdmin = false;
  rolesManager = false;
  recherche = '';
  page = 0;
  suivantsDisponibles = false;
  chargement = false;
  chargementPlpf = false;
  sauvegardeEnCours = false;
  erreur = '';
  erreurPlpf = '';
  message = '';

  get hasInvalidManagerScopes(): boolean {
    return this.managerScopes.some(
      (scope) => this.perimetreExigeLigne(scope) && !scope.ligne_id,
    );
  }

  get ligneObligatoire(): boolean {
    const processus = this.processusOptions.find(
      (option) => String(option.id) === this.scopeDraft.processus_id,
    );
    return this.processusExigeLigne(processus?.label ?? '');
  }

  constructor(
    private readonly api: ApiService,
    private readonly changeDetectorRef: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.api
      .getProcessus()
      .pipe(take(1))
      .subscribe({
        next: (options) => (this.processusOptions = options),
        error: (error) => {
          this.erreurPlpf =
            error.error?.detail ?? 'Impossible de charger les processus PLPF.';
          this.changeDetectorRef.markForCheck();
        },
      });
    this.chargerUtilisateurs();
  }

  chargerUtilisateurs(): void {
    this.chargement = true;
    this.erreur = '';
    this.api
      .getAdminUsers(this.recherche.trim(), this.page * this.limite, this.limite + 1)
      .pipe(
        take(1),
        finalize(() => {
          this.chargement = false;
          this.changeDetectorRef.markForCheck();
        }),
      )
      .subscribe({
        next: (utilisateurs) => {
          this.suivantsDisponibles = utilisateurs.length > this.limite;
          this.utilisateurs = utilisateurs.slice(0, this.limite);
          if (
            this.utilisateurSelectionne &&
            !utilisateurs.some(
              (utilisateur) => utilisateur.matricule === this.utilisateurSelectionne?.matricule,
            )
          ) {
            this.annulerModification();
          }
        },
        error: (error) => {
          this.erreur =
            error.error?.detail ?? 'Impossible de charger les utilisateurs GPAO.';
        },
      });
  }

  rechercherUtilisateurs(): void {
    this.page = 0;
    this.utilisateurSelectionne = null;
    this.chargerUtilisateurs();
  }

  pagePrecedente(): void {
    if (this.page === 0 || this.chargement) return;
    this.page -= 1;
    this.chargerUtilisateurs();
  }

  pageSuivante(): void {
    if (!this.suivantsDisponibles || this.chargement) return;
    this.page += 1;
    this.chargerUtilisateurs();
  }

  modifierUtilisateur(utilisateur: GpaoUserAccess): void {
    this.utilisateurSelectionne = utilisateur;
    this.ongletActif = 'acces';
    this.rolesAdmin = utilisateur.roles.includes('admin');
    this.rolesManager = utilisateur.roles.includes('manager');
    this.managerScopes = utilisateur.manager_scopes.map((scope) => ({ ...scope }));
    this.reclamationProcesses = (utilisateur.reclamation_processes ?? []).map((scope) => ({
      ...scope,
    }));
    this.erreur = '';
    this.message = '';
    this.reinitialiserScopeDraft();
    this.processusResponsableDraft = '';
  }

  choisirProcessus(processusId: string): void {
    this.scopeDraft.processus_id = processusId;
    this.scopeDraft.ligne_id = '';
    this.lignesOptions = [];
    if (!processusId) return;
    if (!this.ligneObligatoire) return;

    this.erreurPlpf = '';
    this.chargementPlpf = true;
    this.api
      .getLignesProduction(processusId)
      .pipe(
        take(1),
        finalize(() => {
          this.chargementPlpf = false;
          this.changeDetectorRef.markForCheck();
        }),
      )
      .subscribe({
        next: (options) => (this.lignesOptions = options),
        error: (error) => {
          this.erreurPlpf = error.error?.detail ?? 'Impossible de charger les lignes PLPF.';
        },
      });
  }

  choisirLigne(ligneId: string): void {
    this.scopeDraft.ligne_id = ligneId;
  }

  ajouterPerimetre(): void {
    if (!this.scopeDraft.processus_id || (this.ligneObligatoire && !this.scopeDraft.ligne_id)) {
      this.erreur = this.ligneObligatoire
        ? 'Sélectionnez un processus et une ligne pour ce périmètre manager.'
        : 'Sélectionnez un processus pour le périmètre manager.';
      return;
    }
    const nouveau: ManagerPlpfScope = {
      processus_id: this.scopeDraft.processus_id,
      ligne_id: this.ligneObligatoire ? this.scopeDraft.ligne_id || null : null,
    };
    const doublon = this.managerScopes.some(
      (scope) =>
        scope.processus_id === nouveau.processus_id &&
        (scope.ligne_id || '') === (nouveau.ligne_id || ''),
    );
    if (doublon) {
      this.erreur = 'Ce périmètre PLPF est déjà ajouté.';
      return;
    }
    const options = [this.processusOptions, this.lignesOptions];
    const ids = [nouveau.processus_id, nouveau.ligne_id];
    const labels = ids.map((id, index) =>
      id ? options[index].find((option) => String(option.id) === id)?.label ?? null : null,
    );
    nouveau.processus_label = labels[0] ?? undefined;
    nouveau.ligne_label = labels[1];
    this.managerScopes = [...this.managerScopes, nouveau];
    this.rolesManager = true;
    this.erreur = '';
    this.erreurPlpf = '';
    this.reinitialiserScopeDraft();
  }

  supprimerPerimetre(index: number): void {
    this.managerScopes = this.managerScopes.filter((_, position) => position !== index);
  }

  ajouterProcessusResponsable(): void {
    if (!this.processusResponsableDraft) {
      this.erreur = 'Sélectionnez un processus pour attribuer la responsabilité des réclamations.';
      return;
    }
    if (
      this.reclamationProcesses.some(
        (scope) => scope.processus_id === this.processusResponsableDraft,
      )
    ) {
      this.erreur = 'Cet utilisateur est déjà responsable des réclamations de ce processus.';
      return;
    }
    const option = this.processusOptions.find(
      (item) => String(item.id) === this.processusResponsableDraft,
    );
    this.reclamationProcesses = [
      ...this.reclamationProcesses,
      {
        processus_id: this.processusResponsableDraft,
        processus_label: option?.label ?? undefined,
      },
    ];
    this.processusResponsableDraft = '';
    this.erreur = '';
  }

  supprimerProcessusResponsable(index: number): void {
    this.reclamationProcesses = this.reclamationProcesses.filter(
      (_, position) => position !== index,
    );
  }

  sauvegarderAcces(): void {
    if (!this.utilisateurSelectionne || this.sauvegardeEnCours) return;
    if (this.rolesManager && (!this.managerScopes.length || this.hasInvalidManagerScopes)) {
      this.erreur =
        'Chaque périmètre Production et Administration doit contenir un processus et une ligne.';
      return;
    }

    const managerScopes: UserRoleAssignmentPayload['manager_scopes'] = [];
    for (const scope of this.managerScopes) {
      managerScopes.push({
        processus_id: scope.processus_id,
        ligne_id: scope.ligne_id ?? null,
      });
    }
    const access: UserRoleAssignmentPayload = {
      roles: [
        ...(this.rolesAdmin ? (['admin'] as const) : []),
        ...(this.rolesManager ? (['manager'] as const) : []),
        ...(this.reclamationProcesses.length
          ? (['reclamation_responsable'] as const)
          : []),
      ],
      manager_scopes: this.rolesManager ? managerScopes : [],
      reclamation_processes: this.reclamationProcesses.map(({ processus_id }) => ({
        processus_id,
      })),
    };
    this.sauvegardeEnCours = true;
    this.erreur = '';
    this.message = '';
    this.api
      .updateAdminUserAccess(this.utilisateurSelectionne.matricule, access)
      .pipe(
        take(1),
        finalize(() => {
          this.sauvegardeEnCours = false;
          this.changeDetectorRef.markForCheck();
        }),
      )
      .subscribe({
        next: (utilisateur) => {
          this.utilisateurs = this.utilisateurs.map((item) =>
            item.matricule === utilisateur.matricule ? utilisateur : item,
          );
          const ongletActif = this.ongletActif;
          this.modifierUtilisateur(utilisateur);
          this.ongletActif = ongletActif;
          this.message = `Les accès de ${utilisateur.nom} (${utilisateur.matricule}) ont été enregistrés.`;
        },
        error: (error) => {
          this.erreur =
            error.error?.detail ?? 'Impossible d’enregistrer les accès de cet utilisateur.';
        },
      });
  }

  annulerModification(): void {
    this.utilisateurSelectionne = null;
    this.managerScopes = [];
    this.reclamationProcesses = [];
    this.processusResponsableDraft = '';
    this.ongletActif = 'acces';
    this.rolesAdmin = false;
    this.rolesManager = false;
    this.erreurPlpf = '';
    this.reinitialiserScopeDraft();
  }

  @HostListener('document:keydown.escape')
  fermerModificationAvecEscape(): void {
    if (this.utilisateurSelectionne && !this.sauvegardeEnCours) {
      this.annulerModification();
    }
  }

  libellePerimetre(scope: ManagerPlpfScope): string {
    return [
      scope.processus_label,
      scope.ligne_label,
    ]
      .filter(Boolean)
      .join(' · ');
  }

  private perimetreExigeLigne(scope: ManagerPlpfScope): boolean {
    const processus =
      scope.processus_label ??
      this.processusOptions.find((option) => String(option.id) === scope.processus_id)?.label ??
      '';
    return this.processusExigeLigne(processus);
  }

  private processusExigeLigne(processus: string): boolean {
    const normalized = processus.trim().toLocaleLowerCase('fr');
    return normalized === 'production' || normalized === 'administration';
  }

  private reinitialiserScopeDraft(): void {
    this.scopeDraft.processus_id = '';
    this.scopeDraft.ligne_id = '';
    this.lignesOptions = [];
  }
}
