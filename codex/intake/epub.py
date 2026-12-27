"""Text from an EPUB file the reader already has. Standard library only.

An EPUB is a zip of XHTML pages with a reading order. Protected books are refused, not unlocked.
"""

import base64
import binascii
import io
import posixpath
import re
import zipfile
from html.parser import HTMLParser
from urllib.parse import unquote
from xml.etree import ElementTree

from ..db import Invalid
from .draft import Draft
from .plain import heading

MAX_UNPACKED = 200 * 1024 * 1024
MAX_PAGE = 20 * 1024 * 1024
BLOCKS = {"p", "div", "br", "li", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "tr", "hr", "section"}
SKIPPED = {"script", "style", "head", "nav", "svg", "template"}


def read(content):
    """`content` is the file, base64 encoded."""
    try:
        archive = zipfile.ZipFile(io.BytesIO(base64.b64decode(content, validate=True)))
    except (binascii.Error, ValueError, zipfile.BadZipFile):
        raise Invalid("This is not an EPUB file.") from None
    try:
        with archive:
            if sum(i.file_size for i in archive.infolist()) > MAX_UNPACKED:
                raise Invalid("This book is too large to import.")
            return _read(archive)
    except (KeyError, RuntimeError, NotImplementedError, zipfile.BadZipFile, ElementTree.ParseError, EOFError, OSError):
        raise Invalid("This EPUB file is damaged or uses features this app cannot read.") from None


def _read(archive):
    container = _xml(archive, "META-INF/container.xml")
    package = next((e.get("full-path") for e in container.iter() if _name(e) == "rootfile"), None)
    if not package:
        raise KeyError("rootfile")
    book = _xml(archive, package)
    base = posixpath.dirname(package)
    pages = {e.get("id"): posixpath.normpath(posixpath.join(base, unquote(e.get("href", ""))))
             for e in book.iter() if _name(e) == "item" and "html" in (e.get("media-type") or "")}
    order = [pages[e.get("idref")] for e in book.iter() if _name(e) == "itemref" and e.get("idref") in pages]
    if "META-INF/encryption.xml" in archive.namelist():
        locked = {unquote(e.get("URI", "")) for e in _xml(archive, "META-INF/encryption.xml").iter()
                  if _name(e) == "CipherReference"}
        if locked & set(order):
            raise Invalid("This book is copy-protected, so its text cannot be read.")
    drafts = []
    for page in order:
        title, body = _page(_bytes(archive, page).decode("utf-8", "replace"))
        if not body:
            continue
        found = heading(title) or _number(title)
        drafts.append(Draft(found[0] if found else None, found[1] if found else title, body))
    return drafts


def _number(title):
    """Numbered titles that are not in the plain form: "12. The Bridge", "Chapter 12 The Bridge"."""
    match = re.fullmatch(r"\s*(?:chapter\s+(\d{1,7})\s+(.+)|(\d{1,7})(?:\s*[:.\-–—]\s*(.*))?)", title, re.IGNORECASE)
    return (int(match[1] or match[3]), (match[2] or match[4] or "").strip()) if match else None


def _bytes(archive, name):
    with archive.open(name) as file:  # The size in the directory can be false, so count while reading.
        data = file.read(MAX_PAGE + 1)
    if len(data) > MAX_PAGE:
        raise Invalid("This book has a page that is too large to import.")
    return data


def _xml(archive, name):
    data = _bytes(archive, name)
    if b"<!ENTITY" in data:  # Entities can expand without limit. Real books do not define any here.
        raise Invalid("This EPUB file uses features this app cannot read.")
    return ElementTree.fromstring(data)


def _name(element):
    return element.tag.rpartition("}")[2] if isinstance(element.tag, str) else ""


class _Text(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts, self.headings, self.skipping, self.inside = [], [], 0, None

    def handle_starttag(self, tag, attrs):
        if tag in SKIPPED:
            self.skipping += 1
        if tag in BLOCKS:
            self.parts.append("\n")
        if tag in ("h1", "h2", "h3") and not self.headings and not self.skipping:
            self.inside = tag
            self.headings.append("")

    def handle_startendtag(self, tag, attrs):
        if tag in BLOCKS:
            self.parts.append("\n")

    def handle_endtag(self, tag):
        if tag in SKIPPED:
            self.skipping = max(0, self.skipping - 1)
        if tag in BLOCKS:
            self.parts.append("\n")
        if tag == self.inside:
            self.inside = None

    def handle_data(self, data):
        if self.skipping:
            return
        if self.inside:
            self.headings[-1] += data
        else:
            self.parts.append(re.sub(r"\s+", " ", data))


def _page(html):
    parser = _Text()
    parser.feed(html)
    parser.close()
    lines = (line.strip() for line in "".join(parser.parts).split("\n"))
    return " ".join(" ".join(parser.headings).split()), "\n\n".join(line for line in lines if line)
