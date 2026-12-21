import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, Input, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize, take } from 'rxjs';

import {
  ApiService,
  AssignableGroup,
  AssignableKeycloakUser,
  QuizAudienceSettings,
} from '../../../../services/api/api.services';

@Component({
  selector: 'app-quiz-audience-selector',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './quiz-audience-selector.component.html',
  host: {
    '[style.display]': 'modePlanification ? "flex" : "block"',
    '[style.flex]': 'modePlanification ? "1 1 0%" : null',
    '[style.min-height]': 'modePlanification ? "0" : null',
  },
})
export class QuizAudienceSelectorComponent implements OnInit {
  @Input({ required: true }) settings!: QuizAudienceSettings;
  @Input() contenu: 'cours' | 'quiz' = 'quiz';
  @Input() modePlanification = false;
  @Input() personnesConnues: Array<{ id: string; matricule: string | null; nom: string }> = [];
  @Input() listeAgrandie = false;
  @Input() pageSize = 100;

  users: AssignableKeycloakUser[] = [];
  groups: AssignableGroup[] = [];
  private readonly utilisateursConnus = new Map<string, AssignableKeycloakUser>();
  search = '';
  groupSearch = '';
  ongletAudience: 'utilisateurs' | 'groupes' = 'utilisateurs';
  loadingUsers = false;
  loadingGroups = false;
  moreUsersAvailable = false;
  groupeAfficheId = '';
  usersFromGroup = false;
  error = '';

  constructor(
    private readonly api: ApiService,
    private readonly changeDetectorRef: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.loadOptions();
  }

  loadOptions(): void {
    this.error = '';
    this.loadUsers('', 0, false);
    this.loadGroups('', 0);
  }

  searchUsers(value: string = this.search): void {
    const query = value.trim();
    this.search = value;
    if (query && query.length < 2) {
      this.error = 'Saisissez au moins deux caractères pour rechercher un utilisateur.';
      this.changeDetectorRef.markForCheck();
      return;
    }
    this.error = '';
    this.loadUsers(query, 0, false);
  }

  searchGroups(): void {
    this.error = '';
    this.loadGroups(this.groupSearch.trim(), 0);
  }

  afficherMembresDuGroupe(groupId: string): void {
    this.groupeAfficheId = groupId;
    this.users = [];
    this.search = '';
    this.error = '';
    this.loadUsers('', 0, false);
  }

  afficherMembresDuGroupeDansOngletUtilisateurs(groupId: string): void {
    this.ongletAudience = 'utilisateurs';
    this.afficherMembresDuGroupe(groupId);
  }

  afficherTousLesUtilisateurs(): void {
    this.groupeAfficheId = '';
    this.users = [];
    this.search = '';
    this.error = '';
    this.loadUsers('', 0, false);
  }

  chargerPlusUtilisateurs(): void {
    if (this.loadingUsers || !this.moreUsersAvailable || this.search.trim()) return;
    this.loadUsers('', this.users.length, true);
  }

  get utilisateursAffiches(): AssignableKeycloakUser[] {
    return this.users;
  }

  get groupesAffiches(): AssignableGroup[] {
    return this.groups;
  }

  private loadUsers(search: string, skip: number, append: boolean): void {
    this.loadingUsers = true;
    if (!append) this.users = [];
    this.changeDetectorRef.markForCheck();
    const usersFromGroup = !!this.groupeAfficheId && !search;
    this.usersFromGroup = usersFromGroup;
    const users$ = usersFromGroup
      ? this.api.getAssignableGroupUsers(this.groupeAfficheId, search, skip, this.pageSize)
      : this.api.getAssignableCourseUsers(search, skip, this.pageSize);
    users$
      .pipe(
        take(1),
        finalize(() => {
          this.loadingUsers = false;
          this.changeDetectorRef.markForCheck();
        }),
      )
      .subscribe({
        next: (users) => {
          this.users = append ? [...this.users, ...users] : users;
          for (const user of users) this.utilisateursConnus.set(user.id, user);
          this.moreUsersAvailable = users.length === this.pageSize;
          this.changeDetectorRef.markForCheck();
        },
        error: (error) => {
          this.error = error.error?.detail ?? 'Impossible de rechercher des utilisateurs.';
          this.changeDetectorRef.markForCheck();
        },
      });
  }

