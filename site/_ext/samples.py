# This library is free software; you can redistribute it and/or modify
# it under the terms of the GNU General Public License as published by
# the Free Software Foundation; either version 3 of the License, or
# (at your option) any later version.
#
# This library is distributed in the hope that it will be useful, but
# WITHOUT ANY WARRANTY; without even the implied warranty of
# MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU
# General Public License for more details.
#
# You should have received a copy of the GNU General Public License
# along with this library; if not, see <http://www.gnu.org/licenses/>.


"""
samples

Sphinx extension supplying the landing page context: the highlighted
sample programs under site/samples and the Koskari release version.
Koskari samples use the lexer shipped with the koskari package, so the
landing page and the documentation highlight the same way.

:author: Christopher O'Brien <obriencj@gmail.com>
:license: GNU General Public License v3
"""


from html import escape
from importlib.metadata import version as dist_version
from pathlib import Path

from markupsafe import Markup
from packaging.version import Version


# Sample programs shown on the landing page. Each one is a real file
# under site/samples that runs and prints the output its trailing
# comments claim. The template reaches them as samples.<stem>_<ext>.
SAMPLE_DIR = 'samples'

SAMPLE_NAMES = (
    'move.ki',
    'shapes.py',
    'shapes.ki',
    'fetch.ki',
    'retry.ki',
    'triples.ki',
)

LANDING_PAGE = 'index'


def token_classes():
    """
    Ordered Pygments token categories paired with landing page classes

    The first category containing a token wins, so the specific Name
    subtypes are listed ahead of the categories that contain them.

    :return: tuple of (token category, CSS class name) pairs
    """

    from pygments.token import (
        Comment, Keyword, Name, Number, Operator, Punctuation, String)

    return (
        (Comment, 'k-cm'),
        (Name.Decorator, 'k-dec'),
        (Name.Function, 'k-fn'),
        (Name.Class, 'k-fn'),
        (Name.Builtin, 'k-kw'),
        (Name.Constant, 'k-type'),
        (Keyword, 'k-kw'),
        (String, 'k-str'),
        (Number, 'k-num'),
        (Operator, 'k-pn'),
        (Punctuation, 'k-pn'),
    )


def sample_lexer(name):
    """
    Return the Pygments lexer for one sample file

    :param name: sample file name, used for its suffix
    :return: Pygments Lexer instance
    """

    if name.endswith('.ki'):
        from koskari.extras.pygments import KoskariLexer
        return KoskariLexer()

    from pygments.lexers import PythonLexer
    return PythonLexer()


def highlight_sample(source, name):
    """
    Highlight one sample source into span markup for a code window

    :param source: sample file contents
    :param name: sample file name, used to pick the lexer
    :return: Markup holding the highlighted source
    """

    classes = token_classes()
    parts = []
    for tok, text in sample_lexer(name).get_tokens(source):
        if not text:
            continue
        body = escape(text, quote=False)
        for category, css in classes:
            if tok in category:
                parts.append(f'<span class="{css}">{body}</span>')
                break
        else:
            parts.append(body)
    return Markup("".join(parts).rstrip("\n"))


def samples(srcdir):
    """
    Read and highlight every landing page sample

    :param srcdir: Sphinx source directory holding the samples directory
    :return: dict keyed by sample stem and suffix, each value carrying
      the file name and its highlighted markup
    """

    found = {}
    for name in SAMPLE_NAMES:
        path = Path(srcdir) / SAMPLE_DIR / name
        source = path.read_text(encoding='utf-8')
        key = name.replace('.', '_').replace('-', '_')
        found[key] = {
            'filename': name,
            'code': highlight_sample(source, name),
        }
    return found


def koskari_version():
    """
    Release version of the installed koskari package

    A pre-release or development pin reports its base release marked
    dev, so a weekly snapshot of 0.2.0 shows as 0.2.0-dev.

    :return: version string
    """

    version = Version(dist_version('koskari'))
    if version.is_prerelease:
        return f"{version.base_version}-dev"
    return version.base_version


def landing_context(app, pagename, templatename, context, doctree):
    """
    Add the samples and version to the landing page context
    """

    if pagename != LANDING_PAGE:
        return

    context['samples'] = samples(app.srcdir)
    context['version'] = koskari_version()


def setup(app):
    app.connect('html-page-context', landing_context)
    return {
        'parallel_read_safe': True,
        'parallel_write_safe': True,
    }


# The end.
