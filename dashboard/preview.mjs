import fs from 'node:fs';
import path from 'node:path';
import { createHmac, randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { git } from '../cli/lib/util.mjs';

const types = { html: 'text/html', htm: 'text/html', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', json: 'application/json',
  svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', ico: 'image/x-icon',
  woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', avif: 'image/avif' };

function localPages(dir, prefix = '') {
  const result = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.') || e.name === 'node_modules') continue;
    const file = prefix + e.name;
    if (e.isDirectory()) result.push(...localPages(path.join(dir, e.name), file + '/'));
    if (e.isFile() && /\.html?$/i.test(file)) result.push(file);
  }
  return result;
}

export function previewRegistry() {
  const key = randomBytes(32), sources = new Map();
  return {
    register(root, ref, manifest) {
      const dir = path.join(root, 'prototype');
      let files;
      if (ref) files = git(['ls-tree', '-rz', ref, '--', 'prototype/'], { cwd: root }).split('\0')
        .filter((entry) => /^100(?:644|755) blob /.test(entry) && /\.html?$/i.test(entry)).map((entry) => entry.slice(entry.indexOf('\t') + '\tprototype/'.length));
      else {
        try { if (fs.realpathSync(dir) !== dir) return; files = localPages(dir); } catch { return; }
      }
      files = files.filter((file) => !file.split('/').some((part) => part.startsWith('.'))).sort();
      if (!files.length) return;
      const id = createHmac('sha256', key).update(JSON.stringify([root, ref])).digest('hex').slice(0, 32);
      sources.set(id, { root, ref });
      const pages = [];
      for (const match of manifest.matchAll(/\[([^\]]+)\]\(([^)]+)\)/g)) {
        const [file, hash] = match[2].replace(/^\.\//, '').split('#');
        if (files.includes(file)) pages.push({ title: match[1], file, hash });
      }
      for (const file of files) if (!pages.some((p) => p.file === file && !p.hash)) pages.push({ title: file, file });
      return { base: `/preview/${id}/`, pages };
    },
    read(id, file) {
      const source = sources.get(id);
      const ext = path.extname(file).slice(1).toLowerCase();
      if (!source || !Object.hasOwn(types, ext) || /[\\\0]/.test(file) || file.split('/').some((p) => !p || p.startsWith('.'))) return;
      const rel = 'prototype/' + file;
      try {
        let body;
        if (source.ref) {
          const entry = git(['--literal-pathspecs', 'ls-tree', '-z', source.ref, '--', rel], { cwd: source.root });
          if (!/^100(?:644|755) blob /.test(entry)) return;
          body = execFileSync('git', ['show', `${source.ref}:${rel}`], { cwd: source.root, maxBuffer: 32 * 1024 * 1024 });
        } else {
          const abs = path.join(source.root, rel);
          if (fs.realpathSync(abs) !== abs || !fs.statSync(abs).isFile()) return;
          body = fs.readFileSync(abs);
        }
        return { type: types[ext], body };
      } catch { return; }
    },
    reset() { sources.clear(); },
  };
}
