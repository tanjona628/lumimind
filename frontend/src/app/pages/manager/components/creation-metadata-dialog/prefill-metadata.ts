import { CourseMetadata } from '../../../../core/models/cours.model';
import { PlpfSelection } from '../../shared/plpf-selection.service';

/**
 * Préremplissage des métadonnées à partir de la classification PLPF.
 *
 * Le GPAO n'expose que des libellés (`{ id, label }`) : on compose donc des
 * propositions à partir des 4 niveaux retenus, que le formateur corrige ensuite.
 */

/** Libellés non vides, du plus général au plus spécifique. */
function etageRempli(selection: PlpfSelection): string[] {
  return [selection.libelles.processus, selection.libelles.ligne, selection.libelles.plan, selection.libelles.fonction].filter(
    (libelle) => libelle.trim().length > 0,
  );
}

/** Désignation la plus précise disponible, ex. « Maintenanceconditionnement ». */
function cible(selection: PlpfSelection): string {
  return selection.libelles.fonction.trim() || selection.libelles.plan.trim() || cibleParente(selection);
}

/** Libellé du niveau parent, pour rester lisible quand la fonction est absente. */
function cibleParente(selection: PlpfSelection): string {
  return selection.libelles.plan.trim() || selection.libelles.ligne.trim() || selection.libelles.processus.trim();
}

function prefillTitre(selection: PlpfSelection): string {
  const libelle = cible(selection);
  return libelle ? `${libelle} - Formation` : '';
}

function prefillDescription(selection: PlpfSelection): string {
  const etages = etageRempli(selection);
  return etages.length
    ? `Cours rattaché à la branche ${etages.join(' > ')}.`
    : '';
}

function prefillObjectifs(selection: PlpfSelection): string {
  const libelle = cible(selection);
  return libelle
    ? `Rendre les participants autonomes sur ${libelle.toLocaleLowerCase('fr-FR')}.`
    : '';
}

function prefillPublicCible(selection: PlpfSelection): string {
  const ligne = selection.libelles.ligne.trim();
  const processus = selection.libelles.processus.trim();
  if (ligne) {
    return `Opérateurs et techniciens de la ligne ${ligne}`;
  }
  return processus ? `Opérateurs et techniciens du processus ${processus}` : '';
}

export function prefillMetadata(selection: PlpfSelection): CourseMetadata {
  return {
    titre: prefillTitre(selection),
    description: prefillDescription(selection),
    objectifs: prefillObjectifs(selection),
    public_cible: prefillPublicCible(selection),
  };
}
