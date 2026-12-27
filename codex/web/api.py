"""HTTP API and static files. Translation only: rules live in the modules it calls."""

import sqlite3
from contextlib import closing

from flask import Flask, jsonify, request
from werkzeug.exceptions import HTTPException

from .. import authoring, backup, intake, library, maintenance, portable, proposals, views
from ..db import Invalid, NotFound, connect
from ..extraction import assistant, build_request, describe_size
from ..extraction.fixture import FixtureExtractor
from ..jsontext import decode
from ..knowledge import chapter_texts, load
from ..search import search
from ..sources.demo import load_demo
from ..sources.salvage import load_salvage

LOCAL_HOSTS = {"127.0.0.1", "localhost"}
RECORDS = {"entries": "entities", "assertions": "assertions", "notes": "notes"}


def create_app(db_path, local_model=None):
    app = Flask(__name__, static_folder="static", static_url_path="")
    app.json.sort_keys = False
    app.config["MAX_CONTENT_LENGTH"] = 96 * 1024 * 1024  # A book, base64 encoded.
    # Extractors that run by themselves. The external assistant is carried by the reader instead.
    extractors = {"demo": FixtureExtractor(), **({"local": local_model} if local_model else {})}

    def write(action):
        """Run action(conn) in one transaction."""
        with closing(connect(db_path)) as conn, conn:
            return action(conn)

    def read(action):
        with closing(connect(db_path)) as conn:
            return action(conn)

    def body():
        data = decode(request.get_data(as_text=True).lstrip())
        if not isinstance(data, dict):
            raise Invalid("Expected a JSON object.")
        return data

    def number(name):
        value = request.args.get(name)
        if value is None:
            return None
        if not (value.isascii() and value.isdigit() and len(value) < 8):
            raise Invalid(f"{name.capitalize()} must be a whole number.")
        return int(value)

    @app.before_request
    def local_only():
        # Blocks DNS rebinding, and cross-site forms, which cannot send JSON without permission.
        if request.host.rsplit(":", 1)[0] not in LOCAL_HOSTS:
            return jsonify(error="This server only answers to localhost."), 403
        if request.method not in ("GET", "HEAD", "OPTIONS") and not request.is_json:
            return jsonify(error="Send JSON."), 415

    @app.after_request
    def headers(response):
        response.headers["Cache-Control"] = "no-cache"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; img-src 'self' http: https:; style-src 'self' 'unsafe-inline'; "
            "frame-ancestors 'none'")
        return response

    @app.errorhandler(Invalid)
    def invalid(error):
        return jsonify(error=str(error), details=error.details), 400

    @app.errorhandler(backup.BackupError)
    def no_backup(error):
        return jsonify(error=str(error)), 500

    @app.errorhandler(NotFound)
    def missing(error):
        return jsonify(error=str(error)), 404

    @app.errorhandler(OverflowError)
    def impossible_id(_error):
        return jsonify(error="That record does not exist."), 404

    @app.errorhandler(sqlite3.IntegrityError)
    def rejected(_error):
        return jsonify(error="The database rejected that change."), 400

    @app.errorhandler(UnicodeError)
    def unstorable(_error):
        return jsonify(error="The text contains characters that cannot be stored."), 400

    @app.errorhandler(HTTPException)
    def http_error(error):
        return jsonify(error=error.description), error.code

    @app.get("/")
    def index():
        return app.send_static_file("index.html")

    # Library

    @app.get("/api/fictions")
    def fictions():
        # Each count comes through that fiction's own gate, so it cannot hint at unread chapters.
        def row(fiction):
            done = proposals.processing(db_path, fiction["id"])
            waiting = [n for n, state in done["chapters"].items() if state in ("waiting", "failed")]
            return {**fiction, "to_review": done["to_review"], "to_process": len(waiting),
                    "next_to_process": min(waiting, default=None)}
        return jsonify([row(f) for f in read(library.list_fictions)])

    @app.post("/api/fictions")
    def add_fiction():
        data = body()
        return jsonify(id=write(lambda c: library.create_fiction(c, data))), 201

    @app.post("/api/demo")
    def add_demo():
        return jsonify(ids=[write(load_demo), load_salvage(db_path)]), 201

    @app.post("/api/backup")
    def back_up():
        return jsonify(file=str(backup.create(db_path))), 201

    @app.get("/api/fictions/<int:fiction_id>")
    def fiction(fiction_id):
        return jsonify(read(lambda c: library.get_fiction(c, fiction_id)))

    @app.patch("/api/fictions/<int:fiction_id>")
    def edit_fiction(fiction_id):
        data = body()
        write(lambda c: library.update_fiction(c, fiction_id, data))
        return jsonify(ok=True)

    @app.delete("/api/fictions/<int:fiction_id>")
    def delete_fiction(fiction_id):
        write(lambda c: library.set_fiction_deleted(c, fiction_id, True))
        return jsonify(ok=True)

    @app.post("/api/fictions/<int:fiction_id>/restore")
    def restore_fiction(fiction_id):
        write(lambda c: library.set_fiction_deleted(c, fiction_id, False))
        return jsonify(ok=True)

    @app.post("/api/fictions/<int:fiction_id>/progress")
    def progress(fiction_id):
        chapter = body().get("chapter")
        write(lambda c: library.set_progress(c, fiction_id, chapter))
        return jsonify(ok=True)

    # Knowledge, always through the gate

    @app.get("/api/fictions/<int:fiction_id>/world")
    def world(fiction_id):
        """An overview of the world, and in `view` the records for one screen."""
        known = load(db_path, fiction_id, number("chapter"))
        name, chosen = request.args.get("view"), number("id")
        if name == "review":
            view = proposals.load_queue(db_path, fiction_id, batch_id=chosen, world=known)
        elif name == "chapter":
            view = chapter_view(fiction_id, known, chosen)
        elif name:
            view = views.detail(known, name, chosen, request.args.get("all") == "1", number("before"),
                                number("window"))
        else:
            view = None
        # fiction_id and chapter let the browser discard an answer to a question it no longer asks.
        return jsonify(fiction_id=fiction_id, **views.overview(known),
                       fiction=read(lambda c: library.get_fiction(c, fiction_id)),
                       processing=proposals.processing(db_path, fiction_id, known["chapter"]), view=view)

    def chapter_view(fiction_id, known, chosen):
        if chosen is None or chosen > known["chapter"]:  # Says nothing about what may be stored there.
            return {"number": chosen, "met": False}
        texts = chapter_texts(db_path, fiction_id, known["chapter"], only=chosen)
        return {"number": chosen, "met": True, "body": texts.get(chosen, ""),
                "notes": [n for n in known["notes"] if n["chapter"] == chosen],
                "batches": [b for b in proposals.load_queue(db_path, fiction_id, world=known)["batches"]
                            if b["chapter"] == chosen]}

    @app.get("/api/fictions/<int:fiction_id>/search")
    def find(fiction_id):
        known = load(db_path, fiction_id, number("chapter"))
        texts = chapter_texts(db_path, fiction_id, known["chapter"])
        return jsonify(fiction_id=fiction_id, chapter=known["chapter"],
                       results=search(known, request.args.get("q", ""), texts))

    # Authoring

    @app.put("/api/fictions/<int:fiction_id>/chapters/<int:chapter>")
    def edit_chapter(fiction_id, chapter):
        data = body()
        write(lambda c: authoring.set_chapter(c, fiction_id, chapter, data))
        return jsonify(ok=True)

    @app.post("/api/fictions/<int:fiction_id>/chapters/processed")
    def mark_processed(fiction_id):
        data = body()
        write(lambda c: authoring.mark_processed(c, fiction_id, data.get("chapters")))
        return jsonify(ok=True)

    @app.post("/api/fictions/<int:fiction_id>/chapters/<int:chapter>/record")
    def record_chapter(fiction_id, chapter):
        data = body()
        write(lambda c: authoring.record_chapter(c, fiction_id, chapter, data))
        return jsonify(ok=True)

    # Extraction and review

    chapter_url = "/api/fictions/<int:fiction_id>/chapters/<int:chapter>"

    def request_for(fiction_id, chapter, notes, checkpoint):
        fiction = read(lambda c: library.get_fiction(c, fiction_id))
        return build_request(db_path, fiction, chapter, notes, checkpoint)

    def queued(result):
        batch_id, new = result
        return jsonify(batch_id=batch_id, new=new), 201 if new else 200

    @app.get(f"{chapter_url}/request")
    def extraction_request(fiction_id, chapter):
        extraction = request_for(fiction_id, chapter, request.args.get("notes") == "1",
                                 request.args.get("checkpoint") == "1")
        prompt = assistant.write_prompt(extraction)
        return jsonify(fiction_id=fiction_id, chapter=chapter, prompt=prompt,
                       size=describe_size(prompt, extraction.context),
                       extractors=[{"id": key, "name": e.name} for key, e in extractors.items()
                                   if e.recognises(extraction.text)])

    @app.post(f"{chapter_url}/preview")
    def preview_response(fiction_id, chapter):
        response = body().get("response")
        fiction = read(lambda c: library.get_fiction(c, fiction_id))
        return jsonify(proposals.preview(db_path, fiction, chapter, response))

    @app.post(f"{chapter_url}/import")
    def import_response(fiction_id, chapter):
        response = body().get("response")
        return queued(write(lambda c: proposals.import_response(
            c, db_path, fiction_id, chapter, response, assistant.NAME, assistant.ORIGIN)))

    @app.post(f"{chapter_url}/extract")
    def extract(fiction_id, chapter):
        data = body()
        extractor = extractors.get(str(data.get("extractor")))
        if extractor is None:
            raise Invalid("Unknown extractor.")
        extraction = request_for(fiction_id, chapter, data.get("notes") is True, data.get("checkpoint") is True)
        try:
            response = extractor.extract(extraction)
            result = write(lambda c: proposals.import_response(
                c, db_path, fiction_id, chapter, response, extractor.name, extractor.origin))
        except Invalid as problem:  # Kept with the chapter, so it can be found and tried again.
            write(lambda c: proposals.set_error(c, fiction_id, chapter, str(problem)))
            raise
        return queued(result)

    @app.patch("/api/fictions/<int:fiction_id>/proposals/<int:proposal_id>")
    def edit_proposal(fiction_id, proposal_id):
        data = body()
        write(lambda c: proposals.edit(c, db_path, fiction_id, proposal_id, data))
        return jsonify(ok=True)

    @app.post("/api/fictions/<int:fiction_id>/proposals/<any(accept, reject, reopen):decision>")
    def decide(fiction_id, decision):
        ids = body().get("ids")
        actions = {"accept": lambda c: proposals.accept(c, db_path, fiction_id, ids),
                   "reject": lambda c: proposals.reject(c, fiction_id, ids),
                   "reopen": lambda c: proposals.reopen(c, fiction_id, ids)}
        write(actions[decision])
        return jsonify(ok=True)

    @app.post("/api/fictions/<int:fiction_id>/batches/<int:batch_id>/reverse")
    def reverse_batch(fiction_id, batch_id):
        write(lambda c: proposals.reverse(c, fiction_id, batch_id))
        return jsonify(ok=True)

    # Checkpoints, bulk intake, corrections and world files

    fiction_url = "/api/fictions/<int:fiction_id>"

    @app.post(f"{fiction_url}/checkpoint")
    def checkpoint(fiction_id):
        data = body()
        return jsonify(chapter=write(lambda c: authoring.set_checkpoint(c, fiction_id, data)))

    @app.delete(f"{fiction_url}/checkpoint/<int:chapter>")
    def forget_checkpoint(fiction_id, chapter):
        write(lambda c: authoring.remove_checkpoint(c, fiction_id, chapter))
        return jsonify(ok=True)

    def drafts(data):
        return intake.read(str(data.get("source")), data.get("content"), data.get("as_notes") is True)

    @app.post(f"{fiction_url}/intake/preview")
    def preview_intake(fiction_id):
        data = body()
        found = drafts(data)
        return jsonify(read(lambda c: intake.preview(c, fiction_id, found, data.get("numbers"),
                                                     data.get("reveal") is True)))

    @app.post(f"{fiction_url}/intake")
    def run_intake(fiction_id):
        data = body()
        found = drafts(data)
        return jsonify(write(lambda c: intake.run(c, fiction_id, data["source"], found, data.get("numbers"))))

    @app.get(f"{fiction_url}/imports")
    def imports(fiction_id):
        return jsonify(read(lambda c: intake.history(c, fiction_id)))

    @app.post(f"{fiction_url}/imports/<int:import_id>/undo")
    def undo_import(fiction_id, import_id):
        write(lambda c: intake.undo(c, fiction_id, import_id))
        return jsonify(ok=True)

    @app.get(f"{fiction_url}/duplicates")
    def duplicates(fiction_id):
        known = load(db_path, fiction_id, number("chapter"))
        return jsonify(fiction_id=fiction_id, chapter=known["chapter"], pairs=maintenance.suspects(known))

    @app.post(f"{fiction_url}/entries/<int:entry_id>/merge")
    def merge(fiction_id, entry_id):
        duplicate = body().get("duplicate_id")
        write(lambda c: maintenance.merge(c, fiction_id, entry_id, duplicate))
        return jsonify(ok=True)

    @app.post(f"{fiction_url}/entries/<int:entry_id>/separate")
    def separate(fiction_id, entry_id):
        write(lambda c: maintenance.separate(c, fiction_id, entry_id))
        return jsonify(ok=True)

    @app.post(f"{fiction_url}/renumber")
    def renumber(fiction_id):
        data = body()
        actions = {
            "insert": lambda c: maintenance.insert_chapters(
                c, fiction_id, data.get("at"), data.get("count", 1), data.get("title") or ""),
            "remove": lambda c: maintenance.remove_chapter(c, fiction_id, data.get("at"))}
        if data.get("action") not in actions:
            raise Invalid("Choose whether to insert or remove a chapter.")
        saved = backup.create(db_path, label="before-renumber")
        write(actions[data["action"]])
        return jsonify(backup=str(saved))

    @app.get(f"{fiction_url}/export")
    def export(fiction_id):
        """A download, so knowledge past the reader's progress never reaches a page."""
        fiction = read(lambda c: library.get_fiction(c, fiction_id))
        options = {"text": request.args.get("text") != "0", "notes": request.args.get("notes") != "0"}
        if request.args.get("contents") == "everything":
            document, label = read(lambda c: portable.export_everything(c, fiction_id, **options)), "SPOILERS full history"
        else:
            document = portable.export_known(db_path, fiction, number("chapter"), **options)
            label = f"as of chapter {document['fiction']['current_chapter']}"
        response = jsonify(document)
        name = "".join(c for c in fiction["title"] if c.isalnum() or c in " -_").strip() or "world"
        response.headers.set("Content-Disposition", "attachment", filename=f"{name} ({label}).json")
        return response

    @app.post("/api/import")
    def import_world():
        document = body().get("world")
        return jsonify(id=write(lambda c: portable.import_world(c, document))), 201

    creators = {"entries": authoring.create_entry, "assertions": authoring.add_assertion,
                "notes": authoring.add_note}
    editors = {"entries": authoring.update_entry, "assertions": authoring.update_assertion,
               "notes": authoring.update_note}
    record = "/api/fictions/<int:fiction_id>/<any(entries, assertions, notes):kind>"

    @app.post(record)
    def create(fiction_id, kind):
        data = body()
        return jsonify(id=write(lambda c: creators[kind](c, fiction_id, data))), 201

    @app.patch(f"{record}/<int:record_id>")
    def edit(fiction_id, kind, record_id):
        data = body()
        write(lambda c: editors[kind](c, fiction_id, record_id, data))
        return jsonify(ok=True)

    @app.delete(f"{record}/<int:record_id>")
    def delete(fiction_id, kind, record_id):
        write(lambda c: authoring.set_deleted(c, RECORDS[kind], fiction_id, record_id, True))
        return jsonify(ok=True)

    @app.post(f"{record}/<int:record_id>/restore")
    def restore(fiction_id, kind, record_id):
        write(lambda c: authoring.set_deleted(c, RECORDS[kind], fiction_id, record_id, False))
        return jsonify(ok=True)

    @app.delete("/api/fictions/<int:fiction_id>/assertions/<int:source_id>/links/<int:target_id>")
    def unlink(fiction_id, source_id, target_id):
        write(lambda c: authoring.unlink_assertions(c, fiction_id, source_id, target_id))
        return jsonify(ok=True)

    return app
