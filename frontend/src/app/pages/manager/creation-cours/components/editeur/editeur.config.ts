/** Configuration TinyMCE auto-hébergée pour l’édition de texte uniquement. */
export function creerConfigTinyMce() {
  return {
    height: 880,
    min_height: 600,
    menubar: true,
    base_url: '/tinymce',
    suffix: '.min',
    plugins: [
      'advlist',
      'autolink',
      'image',
      'lists',
      'link',
      'charmap',
      'preview',
      'anchor',
      'searchreplace',
      'visualblocks',
      'code',
      'fullscreen',
      'insertdatetime',
      'table',
      'help',
      'wordcount',
    ],
    toolbar:
      'undo redo | blocks | fontfamily fontsize | bold italic forecolor backcolor | image | ' +
      'alignleft aligncenter alignright alignjustify | ' +
      'bullist numlist outdent indent | link | removeformat | help',
    file_picker_types: 'image',
    file_picker_callback: (
      callback: (url: string, meta?: Record<string, any>) => void,
      _value: string,
      meta: Record<string, any>,
    ) => {
      if (meta['filetype'] !== 'image') return;
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.addEventListener('change', () => {
        const file = input.files?.[0];
        if (!file?.type.startsWith('image/')) return;
        const reader = new FileReader();
        reader.addEventListener('load', () => {
          if (typeof reader.result === 'string') {
            callback(reader.result, { alt: file.name });
          }
        });
        reader.readAsDataURL(file);
      });
      input.click();
    },
    extended_valid_elements: 'div[class|id|style],p[style],span[style]',
    valid_styles: {
      '*': 'color,font-size,font-family,font-weight,font-style,text-decoration,text-align,line-height,' +
        'position,left,top,width,height,box-sizing,overflow,margin,background',
    },
    font_size_formats: '8pt 9pt 10pt 11pt 12pt 14pt 16pt 18pt 24pt 36pt',
    content_security_policy:
      "default-src 'self'; img-src 'self' data: blob: http: https:; media-src 'self' data: blob: http://localhost:8000 http://192.168.12.170; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self' data:;",
    content_style:
      'html { min-height:100%; background:#fff; } ' +
      'body { box-sizing:border-box; min-height:100%; margin:0; padding:16px 0; ' +
        'background:#fff; font-family:Helvetica,Arial,sans-serif; font-size:12pt; } ' +
      'table { width:100%; max-width:100%; margin:1.25em 0; border:1px solid #cbd5ce; ' +
        'border-collapse:separate; border-spacing:0; table-layout:auto; } ' +
      'th,td { min-width:7rem; padding:10px 12px; border-right:1px solid #cbd5ce; ' +
        'border-bottom:1px solid #cbd5ce; text-align:left; vertical-align:top; ' +
        'font-size:0.95em; line-height:1.55; white-space:normal; overflow-wrap:anywhere; } ' +
      'tr > :last-child { border-right:0; } tbody tr:last-child > * { border-bottom:0; } ' +
      'th { background:#edf5ef; font-weight:bold; } ' +
      'td p,th p { margin:0 0 0.65em; line-height:inherit; } ' +
      'td p:last-child,th p:last-child { margin-bottom:0; } ' +
      'td ul,td ol,th ul,th ol { margin:0.35em 0; padding-left:1.4em; } ' +
      'img { max-width:100%; height:auto; }',
  };
}