  private loadGroups(search: string, skip: number): void {
    this.loadingGroups = true;
    this.api
      .getAssignableGroups(search, skip, 100)
      .pipe(
        take(1),
        finalize(() => {
          this.loadingGroups = false;
          this.changeDetectorRef.markForCheck();
        }),
      )
      .subscribe({
        next: (groups) => {
          this.groups = groups;
          this.changeDetectorRef.markForCheck();
        },
        error: (error) => {
          this.error = error.error?.detail ?? 'Impossible de rechercher des groupes.';
          this.changeDetectorRef.markForCheck();
        },
      });
  }

  userSelected(id: string): boolean {
    if (this.settings.excludedUserIds.includes(id)) return false;
    if (this.settings.allUsers || this.settings.assignedUserIds.includes(id)) return true;
    return this.usersFromGroup &&
      this.settings.assignedGroupIds.includes(this.groupeAfficheId) &&
      this.users.some((user) => user.id === id);
  }

  toggleUser(id: string, checked: boolean): void {
    const inheritedFromAudience = this.settings.allUsers ||
      (this.usersFromGroup &&
        this.settings.assignedGroupIds.includes(this.groupeAfficheId) &&
        this.users.some((user) => user.id === id));
    if (inheritedFromAudience) {
      const excluded = new Set(this.settings.excludedUserIds);
      if (checked) excluded.delete(id);
      else excluded.add(id);
      this.settings.excludedUserIds = [...excluded];
      return;
    }

    const selected = new Set(this.settings.assignedUserIds);
    if (checked) selected.add(id);
    else selected.delete(id);
    this.settings.assignedUserIds = [...selected];
  }

  toggleGroup(id: string, checked: boolean): void {
    const selected = new Set(this.settings.assignedGroupIds);
    if (checked) {
      this.settings.allUsers = false;
      this.settings.excludedUserIds = [];
      selected.add(id);
    } else {
      selected.delete(id);
    }
    this.settings.assignedGroupIds = [...selected];
    if (checked) {
      this.afficherMembresDuGroupe(id);
    } else if (this.groupeAfficheId === id) {
      this.afficherMembresDuGroupe(this.settings.assignedGroupIds[0] ?? '');
    }
  }

  setAllUsers(checked: boolean): void {
    this.settings.allUsers = checked;
    if (checked) {
      this.settings.assignedUserIds = [];
      this.settings.assignedGroupIds = [];
    }
    this.settings.excludedUserIds = [];
    this.ongletAudience = 'utilisateurs';
    this.afficherTousLesUtilisateurs();
  }

  get audienceCountLabel(): string {
    if (this.settings.allUsers) {
      return 'Tous les utilisateurs GPAO' +
        (this.settings.excludedUserIds.length
          ? `, sauf ${this.settings.excludedUserIds.length}`
          : '');
    }
    const count = this.settings.assignedUserIds.length + this.settings.assignedGroupIds.length;
    return `${count} destinataire${count === 1 ? '' : 's'} sélectionné${count === 1 ? '' : 's'}`;
  }

  get personnesSelectionnees(): AssignableKeycloakUser[] {
    return this.settings.assignedUserIds.map((id) => {
      const user =
        this.utilisateursConnus.get(id) ?? this.personnesConnues.find((personne) => personne.id === id);
      return user ? { ...user, matricule: user.matricule ?? '' } : { id, matricule: id, nom: id };
    });
  }

  get groupDisplayedLabel(): string {
    return this.groups.find((group) => group.id === this.groupeAfficheId)?.label
      ?? 'Tous les utilisateurs';
  }

  get groupesSelectionnes(): AssignableGroup[] {
    return this.settings.assignedGroupIds.map((id) =>
      this.groups.find((group) => group.id === id) ?? { id, label: id },
    );
  }

  get loading(): boolean {
    return this.loadingUsers || this.loadingGroups;
  }
}
