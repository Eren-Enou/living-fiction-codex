"""A synthetic fiction, written for this project, that exercises every temporal feature.

Entries are declared with local keys. Later records refer to earlier ones by key.
"""

from .. import authoring, library

TITLE = "The Lantern Road"

CHAPTERS = [
    ("The Salt Merchant", "Wren Ashdown reaches Harrowgate with two coppers and a lantern that will not go out. A salt merchant named Corin Vale buys her supper and asks no questions about the lantern, which is itself a kind of question."),
    ("Toll at the Bridge", "The Ashen Company holds the bridge and takes its toll in names. Captain Ilse Marrow writes Wren's in a ledger. Corin gives his too quickly, as if he had practised."),
    ("Wick and Flame", "Corin explains wicklight: every lantern-bearer burns something to keep the flame. Memory, usually. Wren cannot remember her mother's face and had not noticed until now."),
    ("The Masked Duelist", "At the Harrowgate fair a masked duelist called the Heron disarms nine opponents and bows to an empty chair in the royal box. Wren looks for Corin in the crowd and cannot find him."),
    ("What the Ledger Said", "Someone has burned the Company's ledger. Ilse blames the Heron. Wren saw the fire start and it was the wrong colour: blue, like her own lantern."),
    ("An Oath in Rain", "Ilse offers Wren a place in the Ashen Company, and Wren swears the oath. Corin says he is glad for her. He says it to the floor."),
    ("The Drowned Shrine", "Below the river stands a shrine to the Lanternwrights, the order thought to have made the first lanterns. The inscription says they were not makers. They were what was burned."),
    ("Nine Swords, One Bow", "Cornered on the shrine stair, the Heron saves Wren and loses the mask. It is Corin. He asks her not to tell the Company, and she does not."),
    ("The Bridge Burns", "Ilse learns that Wren lied to her. The Company turns on them both, and the bridge at Harrowgate burns blue from end to end. Wren breaks her oath by crossing it."),
    ("The Empty Chair", "In the capital every coin bears a boy's face. Wren holds one beside Corin's. He was never a merchant. He is Corin Halloran, the prince the kingdom buried eleven years ago."),
    ("Blue Fire", "The blue fire was Wren's own. Her lantern burned the ledger while she slept, and burned her memory of it. Ilse, reading the ashes, has known since the fair."),
    ("The Road Goes On", "Ilse brings Wren the one page that survived. It is in Wren's handwriting, and dated before she was born."),
]


def _entry(key, kind, name, chapter, summary, **extra):
    return ("entry", key, {"kind": kind, "name": name, "introduced_in": chapter,
                           "summary": summary, **extra})


def _fact(key, subject, label, value, chapter, **extra):
    return ("fact", key, {"subject_id": subject, "predicate": label, "value": value,
                          "known_from": chapter, **extra})


def _rel(key, subject, label, other, chapter, **extra):
    return ("relationship", key, {"subject_id": subject, "predicate": label, "object_id": other,
                                  "known_from": chapter, **extra})


