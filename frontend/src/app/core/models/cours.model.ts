export interface CourseModule {
  id: string;
  cours_id: string;
  titre: string;
  ordre: number;
  lecons: Lesson[];
}

export interface CourseAssignment {
  id: string;
  matricule: string | null;
  nom: string;
}

export interface Course {
  id: string;
  titre: string;
  description?: string;
  objectifs?: string;
  public_cible?: string;
  niveau?: string;
  ton?: string;
  pdf_url?: string | null;
  processus_id: string;
  ligne_id: string | null;
  plan_id: string | null;
  fonction_id: string | null;
  assignation_id?: string | null;
  assignation_matricule?: string | null;
  assignation_nom?: string | null;
  assignation_ids?: string[];
  assignations?: CourseAssignment[];
  statut: string;
  cree_par: string;
  cree_le: string;
  lecons?: Lesson[];
  modules?: CourseModule[];
}

/** `cree_par` est renseigné par le backend à partir du jeton, pas par le client. */
export interface CourseModuleCreate {
  titre: string;
  ordre: number;
  lecons: Array<{
    titre: string;
    contenu_texte?: string | null;
    duree_estimee?: number | null;
  }>;
}

export type CourseCreate = Omit<Course, 'id' | 'statut' | 'cree_le' | 'cree_par' | 'lecons' | 'modules'> & {
  ligne_id: string | null;
  plan_id: string | null;
  fonction_id: string | null;
  modules?: CourseModuleCreate[];
};

export type CourseUpdate = Partial<Omit<Course, 'id' | 'statut' | 'cree_le' | 'cree_par' | 'modules'>>;

/** Métadonnées saisies par le formateur avant l'ouverture de l'éditeur. */
export interface CourseMetadata {
  titre: string;
  description: string;
  objectifs: string;
  public_cible: string;
}

export interface Lesson {
  id: string;
  cours_id: string;
  titre: string;
  ordre: number;
  contenu_texte?: string;
  duree_estimee?: number;
  statut: string;
}

export type LessonCreate = Omit<Lesson, 'id' | 'statut'>;
