import '@angular/compiler';
import { ChangeDetectorRef } from '@angular/core';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import {
  ApiService,
  AssignableGroup,
  AssignableKeycloakUser,
  QuizAudienceSettings,
} from '../../../../services/api/api.services';
import { QuizAudienceSelectorComponent } from './quiz-audience-selector.component';

describe('QuizAudienceSelectorComponent', () => {
  it('charge les utilisateurs du sondage par pages de 50', () => {
    const users = Array.from({ length: 50 }, (_, index) => ({
      id: `user-${index}`,
      matricule: `${index}`,
      nom: `Utilisateur ${index}`,
    }));
    const api = {
      getAssignableCourseUsers: vi.fn(() => of(users)),
      getAssignableGroups: vi.fn(() => of([])),
      getAssignableGroupUsers: vi.fn(() => of(users)),
    };
    const component = new QuizAudienceSelectorComponent(
      api as unknown as ApiService,
      { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
    );
    component.settings = {
      assignedUserIds: [],
      assignedGroupIds: [],
      allUsers: false,
      excludedUserIds: [],
    };
    component.pageSize = 50;

    component.loadOptions();

    expect(api.getAssignableCourseUsers).toHaveBeenCalledWith('', 0, 50);
    expect(component.moreUsersAvailable).toBe(true);

    component.afficherMembresDuGroupe('group-1');
    expect(api.getAssignableGroupUsers).toHaveBeenCalledWith('group-1', '', 0, 50);
  });

  it('affiche immédiatement les groupes et leurs membres avec la détection Angular', () => {
    const group: AssignableGroup = { id: 'group-1', label: 'Équipe maintenance' };
    const member: AssignableKeycloakUser = {
      id: 'learner-1',
      matricule: 'learner-1',
      nom: 'Alex Martin',
    };
    const api = {
      getAssignableCourseUsers: vi.fn(() => of([])),
      getAssignableGroups: vi.fn(() => of([group])),
      getAssignableGroupUsers: vi.fn(() => of([member])),
    };
    const changeDetectorRef = { markForCheck: vi.fn() };
    const component = new QuizAudienceSelectorComponent(
      api as unknown as ApiService,
      changeDetectorRef as unknown as ChangeDetectorRef,
    );
    component.settings = {
      assignedUserIds: [],
      assignedGroupIds: [],
      allUsers: false,
      excludedUserIds: [],
    } satisfies QuizAudienceSettings;

    component.loadOptions();
    component.groupSearch = 'maintenance';
    component.searchGroups();
    component.toggleGroup(group.id, true);

    expect(api.getAssignableGroups).toHaveBeenLastCalledWith('maintenance', 0, 100);
    expect(component.groups).toEqual([group]);
    expect(api.getAssignableGroupUsers).toHaveBeenCalledWith(group.id, '', 0, 100);
    expect(component.users).toEqual([member]);
    expect(component.userSelected(member.id)).toBe(true);
    expect(component.settings.assignedGroupIds).toEqual([group.id]);
    expect(changeDetectorRef.markForCheck).toHaveBeenCalled();
  });

  it('recherche tous les matricules même lorsqu’un groupe est affiché', () => {
    const group: AssignableGroup = { id: 'group-1', label: 'Équipe maintenance' };
    const member: AssignableKeycloakUser = {
      id: 'other-learner',
      matricule: '40002',
      nom: 'Autre équipe',
    };
    const api = {
      getAssignableCourseUsers: vi.fn((search = '') => of(search ? [member] : [])),
      getAssignableGroups: vi.fn(() => of([group])),
      getAssignableGroupUsers: vi.fn(() => of([])),
    };
    const component = new QuizAudienceSelectorComponent(
      api as unknown as ApiService,
      { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
    );
    component.settings = {
      assignedUserIds: [],
      assignedGroupIds: [group.id],
      allUsers: false,
      excludedUserIds: [],
    };

    component.loadOptions();
    component.afficherMembresDuGroupe(group.id);
    component.search = '40002';
    component.searchUsers();

    expect(api.getAssignableCourseUsers).toHaveBeenLastCalledWith('40002', 0, 100);
    expect(component.users).toEqual([member]);
    expect(component.usersFromGroup).toBe(false);
    expect(component.userSelected(member.id)).toBe(false);
    component.toggleUser(member.id, true);
    expect(component.settings.assignedUserIds).toEqual([member.id]);
  });

  it('affiche les noms des personnes sélectionnées dans le résumé', () => {
    const member: AssignableKeycloakUser = {
      id: 'learner-1',
      matricule: '40001',
      nom: 'Alex Martin',
    };
    const api = {
      getAssignableCourseUsers: vi.fn(() => of([member])),
      getAssignableGroups: vi.fn(() => of([])),
      getAssignableGroupUsers: vi.fn(() => of([])),
    };
    const component = new QuizAudienceSelectorComponent(
      api as unknown as ApiService,
      { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
    );
    component.settings = {
      assignedUserIds: [member.id],
      assignedGroupIds: [],
      allUsers: false,
      excludedUserIds: [],
    };

    component.loadOptions();

    expect(component.personnesSelectionnees).toEqual([member]);
  });

  it('affiche les membres dans l’onglet Utilisateurs sans modifier la sélection du groupe', () => {
    const group: AssignableGroup = { id: 'group-1', label: 'Équipe maintenance' };
    const api = {
      getAssignableCourseUsers: vi.fn(() => of([])),
      getAssignableGroups: vi.fn(() => of([group])),
      getAssignableGroupUsers: vi.fn(() => of([])),
    };
    const component = new QuizAudienceSelectorComponent(
      api as unknown as ApiService,
      { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
    );
    component.settings = {
      assignedUserIds: [],
      assignedGroupIds: [group.id],
      allUsers: false,
      excludedUserIds: [],
    };
    component.ongletAudience = 'groupes';

    component.afficherMembresDuGroupeDansOngletUtilisateurs(group.id);

    expect(component.ongletAudience).toBe('utilisateurs');
    expect(component.settings.assignedGroupIds).toEqual([group.id]);
    expect(api.getAssignableGroupUsers).toHaveBeenCalledWith(group.id, '', 0, 100);
  });

  it('conserve les noms des destinataires du cours même hors de la première page de recherche', () => {
    const member = {
      id: 'learner-1',
      matricule: '40001',
      nom: 'Alex Martin',
    };
    const api = {
      getAssignableCourseUsers: vi.fn(() => of([])),
      getAssignableGroups: vi.fn(() => of([])),
      getAssignableGroupUsers: vi.fn(() => of([])),
    };
    const component = new QuizAudienceSelectorComponent(
      api as unknown as ApiService,
      { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
    );
    component.settings = {
      assignedUserIds: [member.id],
      assignedGroupIds: [],
      allUsers: false,
      excludedUserIds: [],
    };
    component.personnesConnues = [member];

    component.loadOptions();

    expect(component.personnesSelectionnees).toEqual([member]);
  });
});
