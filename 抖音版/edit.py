"""Edit a patch as ordinary sources, without changing the shared checkout."""

import argparse
import shutil
import subprocess
from pathlib import Path
from tempfile import mkdtemp
from run import HERE, ROOT, WORK, apply_patch

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('name', choices=[p.stem for p in (HERE / 'patches').glob('*.patch')])
parser.add_argument('--save', action='store_true')
args = parser.parse_args()
patch = HERE / 'patches' / (args.name + '.patch')
folder = WORK / ('edit-' + args.name)
base, edited = folder / 'a', folder / 'b'
original = folder / 'original.patch'

if not args.save:
    if folder.exists():
        raise SystemExit(f'已存在编辑目录，请继续编辑或移走 {folder}')
    folder.mkdir(parents=True)
    shutil.copyfile(patch, original)
    for line in patch.read_text(encoding='utf8').splitlines():
        if line.startswith('--- a/'):
            path = Path(line[6:])
            if '..' in path.parts or path.parts[0] not in ('play', 'tools'):
                raise ValueError(path)
            (base / path).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(ROOT / path, base / path)
    shutil.copytree(base, edited)
    print('编辑目录', edited, flush=True)
    # Keep failed hunks next to their targets for manual reconciliation.
    apply_patch(edited, patch, '--reject')
else:
    if not original.exists() or original.read_bytes() != patch.read_bytes():
        raise SystemExit('未开始编辑或补丁已变化，请检查编辑目录')
    files = {p.relative_to(base) for p in base.rglob('*') if p.is_file()}
    if files != {p.relative_to(edited) for p in edited.rglob('*') if p.is_file()}:
        raise SystemExit('请处理 .rej 文件，并保持文件清单不变。新增文件放在 src 下。')
    if any((base / p).read_bytes() != (ROOT / p).read_bytes() for p in files):
        raise SystemExit('编辑期间主项目已变化，请保留编辑目录并重新对比')
    diff = subprocess.run(['git', '-c', 'diff.suppressBlankEmpty=true', 'diff', '--no-index',
                           '--no-prefix', '--no-color', '--no-ext-diff', 'a', 'b'], cwd=folder, stdout=subprocess.PIPE)
    if diff.returncode != 1 or not diff.stdout:
        raise SystemExit('未生成有效差异，保留原补丁')
    candidate = folder / 'updated.patch'
    candidate.write_bytes(diff.stdout)
    apply_patch(base, candidate, '--check')
    candidate.replace(patch)
    print('已保存', patch)
    # Preserve the last editing session locally, including any editor notes.
    backups = WORK / 'backups'
    backups.mkdir(exist_ok=True)
    folder.rename(Path(mkdtemp(dir=backups)) / args.name)
