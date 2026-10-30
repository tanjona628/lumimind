import { PlpfSelection } from './plpf-selection.service';

export interface AssessmentCreationContext {
  destination: 'sondage' | 'test';
  titre: string;
  description: string;
  plpf: PlpfSelection;
  assignation?: {
    userIds: string[];
    groupIds: string[];
    allUsers: boolean;
    excludedUserIds: string[];
  };
}
