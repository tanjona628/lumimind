import { GedDocument, GedPlpfLevel } from '../../../../core/models/ged.model';
import { ParametrageOption } from '../../../../core/models/parametrage.model';

/** Champs porte-libellé de chaque niveau PLPF dans un document. */
const CHAMPS_PLPF = {
  processus: ['processus_id', 'processus_label'],
  ligne: ['ligne_id', 'ligne_label'],
  plan: ['plan_id', 'plan_label'],
  fonction: ['fonction_id', 'fonction_label'],
} as const;

export interface FiltresGed {
  recherche: string;
  processus: string;
  ligne: string;
  plan: string;
  fonction: string;
}

export const FILTRES_VIDES: FiltresGed = {
  recherche: '',
  processus: '',
  ligne: '',
  plan: '',
  fonction: '',
};

/** Champs indexés par la recherche plein texte. */
function texteRecherche(document: GedDocument): string {
  return [
    document.titre,
    document.description,
    document.processus_label,
    document.ligne_label,
    document.plan_label,
    document.fonction_label,
  ]
    .join(' ')
    .toLowerCase();
}

export function filtrerDocuments(
  documents: GedDocument[],
  filtres: FiltresGed,
): GedDocument[] {
  const recherche = filtres.recherche.trim().toLowerCase();

  return documents.filter(
    (document) =>
      (!recherche || texteRecherche(document).includes(recherche)) &&
      (!filtres.processus || document.processus_id === filtres.processus) &&
      (!filtres.ligne || document.ligne_id === filtres.ligne) &&
      (!filtres.plan || document.plan_id === filtres.plan) &&
      (!filtres.fonction || document.fonction_id === filtres.fonction),
  );
}

/** Déduit les options d'un niveau PLPF à partir des documents déjà filtrés par les niveaux amont. */
export function optionsPlpf(
  documents: GedDocument[],
  niveau: GedPlpfLevel,
): ParametrageOption[] {
  const [idKey, labelKey] = CHAMPS_PLPF[niveau];
  const options = new Map<string, ParametrageOption>();

  for (const document of documents) {
    const id = document[idKey];
    if (id) {
      options.set(id, { id, label: document[labelKey] });
    }
  }

  return [...options.values()].sort((left, right) => left.label.localeCompare(right.label, 'fr'));
}

export function libelleAction(action: string): string {
  const LIBELLES: Record<string, string> = {
    CREATE_DOCUMENT: 'Document ajouté',
    UPLOAD_VERSION: 'Nouvelle version ajoutée',
  };

  return LIBELLES[action] ?? action;
}
