"""HTTP API and static files. Translation only: rules live in the modules it calls."""

import sqlite3
from contextlib import closing

from flask import Flask, jsonify, request
from werkzeug.exceptions import HTTPException

from .. import authoring, library
from ..db import Invalid, NotFound, connect
from ..knowledge import load
from ..refresher import refresher
from ..search import search
from ..sources.demo import load_demo

LOCAL_HOSTS = {"127.0.0.1", "localhost"}
RECORDS = {"entries": "entities", "assertions": "assertions", "notes": "notes"}


def create_app(db_path):
    app = Flask(__name__, static_folder="static", static_url_path="")
    app.json.sort_keys = False

    def write(action):
        """Run action(conn) in one transaction."""
        with closing(connect(db_path)) as conn, conn:
            return action(conn)

    def read(action):
        with closing(connect(db_path)) as conn:
            return action(conn)

    def body():
        data = request.get_json()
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
        return jsonify(error=str(error)), 400

    @app.errorhandler(NotFound)
    def missing(error):
        return jsonify(error=str(error)), 404

    @app.errorhandler(OverflowError)
    def impossible_id(_error):
        return jsonify(error="That record does not exist."), 404

    @app.errorhandler(sqlite3.IntegrityError)
    def rejected(_error):
        return jsonify(error="The database rejected that change."), 400

    @app.errorhandler(HTTPException)
    def http_error(error):
        return jsonify(error=error.description), error.code

    @app.get("/")
    def index():
        return app.send_static_file("index.html")

    # Library

    @app.get("/api/fictions")
    def fictions():
        return jsonify(read(library.list_fictions))

    @app.post("/api/fictions")
    def add_fiction():
        data = body()
        return jsonify(id=write(lambda c: library.create_fiction(c, data))), 201

    @app.post("/api/demo")
    def add_demo():
        return jsonify(id=write(load_demo)), 201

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
        known = load(db_path, fiction_id, number("chapter"))
        # fiction_id and chapter let the browser discard an answer to a question it no longer asks.
        return jsonify(fiction_id=fiction_id, **known, refresher=refresher(known, number("window")))

    @app.get("/api/fictions/<int:fiction_id>/search")
    def find(fiction_id):
        known = load(db_path, fiction_id, number("chapter"))
        return jsonify(fiction_id=fiction_id, chapter=known["chapter"],
                       results=search(known, request.args.get("q", "")))

    # Authoring

    @app.put("/api/fictions/<int:fiction_id>/chapters/<int:chapter>")
    def edit_chapter(fiction_id, chapter):
        data = body()
        write(lambda c: authoring.set_chapter(c, fiction_id, chapter, data))
        return jsonify(ok=True)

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
