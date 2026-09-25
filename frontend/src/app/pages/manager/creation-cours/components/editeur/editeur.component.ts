import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { EditorModule } from '@tinymce/tinymce-angular';

@Component({
  selector: 'app-editeur-cours',
  standalone: true,
  imports: [FormsModule, EditorModule],
  templateUrl: './editeur.component.html',
  styleUrls: ['./editeur.component.scss'],
})
export class EditeurComponent {
  // Variable liée au contenu du cours
  contenuCours: string = '<p>Saisissez le contenu de votre cours ici...</p>';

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
    console.log('Contenu à enregistrer :', this.contenuCours);
    // Envoyez contenuCours à votre service backend / API
  }
}
