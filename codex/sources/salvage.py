"""A second synthetic fiction. Its codex is built only by the extraction pipeline.

It is left part-way through, to show every stage: chapters 1 to 4 accepted, 5 waiting for review, 6 not
yet extracted. Unlike The Lantern Road it has a false identity reveal, ranks and conflicting accounts.
"""

from contextlib import closing

from .. import authoring, library, proposals
from ..db import connect
from ..extraction import build_request
from ..extraction.fixture import FixtureExtractor, load_story


def load_salvage(path, accept_through=4, extract_through=5):
    """Each step commits by itself, because each chapter is extracted from what was accepted before."""
    story, extractor = load_story(), FixtureExtractor()
    with closing(connect(path)) as conn:
        with conn:
            fiction_id = library.create_fiction(conn, {
                "title": story["title"], "author": story["author"], "status": "reading"})
            for number, chapter in enumerate(story["chapters"], 1):
                authoring.set_chapter(conn, fiction_id, number,
                                      {"title": chapter["title"], "body": chapter["text"]})
            library.set_progress(conn, fiction_id, len(story["chapters"]))
        fiction = library.get_fiction(conn, fiction_id)
        for number in range(1, extract_through + 1):
            response = extractor.extract(build_request(path, fiction, number))
            with conn:
                batch_id, _ = proposals.import_response(
                    conn, path, fiction_id, number, response, extractor.name, extractor.origin)
            if number <= accept_through:
                batch = next(b for b in proposals.load_queue(path, fiction_id)["batches"]
                             if b["id"] == batch_id)
                with conn:
                    proposals.accept(conn, path, fiction_id, [p["id"] for p in batch["proposals"]])
    return fiction_id
