import { describe, expect, it } from 'vitest';
import { detectImageType, imageUrl, mediaKey, newImageKey, replacedImage } from '~/server/media/images';

const bytes = (...b: number[]) => new Uint8Array([...b, ...new Array(16).fill(0)]);

describe('detectImageType', () => {
  it('recognises JPEG, PNG and WebP by their first bytes', () => {
    expect(detectImageType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe('jpg');
    expect(detectImageType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe('png');
    expect(detectImageType(bytes(0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50))).toBe('webp');
  });
  it('rejects anything else, whatever it claims to be', () => {
    expect(detectImageType(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg">'))).toBeNull();
    expect(detectImageType(bytes(0x47, 0x49, 0x46, 0x38))).toBeNull(); // GIF
    expect(detectImageType(bytes(0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x41, 0x56, 0x45))).toBeNull(); // WAV
    expect(detectImageType(new Uint8Array())).toBeNull();
  });
});

describe('image keys and URLs', () => {
  it('keeps the tenant in the key but not in the URL', () => {
    const key = newImageKey('t_demo', 'webp');
    expect(key).toMatch(/^t_demo\/[0-9a-f-]{36}\.webp$/);
    const url = imageUrl(key)!;
    expect(url).toMatch(/^\/media\/[0-9a-f-]{36}\.webp$/);
    expect(url).not.toContain('t_demo');
    expect(mediaKey('t_demo', url.slice('/media/'.length))).toBe(key);
  });

  it('maps a URL to the requesting tenant only', () => {
    const file = newImageKey('t_a', 'jpg').split('/')[1];
    expect(mediaKey('t_b', file)).toBe(`t_b/${file}`);
  });

  it('refuses file names it would never issue', () => {
    for (const f of ['../t_other/x.jpg', 'x.jpg', 'a/b.webp', '', `${crypto.randomUUID()}.svg`, `${crypto.randomUUID()}.jpg/..`]) {
      expect(mediaKey('t_demo', f)).toBeNull();
    }
  });

  it('has no URL without a key', () => {
    expect(imageUrl(null)).toBeNull();
    expect(imageUrl('')).toBeNull();
  });
});

describe('replacedImage', () => {
  it('keeps the photo when it was not touched', () => expect(replacedImage('t/a.jpg', undefined)).toBeNull());
  it('drops the old photo when replaced or removed', () => {
    expect(replacedImage('t/a.jpg', 't/b.jpg')).toBe('t/a.jpg');
    expect(replacedImage('t/a.jpg', null)).toBe('t/a.jpg');
  });
  it('has nothing to drop without an old photo, or when it is the same', () => {
    expect(replacedImage(null, 't/b.jpg')).toBeNull();
    expect(replacedImage('t/a.jpg', 't/a.jpg')).toBeNull();
  });
});
