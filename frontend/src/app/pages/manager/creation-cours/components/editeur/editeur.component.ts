import { Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { EditorModule } from '@tinymce/tinymce-angular';

const ENTITES_HTML: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

@Component({
  selector: 'app-editeur-cours',
  standalone: true,
  imports: [FormsModule, EditorModule],
  templateUrl: './editeur.component.html',
  styleUrls: ['./editeur.component.scss'],
})
export class EditeurComponent implements OnInit {
  @Input() documentSelection: File | null = null;
  @Output() contenuSauvegarde = new EventEmitter<string>();

  // Variable liée au contenu du cours
  contenuCours: string = '<p>Saisissez le contenu de votre cours ici...</p>';
  chargementDocument = false;
  erreurLectureDocument = '';

  ngOnInit(): void {
    void this.chargerDocumentSelectionne();
  }

  private async chargerDocumentSelectionne(): Promise<void> {
    if (!this.documentSelection) {
      return;
    }

    this.chargementDocument = true;
    this.erreurLectureDocument = '';

    try {
      const texte = await this.documentSelection.text();
      const contenu = texte
        .replace(/[&<>"']/g, (caractere) => ENTITES_HTML[caractere])
        .replace(/\r?\n(?:[ \t]*\r?\n)+/g, '</p><p>')
        .replace(/\r?\n/g, '<br>');
      this.contenuCours = `<p>${contenu}</p>`.replace(/<p><\/p>/g, '<p><br></p>');
    } catch {
      this.erreurLectureDocument = 'Impossible de lire ce document. Vérifiez son format et réessayez.';
    } finally {
      this.chargementDocument = false;
    }
  }

  // Configuration de TinyMCE
  tinyMceConfig = {
    height: 880,
    min_height: 600,
    menubar: true,
    base_url: '/tinymce',
    suffix: '.min',
    uploadcarePublicKey: "",
    plugins: [
      'advlist', 'autolink', 'lists', 'link', 'image', 'charmap', 'preview',
      'anchor', 'searchreplace', 'visualblocks', 'code', 'fullscreen',
      'insertdatetime', 'media', 'table', 'code', 'help', 'wordcount'
    ],
    toolbar:
      'undo redo | blocks | bold italic backcolor | ' +
      'alignleft aligncenter alignright alignjustify | ' +
      'bullist numlist outdent indent | removeformat | help',
    content_style: 'body { font-family:Helvetica,Arial,sans-serif; font-size:14px }',

  };

  sauvegarderCours(): void {
    this.contenuSauvegarde.emit(this.contenuCours);
  }
}
