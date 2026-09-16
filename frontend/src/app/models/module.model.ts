import { Lecon } from './lecon.model';
export interface Module {
  id: string;
  coursId: string;
  titre: string;
  ordre: number;
  lecons: Lecon[];
}

