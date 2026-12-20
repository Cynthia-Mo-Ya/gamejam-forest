"""Build a self-contained 豆豆谷 HTML and a ZIP with that page as its sole entry."""

from __future__ import annotations

import argparse
import base64
import json
import re
import shutil
import subprocess
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WORK = ROOT / '.work'
DEPS = WORK / 'packdeps'
DIST = WORK / 'dist'
OUT_HTML = DIST / 'TimberValley.html'
OUT_ZIP = DIST / 'TimberValley.zip'


def bundle(editor: bool = False, lan: bool = False) -> str:
    node = shutil.which('node')
    if not node:
        raise RuntimeError('Node.js 18+ is required to build the offline page')
    # Use the JS API on every OS. The bin/esbuild launcher may be a native binary.
    if not (DEPS / 'node_modules/esbuild/lib/main.js').is_file():
        npm = shutil.which('npm')
        if not npm:
            raise RuntimeError('npm is required for the initial esbuild installation')
        DEPS.mkdir(parents=True, exist_ok=True)
        subprocess.run([npm, '--prefix', str(DEPS), 'install', '--no-save',
                        '--no-package-lock', 'esbuild@0.25.0'], cwd=ROOT, check=True)
    # Reuse the bear texture workflow's sharp when installed. Keep its
    # dependencies separate from the esbuild prefix on clean checkouts.
    pet_deps = WORK / 'pet-deps'
    if not any((base / 'node_modules/sharp/package.json').is_file()
               for base in (pet_deps, WORK / 'bears/variants-deps')):
        npm = shutil.which('npm')
        if not npm:
            raise RuntimeError('npm is required for the initial sharp installation')
        pet_deps.mkdir(parents=True, exist_ok=True)
        subprocess.run([npm, '--prefix', str(pet_deps), 'install', '--no-save',
                        '--no-package-lock', 'sharp@0.33.5'], cwd=ROOT, check=True)
    command = [node, 'tools/bundle.mjs']
    if editor:
        command.append('--editor')
    if lan:
        command.append('--lan')
    subprocess.run(command, cwd=ROOT, check=True)
    if lan:
        return ''
    return (WORK / 'package-stage/game.bundle.js').read_text(encoding='utf-8')


def inline_html(script: str) -> bytes:
    source = (ROOT / 'index.html').read_text(encoding='utf-8')
    # Only the source index redirects a double click to the standalone game.
    source = re.sub(r'<script id="file-entry">.*?</script>\n', '', source, count=1, flags=re.S)
    # Preserve the inline SVG clips and ink mask in the single-file build.
    for path in set(re.findall(r'href="\./(assets/hud/[\w-]+\.jpg)"', source)):
        data = base64.b64encode((ROOT / path).read_bytes()).decode('ascii')
        source = source.replace(f'href="./{path}"', f'href="data:image/jpeg;base64,{data}"')
    for name in ('hud', 'market', 'face-studio'):
        css = (ROOT / f'play/{name}.css').read_text(encoding='utf-8')
        tag = f'<link rel="stylesheet" href="./play/{name}.css">'
        if source.count(tag) != 1:
            raise RuntimeError(f'Expected one stylesheet tag for {name}')
        source = source.replace(tag, f'<style>\n{css}\n</style>')
    tag = '<script type="module" src="./play/boot.js"></script>'
    if source.count(tag) != 1 or re.search(r'</script\b', script, re.I):
        raise RuntimeError('Unexpected script tag in the entry page or browser bundle')
    license_text = '\n'.join((ROOT / 'play/vendor' / name).read_text(encoding='utf-8')
                             for name in ('LICENSE', 'LICENSE.cannon-es'))
    # Keep the bundled typeface's copyright and full license with the page.
    ofl = (ROOT / 'DoudouFace/assets/OFL.txt').read_text(encoding='utf-8')
    license_text += '\n' + ofl.replace('https://', '')
    html = source.replace(tag, f'<!--\n{license_text}\n-->\n<script>\n{script}\n</script>')
    if re.search(r'https?://|\b(?:fetch|eval)\s*\(|\bXMLHttpRequest\b|<script\b[^>]*\bsrc=', html, re.I):
        raise RuntimeError('Offline page contains an external reference or unsupported API')
    return html.encode('utf-8')


def main() -> None:
    parser = argparse.ArgumentParser()
    targets = parser.add_mutually_exclusive_group()
    targets.add_argument('--lan', action='store_true', help='Build the fast HTTP client for the LAN server')
    targets.add_argument('--editor', action='store_true', help='Build the separate development editor')
    args = parser.parse_args()
    if args.lan:
        bundle(lan=True)
        return
    page = inline_html(bundle(args.editor))
    if args.editor:
        DIST.mkdir(parents=True, exist_ok=True)
        target = DIST / 'TimberValley-editor.html'
        target.write_bytes(page)
        print('EDITOR', target)
        return
    offline = DIST / 'offline'
    offline.mkdir(parents=True, exist_ok=True)
    (offline / 'index.html').write_bytes(page)
    OUT_HTML.write_bytes(page)
    with zipfile.ZipFile(OUT_ZIP, 'w') as archive:
        entry = zipfile.ZipInfo('index.html', date_time=(1980, 1, 1, 0, 0, 0))
        entry.create_system = 3
        entry.external_attr = 0o100644 << 16
        archive.writestr(entry, page, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
    with zipfile.ZipFile(OUT_ZIP) as archive:
        if archive.namelist() != ['index.html'] or archive.read('index.html') != page:
            raise RuntimeError('ZIP did not round-trip the single offline page')
    if max(len(page), OUT_ZIP.stat().st_size) > 30_000_000:
        raise RuntimeError('Playtest package exceeds 30 MB')
    shutil.copyfile(OUT_HTML, ROOT / OUT_HTML.name)
    print('PACKAGE ' + json.dumps({'html_bytes': len(page), 'zip_bytes': OUT_ZIP.stat().st_size}))


if __name__ == '__main__':
    main()
