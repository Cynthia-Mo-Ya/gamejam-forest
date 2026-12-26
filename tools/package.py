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
DIST = WORK / 'dist'
OUT_HTML = DIST / 'TimberValley.html'
OUT_ZIP = DIST / 'TimberValley.zip'


def bundle(editor: bool = False, lan: bool = False, playtest: bool = False, douyin: bool = False) -> str:
    node = shutil.which('node')
    if not node:
        raise RuntimeError('Node.js 22.18+ is required to build the offline page')
    if not (ROOT / 'node_modules').is_dir():
        npm = shutil.which('npm')
        if not npm:
            raise RuntimeError('Run npm ci before building the offline page')
        subprocess.run([npm, 'ci', '--ignore-scripts'], cwd=ROOT, check=True)
    command = [node, 'tools/bundle.mjs']
    if editor:
        command.append('--editor')
    if douyin:
        command.append('--douyin')
    if playtest:
        command.append('--playtest')
    if lan:
        command.append('--lan')
    subprocess.run(command, cwd=ROOT, check=True)
    if lan:
        return ''
    name = 'douyin' if douyin else 'game'
    return (WORK / f'package-stage/{name}.bundle.js').read_text(encoding='utf-8')


def inline_html(script: str, *, opening: bool = True) -> bytes:
    source = (ROOT / 'index.html').read_text(encoding='utf-8')
    source = source.replace('<link rel="manifest" href="./manifest.json">', '')
    # Cover layers use <img src> and the HUD's inline SVGs use <image href>.
    def embed_image(match: re.Match[str]) -> str:
        attribute, path, extension = match.groups()
        subtype = 'jpeg' if extension == 'jpg' else extension
        data = base64.b64encode((ROOT / path).read_bytes()).decode('ascii')
        return f'{attribute}="data:image/{subtype};base64,{data}"'

    source = re.sub(r'\b(src|href)="\./(assets/(?:hud|cover)/[\w-]+\.(jpe?g|png|webp))"', embed_image, source)
    for name in ('hud', 'cover', 'market', 'face-studio'):
        css = (ROOT / f'play/{name}.css').read_text(encoding='utf-8')
        tag = f'<link rel="stylesheet" href="./play/{name}.css">'
        if source.count(tag) != 1:
            raise RuntimeError(f'Expected one stylesheet tag for {name}')
        source = source.replace(tag, f'<style>\n{css}\n</style>')
    # Standalone exports replace the entire development entry, including the file-open hint.
    entries = re.findall(r'<script type="module" id="game-entry">.*?</script>', source, re.S)
    if len(entries) != 1 or re.search(r'</script\b', script, re.I):
        raise RuntimeError('Unexpected script tag in the entry page or browser bundle')
    tag = entries[0]
    license_text = '\n'.join((ROOT / 'play/vendor' / name).read_text(encoding='utf-8')
                             for name in ('LICENSE',))
    license_text += '\n' + (ROOT / 'node_modules/fflate/LICENSE').read_text(encoding='utf-8')
    rapier = (ROOT / 'play/vendor/LICENSE.rapier').read_text(encoding='utf-8')
    license_text += '\nRapier 3D · Dimforge\n' + rapier.replace('http://', '')
    # Keep the bundled typeface's copyright and full license with the page.
    ofl = (ROOT / 'DoudouFace/assets/OFL.txt').read_text(encoding='utf-8')
    license_text += '\n' + ofl.replace('https://', '')
    html = source.replace(tag, f'<!--\n{license_text}\n-->\n<script type="module">\n{script}\n</script>')
    if re.search(r'https?://|\b(?:fetch|eval)\s*\(|\bXMLHttpRequest\b|<script\b[^>]*\bsrc=', html, re.I):
        raise RuntimeError('Offline page contains an external reference or unsupported API')
    # The standalone player draws the 3D shots and only needs the soundtrack.
    if not opening:
        html = re.sub(r'<template id="opening">.*?</template>', '', html, count=1, flags=re.S)
    else:
        track = 'assets/cinematics/opening.m4a'
        src = f'src="./{track}"'
        if html.count(src) != 1 or '<video' in html:
            raise RuntimeError('Expected a single opening soundtrack')
        data = base64.b64encode((ROOT / track).read_bytes()).decode('ascii')
        html = html.replace(src, f'src="data:audio/mp4;base64,{data}"')
    return html.encode('utf-8')


def main() -> None:
    parser = argparse.ArgumentParser()
    targets = parser.add_mutually_exclusive_group()
    targets.add_argument('--lan', action='store_true', help='Build the fast HTTP client for the LAN server')
    targets.add_argument('--editor', action='store_true', help='Build the separate development editor')
    targets.add_argument('--playtest', action='store_true', help='Build a separate 30 MB playtest without the opening film')
    targets.add_argument('--douyin', action='store_true', help='Build the landscape Interactive Space edition')
    args = parser.parse_args()
    if args.lan:
        bundle(lan=True)
        return
    page = inline_html(bundle(args.editor, playtest=args.playtest, douyin=args.douyin), opening=not (args.editor or args.playtest))
    if args.editor:
        DIST.mkdir(parents=True, exist_ok=True)
        target = DIST / 'TimberValley-editor.html'
        target.write_bytes(page)
        print('EDITOR', target)
        return
    output = DIST / 'playtest' if args.playtest else DIST
    if args.douyin:
        import sys
        sys.path.insert(0, str(ROOT / '抖音版' / 'src'))
        from package_space import prepare_page
        output = DIST / 'douyin'
        page = prepare_page(page)
        output.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(WORK / 'package-stage/icon.png', output / 'icon.png')
    offline = output / 'offline'
    out_html, out_zip = output / OUT_HTML.name, output / OUT_ZIP.name
    offline.mkdir(parents=True, exist_ok=True)
    (offline / 'index.html').write_bytes(page)
    out_html.write_bytes(page)
    with zipfile.ZipFile(out_zip, 'w') as archive:
        entry = zipfile.ZipInfo('index.html', date_time=(1980, 1, 1, 0, 0, 0))
        entry.create_system = 3
        entry.external_attr = 0o100644 << 16
        archive.writestr(entry, page, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
    with zipfile.ZipFile(out_zip) as archive:
        if archive.namelist() != ['index.html'] or archive.read('index.html') != page:
            raise RuntimeError('ZIP did not round-trip the single offline page')
    if args.douyin and max(len(page), out_zip.stat().st_size) > 50_000_000:
        raise RuntimeError('Interactive Space package exceeds 50 MB')
    if args.douyin:
        print('INTERACTIVE SPACE', out_zip)
    if args.playtest and max(len(page), out_zip.stat().st_size) > 30_000_000:
        raise RuntimeError('Playtest package exceeds 30 MB')
    print('PACKAGE ' + json.dumps({'html_bytes': len(page), 'zip_bytes': out_zip.stat().st_size}))


if __name__ == '__main__':
    main()
