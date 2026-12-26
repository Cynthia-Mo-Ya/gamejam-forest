"""Build the embedded app from shared source. No copy of the repository is needed."""
from pathlib import Path
import shutil
import subprocess
import sys

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent


def main() -> None:
    task, *args = sys.argv[1:] or ['build']
    if task == 'build':
        subprocess.run([sys.executable, 'tools/package.py', '--douyin'], cwd=ROOT, check=True)
        output = ROOT / '.work/dist/douyin'
        for name in ('TimberValley.html', 'TimberValley.zip', 'icon.png'):
            target = HERE / name
            if not target.exists() or (output / name).read_bytes() != target.read_bytes():
                shutil.copyfile(output / name, target)
        return
    if task == 'ios':
        command = ['node', 'tools/ios-test/run.mjs', '--modes', 'douyin']
    elif task == 'startup':
        command = ['node', 'tools/startup-benchmark.mjs', '--modes', 'offline',
                   '--offline', str(HERE / 'TimberValley.html'), '--label', 'douyin']
    else:
        sys.exit('python3 run.py build | ios | startup')
    subprocess.run([*command, *args], cwd=ROOT, check=True)


if __name__ == '__main__':
    main()
