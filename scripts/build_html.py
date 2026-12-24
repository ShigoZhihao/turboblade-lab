"""Build TurboBlade_Lab.html, the page as one file, from the sources in web/."""
import base64
import json
import re
from pathlib import Path

root = Path(__file__).resolve().parents[1]
web = root / 'web'
html = (web / 'template.html').read_text(encoding='utf-8')

# The palette in docs/UI_THEME.json is the only colour source: it becomes CSS variables and window.TB_PALETTE.
palette = json.loads((root / 'docs/UI_THEME.json').read_text(encoding='utf-8'))


def css_vars(scheme):
    v = dict(scheme)
    # Older variable names that the page and web/study.css still read.
    v.update({'good': scheme['ok'], 'link': scheme['signal'], 'blue': scheme['accent'], 'info-bg': scheme['chrome']})
    return ';'.join('--%s:%s' % (k, c) for k, c in v.items())


splash = ';'.join('--splash-%s:%s' % (k, c) for k, c in palette['splash'].items())
theme_css = (':root{' + css_vars(palette['schemes']['light']) + ';' + splash + '}\n'
             ':root[data-theme="dark"]{' + css_vars(palette['schemes']['dark']) + '}')
html = html.replace('/*THEME_VARS*/', theme_css)

# The version shown on the splash comes from version.py.
version = re.search(r"APP_VERSION\s*=\s*'([^']+)'", (root / 'turboblade/version.py').read_text(encoding='utf-8')).group(1)


# Brand images are inlined as data URIs so that the single-file page works offline.
def data_uri(match):
    path = web / match.group(1)
    mime = 'image/x-icon' if path.suffix == '.ico' else 'image/png'
    return 'data:%s;base64,%s' % (mime, base64.b64encode(path.read_bytes()).decode('ascii'))


html = re.sub(r'(brand/[\w@.-]+\.(?:png|ico))', lambda m: data_uri(m), html)


def js(value):
    return json.dumps(value, separators=(',', ':')).replace('</', '<\\/')


# The command registry is inlined as data before the scripts that read it.
registry = js(json.loads((web / 'commands.json').read_text(encoding='utf-8')))
names = ['theme.js', 'presets.js', 'geometry.js', 'hydraulics.js', 'metal.js', 'renderer.js', 'plots.js', 'metrics.js', 'report.js', 'dock.js', 'frame.js',
         'learn.js', 'course_refs.js', 'course.js', 'course_design.js', *sorted('course/' + p.name for p in (web / 'course').glob('ch*.js')), 'course_view.js', 'commands.js', 'app.js', 'study.js']
scripts = ('<script>\nwindow.TB_COMMANDS=' + registry + ';\nwindow.TB_PALETTE=' + js(palette) + ';\nwindow.TB_VERSION='
           + js(version) + ';\n</script>\n'
           + '\n'.join('<script>\n' + (web / n).read_text(encoding='utf-8') + '\n</script>' for n in names))
html = html.replace('<!--STUDY_STYLE-->', (web / 'study.css').read_text()).replace('<!--SCRIPTS-->', scripts)
(root / 'TurboBlade_Lab.html').write_text(html, encoding='utf-8')
