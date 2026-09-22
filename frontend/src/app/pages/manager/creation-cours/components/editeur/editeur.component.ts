import { AfterViewInit, Component, ElementRef, EventEmitter, Inject, Input, OnChanges, OnDestroy, Output, PLATFORM_ID, SimpleChanges, ViewChild } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import { LeconCours } from '../../creation-cours.models';

@Component({
  selector: 'app-editeur-cours',
  standalone: true,
  templateUrl: './editeur.component.html',
  styleUrl: './editeur.component.scss',
})
export class EditeurCoursComponent implements AfterViewInit, OnChanges, OnDestroy {
  @Input() lecon?: LeconCours;
  @Input() selectionCode = '';
  @Output() contenuChange = new EventEmitter<string>();
  @Output() generationDemandee = new EventEmitter<void>();

  @ViewChild('editorElement') editorElement?: ElementRef<HTMLDivElement>;
  private editor?: Editor;

  constructor(@Inject(PLATFORM_ID) private readonly platformId: object) {}

  ngAfterViewInit(): void {
    if (!isPlatformBrowser(this.platformId) || !this.editorElement) {
      return;
    }

    this.editor = new Editor({
      element: this.editorElement.nativeElement,
      extensions: [StarterKit, Link.configure({ openOnClick: false })],
      content: this.lecon?.contenu ?? '',
      onUpdate: ({ editor }) => this.contenuChange.emit(editor.getHTML()),
      editorProps: {
        attributes: { class: 'tiptap-content' },
      },
    });
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['lecon'] && this.editor) {
      this.editor.commands.setContent(this.lecon?.contenu ?? '', { emitUpdate: false });
    }
  }

  executerCommande(commande: string): void {
    if (!this.editor) {
      return;
    }

    const chain = this.editor.chain().focus();
    if (commande === 'bold') chain.toggleBold().run();
    if (commande === 'italic') chain.toggleItalic().run();
    if (commande === 'bulletList') chain.toggleBulletList().run();
    if (commande === 'orderedList') chain.toggleOrderedList().run();
    if (commande === 'blockquote') chain.toggleBlockquote().run();
    if (commande === 'undo') chain.undo().run();
    if (commande === 'redo') chain.redo().run();
  }

  ngOnDestroy(): void {
    this.editor?.destroy();
  }
}
