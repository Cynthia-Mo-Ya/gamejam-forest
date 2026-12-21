"""Build and probe this edition in a disposable copy of the current checkout."""

import os
import shutil
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
WORK = HERE / '.work'


def apply_patch(stage, patch, *options):
    env = {k: v for k, v in os.environ.items() if not k.startswith('GIT_')}
    env['GIT_CEILING_DIRECTORIES'] = str(stage.parent)
    subprocess.run(['git', 'apply', '--whitespace=error', *options, patch], cwd=stage, env=env, check=True)


def prepare(stage, patches):
    # Only the two source trees receive patches. Never patch through a link
    # or let Git discover the parent checkout, even when run from a Git hook.
    for folder in ('play', 'tools'):
        shutil.copytree(ROOT / folder, stage / folder,
                        ignore=shutil.ignore_patterns('node_modules', '__pycache__', '.DS_Store'))
    for name in patches:
        apply_patch(stage, HERE / 'patches' / (name + '.patch'))
    if 'play' in patches:
        for source in (HERE / 'src').rglob('*'):
            if source.is_file() and '__pycache__' not in source.parts and source.name != '.DS_Store':
                target = stage / source.relative_to(HERE / 'src')
                if target.exists():
                    raise FileExistsError(f'适配文件与主项目重名，请检查 {target.relative_to(stage)}')
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(source, target)
    # Share large inputs, never the normal build directory or its cache.
    for name in ('node_modules', 'assets', 'scene', 'design', 'DoudouFace', 'server',
                 'index.html', 'package.json', 'package-lock.json'):
        (stage / name).symlink_to(ROOT / name, target_is_directory=(ROOT / name).is_dir())


def run(stage, task, args):
    if task == 'build':
        prepare(stage, ['play', 'build'])
        subprocess.run([sys.executable, 'tools/package.py', '--douyin'], cwd=stage, check=True)
        output = stage / '.work/dist/douyin'
        for name in ('TimberValley.html', 'TimberValley.zip', 'icon.png'):
            (output / name).replace(HERE / name)
        print('抖音版', HERE / 'TimberValley.zip')
        return

    prepare(stage, [task])
    results = 'ios' if task == 'ios' else 'browser'
    (stage / '.work/dist').mkdir(parents=True)
    (WORK / results).mkdir(exist_ok=True)
    (stage / '.work' / results).symlink_to(WORK / results, target_is_directory=True)
    page = HERE / 'TimberValley.html'
    if task == 'ios':
        (stage / 'Douyin.html').symlink_to(page)
        (stage / '.work/dist/TimberValley.html').symlink_to(ROOT / '.work/dist/TimberValley.html')
        command = ['node', 'tools/ios-test/run.mjs', '--modes', 'douyin']
    else:
        command = ['node', 'tools/startup-benchmark.mjs', '--modes', 'offline', '--offline', page]
    subprocess.run([*command, *args], cwd=stage, check=True)


if __name__ == '__main__':
    if len(sys.argv) < 2 or sys.argv[1] not in ('build', 'ios', 'startup'):
        sys.exit('python3 run.py build | ios | startup')
    if not (ROOT / 'node_modules').is_dir():
        sys.exit('请先在项目根目录运行 npm ci')
    WORK.mkdir(exist_ok=True)
    with TemporaryDirectory(dir=WORK) as temp:
        run(Path(temp), sys.argv[1], sys.argv[2:])
