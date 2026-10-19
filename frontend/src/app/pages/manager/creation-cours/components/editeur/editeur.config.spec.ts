import { describe, expect, it } from 'vitest';
import { creerConfigTinyMce } from './editeur.config';

describe('creerConfigTinyMce', () => {
  it('ne propose plus d’insertion ou de téléversement d’images et de médias', () => {
    const config = creerConfigTinyMce();

    expect(config.plugins).not.toContain('image');
    expect(config.plugins).not.toContain('media');
    expect(config.toolbar).not.toContain('image');
    expect(config.toolbar).not.toContain('media');
    expect(config.file_picker_callback).toBeUndefined();
  });
});
