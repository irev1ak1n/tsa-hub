// Checks a picture before it is uploaded. The storage bucket enforces size and
// type again on the server; this also checks that the file's contents match its
// type, so a renamed file is refused.

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const TYPES = {
    'image/png': { ext: 'png', matches: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
    'image/jpeg': { ext: 'jpg', matches: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
    'image/webp': { ext: 'webp', matches: (b) => ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP' },
    'image/gif': { ext: 'gif', matches: (b) => /^GIF8[79]a/.test(ascii(b, 0, 6)) },
};

const ascii = (bytes, a, b) => String.fromCharCode(...bytes.slice(a, b));

const hex = (buffer) => [...new Uint8Array(buffer)].map((x) => x.toString(16).padStart(2, '0')).join('');

// Resolves to { name, type } or rejects with a message for the editor. The name
// contains a fingerprint of the contents: a changed picture gets a new address,
// so nobody is left looking at a cached old one.
export async function prepareImage(file) {
    const type = TYPES[file.type];
    if (!type) throw new Error('Use a PNG, JPEG, WebP or GIF picture. SVG files are not accepted.');
    if (!file.size) throw new Error('That file is empty.');
    if (file.size > MAX_IMAGE_BYTES) throw new Error('Pictures must be 5 MB or smaller.');
    const buffer = await file.arrayBuffer();
    if (!type.matches(new Uint8Array(buffer.slice(0, 16)))) throw new Error('The file contents do not match its type.');
    const digest = hex(await crypto.subtle.digest('SHA-256', buffer)).slice(0, 16);
    const base = String(file.name || 'image').replace(/\.[^.]*$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'image';
    return { name: `${base}-${digest}.${type.ext}`, type: file.type };
}
