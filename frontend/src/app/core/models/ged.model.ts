export interface GedVersion {
  id: string;
  number: number;
  filename: string;
  size: number;
  sha256: string;
  mime_type: string;
  comment: string;
  uploaded_by: string;
  uploaded_at: string;
}

export interface GedDocument {
  id: string;
  titre: string;
  description: string;
  processus_id: string;
  processus_label: string;
  ligne_id: string;
  ligne_label: string;
  plan_id: string;
  plan_label: string;
  fonction_id: string;
  fonction_label: string;
  created_at: string;
  created_by: string;
  current_version: number;
  version_count: number;
  versions: GedVersion[];
}

export interface GedHistoryEntry {
  id: string;
  action: string;
  user_id: string;
  date: string;
  details: string;
}

export type GedPlpfLevel = 'processus' | 'ligne' | 'plan' | 'fonction';
