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
      'undo redo | blocks | bold italic backcolor | ' +
      'alignleft aligncenter alignright alignjustify | ' +
      'bullist numlist outdent indent | link | removeformat | help',
    content_security_policy:
      "default-src 'self'; img-src 'self' data: blob: http: https:; media-src 'self' data: blob: http://localhost:8000 http://192.168.12.170; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self' data:;",
    content_style:
      'body { font-family:Helvetica,Arial,sans-serif; font-size:14px } img { max-width:100%; height:auto; }',
  };
}

