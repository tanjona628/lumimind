export interface Course {
  id: string;
  titre: string;
  description?: string;
  objectifs?: string;
  public_cible?: string;
  niveau?: string;
  ton?: string;
  processus_id: string;
  ligne_id: string;
  plan_id: string;
  fonction_id: string;
  statut: string;
  cree_par: string;
  cree_le: string;
}

/** `cree_par` est renseigné par le backend à partir du jeton, pas par le client. */
export type CourseCreate = Omit<Course, 'id' | 'statut' | 'cree_le' | 'cree_par'>;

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
