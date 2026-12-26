"""Assemble the embedded edition from the shared, self-contained page."""
import re
from pathlib import Path


def prepare_page(page: bytes) -> bytes:
    source = page.decode('utf-8')
    # Restrict HTML edits to the shell, before the bundle and embedded data.
    shell, marker, script = source.partition('<script type="module">')
    if not marker:
        raise RuntimeError('Missing embedded player script')

    def replace(pattern, replacement=''):
        nonlocal shell
        shell, count = re.subn(pattern, lambda _: replacement, shell, flags=re.S)
        if count != 1:
            raise RuntimeError(f'Expected a unique Interactive Space element: {pattern}')

    replace('<title>.*?</title>', '<title>一腚要发柴</title>')
    replace('<meta name="apple-mobile-web-app-title"[^>]+>', '<meta name="apple-mobile-web-app-title" content="一腚要发柴">')
    replace('<dialog class="rg-offline".*?</dialog>')
    replace('<button class="rg-multi".*?</button>',
            '<button class="rg-help" type="button" aria-label="玩法帮助" disabled></button>')
    replace('<button class="rg-shutter".*?</button>')
    replace('<button type="button" role="tab" id="tab-advanced".*?</button>')
    replace('<section id="guide-advanced".*?</section>')
    replace('<button type="button" class="rg-photo".*?</button>',
            '<button type="button" class="rg-restart"><svg viewBox="0 0 24 24" aria-hidden="true">'
            '<path d="M5 9A8 8 0 1 1 5 16M4 3v7h7"/></svg>重新开始</button>')
    replace('<small hidden>联机中，游戏继续</small>', '<small hidden></small>')
    replace('<dialog class="rg-rotate".*?</dialog>')
    replace('<button class="rg-fullscreen".*?</button>')
    replace('<div class="rg-option rg-fullscreen-option".*?</div>')
    style = Path(__file__).with_name('space.css').read_text(encoding='utf-8')
    replace('</head>', f'<style>{style}</style></head>')
    replace('<template id="opening">', '''<dialog class="rg-question" aria-labelledby="question-title" aria-describedby="question-copy">
      <h2 id="question-title"></h2><p id="question-copy"></p>
      <button type="button" autofocus>取消</button><button type="button" class="rg-accept"></button>
    </dialog>
    <template id="opening">''')
    # The IIFE already bundles its dependencies. Run it after the complete UI.
    html = shell + '<script>' + script
    for old, new in [('单人游戏', '单人体验'), ('游戏主菜单', '主菜单'), ('游戏设置', '偏好设置'),
                     ('游戏菜单', '暂停菜单'), ('继续游戏', '继续游玩'), ('游戏声音', '声音'),
                     ('游戏视角', '视角'), ('进入游戏', '进入林场'), ('或队友', ''),
                     ('联机开局可任选空板，靠近哪块就上哪块。', ''), ('车上有货或乘客时', '车上有货时')]:
        html = html.replace(old, new)
    for forbidden in ('游戏', '群腚伐木', 'window.opener', 'location.replace(', 'location.reload(',
                      'window.alert(', 'confirm(', '.download=', 'Object.hasOwn(', 'type="module"'):
        if forbidden in html:
            raise RuntimeError(f'Unexpected Interactive Space content: {forbidden}')
    return html.encode('utf-8')
