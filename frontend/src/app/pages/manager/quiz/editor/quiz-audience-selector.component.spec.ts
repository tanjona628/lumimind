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
    expect(api.getAssignableGroupUsers).toHaveBeenCalledWith(group.id, '', 0);
    expect(component.users).toEqual([member]);
    expect(component.userSelected(member.id)).toBe(true);
    expect(component.settings.assignedGroupIds).toEqual([group.id]);
    expect(changeDetectorRef.markForCheck).toHaveBeenCalled();
  });
});