RECORDS = [
    _entry("wren", "character", "Wren Ashdown", 1, "A traveller carrying a lantern that will not go out."),
    _entry("corin", "character", "Corin Vale", 1, "A generous man who asks few questions."),
    _entry("harrowgate", "location", "Harrowgate", 1, "A river town built around its toll bridge."),
    _entry("lantern", "item", "Wren's lantern", 1, "Burns without oil and cannot be put out."),
    _fact("merchant", "corin", "occupation", "Salt merchant", 1, source_note="“A salt merchant named Corin Vale”"),
    _rel("met", "corin", "befriends", "wren", 1),
    _rel("carries", "wren", "carries", "lantern", 1),
    _entry("company", "faction", "The Ashen Company", 2, "Mercenaries who hold the Harrowgate bridge."),
    _entry("ilse", "character", "Ilse Marrow", 2, "Captain of the bridge. Keeps the ledger herself."),
    _rel("leads", "ilse", "captain of", "company", 2),
    _rel("holds", "company", "controls", "harrowgate", 2),
    _entry("wicklight", "power", "Wicklight", 3, "A lantern-bearer burns part of themselves to keep the flame."),
    _fact("cost", "wicklight", "cost", "Usually memory. The bearer may not notice what is gone.", 3),
    _entry("mother", "mystery", "Who was Wren's mother?", 3, "Wren cannot remember her face."),
    _entry("heron", "character", "The Heron", 4, "A masked duelist who disarms rather than kills."),
    _entry("fair", "event", "The Harrowgate fair", 4, "The Heron defeats nine opponents and bows to an empty royal chair."),
    _rel("fair-heron", "heron", "took part in", "fair", 4),
    _entry("whofire", "mystery", "Who burned the ledger?", 5, "The Company's ledger was destroyed in blue fire."),
    _entry("ledgerfire", "event", "The ledger burns", 5, "The Company loses its record of every name that crossed."),
    _fact("ilse-blames", "whofire", "Ilse's account", "The Heron did it.", 5),
    _fact("wren-saw", "whofire", "Wren's account", "The flame was blue, like her own lantern's.", 5, links=[("ilse-blames", "conflicts")]),
    _rel("hunts", "ilse", "hunts", "heron", 5),
    _fact("theory-heron", "whofire", "theory", "The Heron is being framed by someone inside the Company.", 5, basis="theory"),
    _rel("oath", "wren", "sworn member of", "company", 6, value="Swore the oath in the rain"),
    _rel("trusts", "ilse", "mentors", "wren", 6),
    _fact("corin-hiding", "corin", "demeanour", "Uneasy whenever the Company is mentioned; probably hiding something from Wren.", 6, basis="interpretation", status="unverified"),
    _entry("wrights", "faction", "The Lanternwrights", 7, "An ancient order."),
    _fact("makers", "wrights", "role", "Believed to have made the first lanterns.", 7),
    _fact("burned", "wrights", "true role", "They were the fuel, not the makers.", 7, links=[("makers", "corrected")]),
    _entry("shrine", "location", "The Drowned Shrine", 7, "A shrine to the Lanternwrights beneath the river."),
    ("identity", "unmask", {"subject_id": "heron", "object_id": "corin", "known_from": 8, "source_note": "“It is Corin.”"}),
    _rel("saved", "heron", "protects", "wren", 8, links=[("met", "changed")]),
    _entry("bridgeburns", "event", "The burning of Harrowgate bridge", 9, "The bridge burns blue from end to end."),
    _rel("bridge-wren", "wren", "took part in", "bridgeburns", 9),
    _rel("betrayed", "ilse", "enemy of", "wren", 9, value="After learning Wren had lied", links=[("trusts", "changed")]),
    _rel("oathbroken", "wren", "deserter from", "company", 9, links=[("oath", "changed")]),
    ("name", "prince-name", {"subject_id": "corin", "predicate": "primary", "value": "Corin Halloran", "known_from": 10}),
    _fact("prince", "corin", "true station", "The prince the kingdom believes it buried eleven years ago.", 10, links=[("merchant", "corrected"), ("corin-hiding", "changed")]),
    _entry("crown", "faction", "House Halloran", 10, "The royal house. Its heir was declared dead eleven years ago."),
    _rel("heir", "corin", "lost heir of", "crown", 10),
    _entry("coin", "event", "The face on the coin", 10, "Wren recognises Corin on the kingdom's coinage."),
    _fact("wrenfire", "whofire", "resolution", "Wren's own lantern did, while she slept. It burned her memory of it too.", 11, links=[("ilse-blames", "corrected"), ("theory-heron", "corrected")]),
    _fact("ilse-knew", "ilse", "secret", "Has known since the fair that Wren's lantern burned the ledger.", 11),
    _entry("page", "mystery", "Who wrote the surviving page?", 12, "It is in Wren's handwriting and dated before her birth."),
    _rel("truce", "ilse", "uneasy ally of", "wren", 12, links=[("betrayed", "changed")]),
    _fact("theory-page", "page", "theory", "Wren is far older than she remembers. The lantern burned the years.", 12, basis="theory"),
]

NOTES = [
    (4, "heron", "Bowed to the empty royal chair. Why?"),
    (7, None, "Re-read the shrine inscription. I think it matters more than the plot lets on."),
    (12, None, "Stopped here. Watch how Ilse behaves now that she has shown Wren the page."),
]


def load_demo(conn):
    """Add the demonstration fiction, fully read, and return its id."""
    fiction_id = library.create_fiction(conn, {
        "title": TITLE, "author": "Synthetic demonstration", "status": "reading"})
    for number, (title, body) in enumerate(CHAPTERS, 1):
        authoring.set_chapter(conn, fiction_id, number, {"title": title, "body": body, "processed": True})

    entries, assertions = {}, {}
    for kind, key, data in RECORDS:
        data = {"origin": "import", **data}
        if data.get("basis", "narrative") == "narrative":
            data.setdefault("status", "verified")
        if kind == "entry":
            entries[key] = authoring.create_entry(conn, fiction_id, data)
            continue
        for end in ("subject_id", "object_id"):
            if end in data:
                data[end] = entries[data[end]]
        data["links"] = [{"target_id": assertions[k], "mode": m} for k, m in data.get("links", ())]
        assertions[key] = authoring.add_assertion(conn, fiction_id, {**data, "kind": kind})
    for chapter, key, body in NOTES:
        authoring.add_note(conn, fiction_id, {
            "chapter": chapter, "entity_id": entries.get(key), "body": body})
    library.set_progress(conn, fiction_id, len(CHAPTERS))
    return fiction_id
