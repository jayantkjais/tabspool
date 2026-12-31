"""Build a reproducible extension ZIP and a self-contained HTML alternative."""
from hashlib import sha256
import json
from pathlib import Path
import re
import subprocess
import sys
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
INCLUDED = """app.js example.js importer.js index.html launch.js manifest.json
mark.svg persistence.js plan.js recovery.js style.css transfer.js view.js""".split()
EXAMPLES = ['reading-list.txt', 'already-saved.txt']
FONTS = ['public-sans', 'jetbrains-mono', 'bricolage']


def entries():
    manifest = json.loads((ROOT / 'extension/manifest.json').read_text('utf-8'))
    if manifest['permissions'] != ['storage'] or manifest['optional_permissions'] != ['tabs']:
        raise ValueError('Check the shipping permissions')
    if manifest.keys() & {'host_permissions', 'optional_host_permissions', 'content_scripts',
                          'externally_connectable', 'web_accessible_resources'}:
        raise ValueError('Unexpected site access')
    if manifest.get('incognito') != 'not_allowed':
        raise ValueError('Unexpected private window policy')
    icons = set(manifest['icons'].values()) | set(manifest['action']['default_icon'].values())
    if {f'icons/{size}.png' for size in (16, 24, 32, 48, 64, 128)} != icons:
        raise ValueError('Unexpected icon files')
    members = ['LICENSE', 'START HERE.txt', 'PRIVACY.md']
    members += ['examples/' + name for name in EXAMPLES]
    members += ['extension/' + name for name in INCLUDED + sorted(icons)]
    members += ['extension/fonts/' + name + suffix for name in FONTS for suffix in ('.woff2', '-OFL.txt')]
    for name in sorted(members):
        path = ROOT / name
        if path.is_symlink() or path.resolve() != path or not path.is_file() or path.stat().st_size == 0:
            raise ValueError('Missing or invalid file: ' + name)
        yield 'Tabspool/' + name, path.read_bytes()


def build(folder):
    version = json.loads((ROOT / 'package.json').read_text('utf-8'))['version']
    if not re.fullmatch(r'\d+\.\d+\.\d+', version):
        raise ValueError('Unexpected version')
    manifest = json.loads((ROOT / 'extension/manifest.json').read_text('utf-8'))
    if manifest['version'] != version:
        raise ValueError('The manifest and package versions must match')
    folder.mkdir(exist_ok=True, parents=True)
    name = 'tabspool-' + version
    archive = folder / (name + '.zip')
    preview = folder / 'tabspool.html'
    subprocess.run(['node', 'scripts/preview.mjs', str(folder)], cwd=ROOT, check=True)
    site = ROOT / 'docs/index.html'
    if not site.is_file() or site.read_bytes() != preview.read_bytes():
        raise ValueError('Run npm run pages first. The hosted and offline apps must match.')
    with ZipFile(archive, 'w') as output:
        for filename, data in entries():
            info = ZipInfo(filename, (2026, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            output.writestr(info, data, compress_type=ZIP_DEFLATED, compresslevel=9)
    with ZipFile(archive) as source:
        if source.testzip() is not None:
            raise ValueError('ZIP integrity check failed')
        if source.namelist() != [filename for filename, _ in entries()]:
            raise ValueError('File list mismatch')
        for filename, data in entries():
            if source.read(filename) != data:
                raise ValueError('Unpacked file mismatch: ' + filename)
    lines = [sha256(f.read_bytes()).hexdigest() + '  ' + f.name for f in (archive, preview)]
    (folder / (name + '.sha256')).write_bytes(('\n'.join(lines) + '\n').encode('ascii'))
    print('\n'.join(lines))


if __name__ == '__main__':
    build(Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else ROOT / '.artifacts')
