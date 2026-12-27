BEGIN TRANSACTION;
CREATE TABLE assertion_links (
    fiction_id INTEGER NOT NULL,
    source_id  INTEGER NOT NULL,
    target_id  INTEGER NOT NULL,
    mode       TEXT NOT NULL CHECK (mode IN ('changed', 'corrected', 'conflicts')),
    PRIMARY KEY (source_id, target_id),
    CHECK (source_id <> target_id),
    FOREIGN KEY (fiction_id, source_id) REFERENCES assertions (fiction_id, id) ON DELETE CASCADE,
    FOREIGN KEY (fiction_id, target_id) REFERENCES assertions (fiction_id, id) ON DELETE CASCADE
) WITHOUT ROWID;
INSERT INTO "assertion_links" VALUES(1,33,32,'conflicts');
INSERT INTO "assertion_links" VALUES(1,42,41,'corrected');
INSERT INTO "assertion_links" VALUES(1,46,10,'changed');
INSERT INTO "assertion_links" VALUES(1,50,37,'changed');
INSERT INTO "assertion_links" VALUES(1,51,36,'changed');
INSERT INTO "assertion_links" VALUES(1,53,9,'corrected');
INSERT INTO "assertion_links" VALUES(1,53,38,'changed');
INSERT INTO "assertion_links" VALUES(1,59,32,'corrected');
INSERT INTO "assertion_links" VALUES(1,59,35,'corrected');
INSERT INTO "assertion_links" VALUES(1,63,50,'changed');
CREATE TABLE assertions (
    id          INTEGER PRIMARY KEY,
    fiction_id  INTEGER NOT NULL REFERENCES fictions (id) ON DELETE CASCADE,
    kind        TEXT NOT NULL CHECK (kind IN ('name', 'fact', 'relationship', 'identity')),
    subject_id  INTEGER NOT NULL,
    predicate   TEXT NOT NULL DEFAULT '',
    value       TEXT NOT NULL DEFAULT '',
    object_id   INTEGER,
    known_from  INTEGER NOT NULL,
    basis       TEXT NOT NULL DEFAULT 'narrative'
                CHECK (basis IN ('narrative', 'interpretation', 'theory')),
    status      TEXT NOT NULL DEFAULT 'unverified' CHECK (status IN ('unverified', 'verified')),
    origin      TEXT NOT NULL DEFAULT 'reader' CHECK (origin IN ('reader', 'ai', 'import')),
    source_note TEXT NOT NULL DEFAULT '',
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    deleted_at  TEXT,
    UNIQUE (fiction_id, id),
    -- Composite keys make a reference into another fiction impossible.
    FOREIGN KEY (fiction_id, subject_id) REFERENCES entities (fiction_id, id),
    FOREIGN KEY (fiction_id, object_id) REFERENCES entities (fiction_id, id),
    FOREIGN KEY (fiction_id, known_from) REFERENCES chapters (fiction_id, number)
        ON UPDATE CASCADE,
    CHECK (status = 'unverified' OR basis = 'narrative'),
    CHECK ((kind IN ('relationship', 'identity')) = (object_id IS NOT NULL)),
    CHECK (object_id IS NULL OR object_id <> subject_id),
    CHECK (kind NOT IN ('name', 'fact') OR value <> ''),
    CHECK (kind <> 'name' OR (predicate IN ('primary', 'alias') AND basis = 'narrative')),
    CHECK (kind NOT IN ('fact', 'relationship') OR predicate <> '')
);
INSERT INTO "assertions" VALUES(1,1,'name',1,'primary','Wren Ashdown',NULL,1,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(2,1,'fact',1,'description','A traveller carrying a lantern that will not go out.',NULL,1,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(3,1,'name',2,'primary','Corin Vale',NULL,1,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(4,1,'fact',2,'description','A generous man who asks few questions.',NULL,1,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(5,1,'name',3,'primary','Harrowgate',NULL,1,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(6,1,'fact',3,'description','A river town built around its toll bridge.',NULL,1,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(7,1,'name',4,'primary','Wren''s lantern',NULL,1,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(8,1,'fact',4,'description','Burns without oil and cannot be put out.',NULL,1,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(9,1,'fact',2,'occupation','Salt merchant',NULL,1,'narrative','verified','import','“A salt merchant named Corin Vale”','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(10,1,'relationship',2,'befriends','',1,1,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(11,1,'relationship',1,'carries','',4,1,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(12,1,'name',5,'primary','The Ashen Company',NULL,2,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(13,1,'fact',5,'description','Mercenaries who hold the Harrowgate bridge.',NULL,2,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(14,1,'name',6,'primary','Ilse Marrow',NULL,2,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(15,1,'fact',6,'description','Captain of the bridge. Keeps the ledger herself.',NULL,2,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(16,1,'relationship',6,'captain of','',5,2,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(17,1,'relationship',5,'controls','',3,2,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(18,1,'name',7,'primary','Wicklight',NULL,3,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(19,1,'fact',7,'description','A lantern-bearer burns part of themselves to keep the flame.',NULL,3,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(20,1,'fact',7,'cost','Usually memory. The bearer may not notice what is gone.',NULL,3,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(21,1,'name',8,'primary','Who was Wren''s mother?',NULL,3,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(22,1,'fact',8,'description','Wren cannot remember her face.',NULL,3,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(23,1,'name',9,'primary','The Heron',NULL,4,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(24,1,'fact',9,'description','A masked duelist who disarms rather than kills.',NULL,4,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(25,1,'name',10,'primary','The Harrowgate fair',NULL,4,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(26,1,'fact',10,'description','The Heron defeats nine opponents and bows to an empty royal chair.',NULL,4,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(27,1,'relationship',9,'took part in','',10,4,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(28,1,'name',11,'primary','Who burned the ledger?',NULL,5,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(29,1,'fact',11,'description','The Company''s ledger was destroyed in blue fire.',NULL,5,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(30,1,'name',12,'primary','The ledger burns',NULL,5,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(31,1,'fact',12,'description','The Company loses its record of every name that crossed.',NULL,5,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(32,1,'fact',11,'Ilse''s account','The Heron did it.',NULL,5,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(33,1,'fact',11,'Wren''s account','The flame was blue, like her own lantern''s.',NULL,5,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(34,1,'relationship',6,'hunts','',9,5,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(35,1,'fact',11,'theory','The Heron is being framed by someone inside the Company.',NULL,5,'theory','unverified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(36,1,'relationship',1,'sworn member of','Swore the oath in the rain',5,6,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(37,1,'relationship',6,'mentors','',1,6,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(38,1,'fact',2,'demeanour','Uneasy whenever the Company is mentioned; probably hiding something from Wren.',NULL,6,'interpretation','unverified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(39,1,'name',13,'primary','The Lanternwrights',NULL,7,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(40,1,'fact',13,'description','An ancient order.',NULL,7,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(41,1,'fact',13,'role','Believed to have made the first lanterns.',NULL,7,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(42,1,'fact',13,'true role','They were the fuel, not the makers.',NULL,7,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(43,1,'name',14,'primary','The Drowned Shrine',NULL,7,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(44,1,'fact',14,'description','A shrine to the Lanternwrights beneath the river.',NULL,7,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(45,1,'identity',9,'','',2,8,'narrative','verified','import','“It is Corin.”','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(46,1,'relationship',9,'protects','',1,8,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(47,1,'name',15,'primary','The burning of Harrowgate bridge',NULL,9,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(48,1,'fact',15,'description','The bridge burns blue from end to end.',NULL,9,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(49,1,'relationship',1,'took part in','',15,9,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(50,1,'relationship',6,'enemy of','After learning Wren had lied',1,9,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(51,1,'relationship',1,'deserter from','',5,9,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(52,1,'name',2,'primary','Corin Halloran',NULL,10,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(53,1,'fact',2,'true station','The prince the kingdom believes it buried eleven years ago.',NULL,10,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(54,1,'name',16,'primary','House Halloran',NULL,10,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(55,1,'fact',16,'description','The royal house. Its heir was declared dead eleven years ago.',NULL,10,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(56,1,'relationship',2,'lost heir of','',16,10,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(57,1,'name',17,'primary','The face on the coin',NULL,10,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(58,1,'fact',17,'description','Wren recognises Corin on the kingdom''s coinage.',NULL,10,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(59,1,'fact',11,'resolution','Wren''s own lantern did, while she slept. It burned her memory of it too.',NULL,11,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(60,1,'fact',6,'secret','Has known since the fair that Wren''s lantern burned the ledger.',NULL,11,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(61,1,'name',18,'primary','Who wrote the surviving page?',NULL,12,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(62,1,'fact',18,'description','It is in Wren''s handwriting and dated before her birth.',NULL,12,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(63,1,'relationship',6,'uneasy ally of','',1,12,'narrative','verified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(64,1,'fact',18,'theory','Wren is far older than she remembers. The lantern burned the years.',NULL,12,'theory','unverified','import','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(65,2,'name',19,'primary','Pell',NULL,3,'narrative','unverified','reader','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(66,2,'fact',19,'description','A courier.',NULL,3,'narrative','unverified','reader','','2026-12-27T08:43:51Z',NULL);
INSERT INTO "assertions" VALUES(67,2,'name',20,'primary','Dropped',NULL,4,'narrative','unverified','reader','','2026-12-27T08:43:51Z',NULL);
CREATE TABLE chapters (
    fiction_id INTEGER NOT NULL REFERENCES fictions (id) ON DELETE CASCADE,
    number     INTEGER NOT NULL CHECK (number >= 0),
    title      TEXT NOT NULL DEFAULT '',
    body       TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (fiction_id, number)
) WITHOUT ROWID;
INSERT INTO "chapters" VALUES(1,1,'The Salt Merchant','Wren Ashdown reaches Harrowgate with two coppers and a lantern that will not go out. A salt merchant named Corin Vale buys her supper and asks no questions about the lantern, which is itself a kind of question.');
INSERT INTO "chapters" VALUES(1,2,'Toll at the Bridge','The Ashen Company holds the bridge and takes its toll in names. Captain Ilse Marrow writes Wren''s in a ledger. Corin gives his too quickly, as if he had practised.');
INSERT INTO "chapters" VALUES(1,3,'Wick and Flame','Corin explains wicklight: every lantern-bearer burns something to keep the flame. Memory, usually. Wren cannot remember her mother''s face and had not noticed until now.');
INSERT INTO "chapters" VALUES(1,4,'The Masked Duelist','At the Harrowgate fair a masked duelist called the Heron disarms nine opponents and bows to an empty chair in the royal box. Wren looks for Corin in the crowd and cannot find him.');
INSERT INTO "chapters" VALUES(1,5,'What the Ledger Said','Someone has burned the Company''s ledger. Ilse blames the Heron. Wren saw the fire start and it was the wrong colour: blue, like her own lantern.');
INSERT INTO "chapters" VALUES(1,6,'An Oath in Rain','Ilse offers Wren a place in the Ashen Company, and Wren swears the oath. Corin says he is glad for her. He says it to the floor.');
INSERT INTO "chapters" VALUES(1,7,'The Drowned Shrine','Below the river stands a shrine to the Lanternwrights, the order thought to have made the first lanterns. The inscription says they were not makers. They were what was burned.');
INSERT INTO "chapters" VALUES(1,8,'Nine Swords, One Bow','Cornered on the shrine stair, the Heron saves Wren and loses the mask. It is Corin. He asks her not to tell the Company, and she does not.');
INSERT INTO "chapters" VALUES(1,9,'The Bridge Burns','Ilse learns that Wren lied to her. The Company turns on them both, and the bridge at Harrowgate burns blue from end to end. Wren breaks her oath by crossing it.');
INSERT INTO "chapters" VALUES(1,10,'The Empty Chair','In the capital every coin bears a boy''s face. Wren holds one beside Corin''s. He was never a merchant. He is Corin Halloran, the prince the kingdom buried eleven years ago.');
INSERT INTO "chapters" VALUES(1,11,'Blue Fire','The blue fire was Wren''s own. Her lantern burned the ledger while she slept, and burned her memory of it. Ilse, reading the ashes, has known since the fair.');
INSERT INTO "chapters" VALUES(1,12,'The Road Goes On','Ilse brings Wren the one page that survived. It is in Wren''s handwriting, and dated before she was born.');
INSERT INTO "chapters" VALUES(2,3,'','');
INSERT INTO "chapters" VALUES(2,4,'','');
INSERT INTO "chapters" VALUES(2,9,'','');
CREATE TABLE entities (
    id            INTEGER PRIMARY KEY,
    fiction_id    INTEGER NOT NULL REFERENCES fictions (id) ON DELETE CASCADE,
    kind          TEXT NOT NULL CHECK (kind IN ('character', 'faction', 'location', 'species',
                                                'power', 'item', 'event', 'term', 'mystery')),
    introduced_in INTEGER NOT NULL,
    deleted_at    TEXT,
    UNIQUE (fiction_id, id),
    FOREIGN KEY (fiction_id, introduced_in) REFERENCES chapters (fiction_id, number)
        ON UPDATE CASCADE
);
INSERT INTO "entities" VALUES(1,1,'character',1,NULL);
INSERT INTO "entities" VALUES(2,1,'character',1,NULL);
INSERT INTO "entities" VALUES(3,1,'location',1,NULL);
INSERT INTO "entities" VALUES(4,1,'item',1,NULL);
INSERT INTO "entities" VALUES(5,1,'faction',2,NULL);
INSERT INTO "entities" VALUES(6,1,'character',2,NULL);
INSERT INTO "entities" VALUES(7,1,'power',3,NULL);
INSERT INTO "entities" VALUES(8,1,'mystery',3,NULL);
INSERT INTO "entities" VALUES(9,1,'character',4,NULL);
INSERT INTO "entities" VALUES(10,1,'event',4,NULL);
INSERT INTO "entities" VALUES(11,1,'mystery',5,NULL);
INSERT INTO "entities" VALUES(12,1,'event',5,NULL);
INSERT INTO "entities" VALUES(13,1,'faction',7,NULL);
INSERT INTO "entities" VALUES(14,1,'location',7,NULL);
INSERT INTO "entities" VALUES(15,1,'event',9,NULL);
INSERT INTO "entities" VALUES(16,1,'faction',10,NULL);
INSERT INTO "entities" VALUES(17,1,'event',10,NULL);
INSERT INTO "entities" VALUES(18,1,'mystery',12,NULL);
INSERT INTO "entities" VALUES(19,2,'character',3,NULL);
INSERT INTO "entities" VALUES(20,2,'item',4,'2026-12-27 08:43:51');
CREATE TABLE fictions (
    id              INTEGER PRIMARY KEY,
    title           TEXT NOT NULL CHECK (title <> ''),
    author          TEXT NOT NULL DEFAULT '',
    cover_url       TEXT NOT NULL DEFAULT '',
    source_url      TEXT NOT NULL DEFAULT '',
    status          TEXT NOT NULL DEFAULT 'planned'
                    CHECK (status IN ('reading', 'paused', 'completed', 'dropped', 'planned')),
    current_chapter INTEGER NOT NULL DEFAULT 0 CHECK (current_chapter >= 0),
    created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    deleted_at      TEXT
);
INSERT INTO "fictions" VALUES(1,'The Lantern Road','Synthetic demonstration','','','reading',12,'2026-12-27T08:43:51Z',NULL);
INSERT INTO "fictions" VALUES(2,'Second Shelf','Nobody','','https://example.com/s','paused',40,'2026-12-27T08:43:51Z',NULL);
CREATE TABLE notes (
    id         INTEGER PRIMARY KEY,
    fiction_id INTEGER NOT NULL REFERENCES fictions (id) ON DELETE CASCADE,
    entity_id  INTEGER,
    chapter    INTEGER NOT NULL,
    body       TEXT NOT NULL CHECK (body <> ''),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    deleted_at TEXT,
    FOREIGN KEY (fiction_id, entity_id) REFERENCES entities (fiction_id, id),
    FOREIGN KEY (fiction_id, chapter) REFERENCES chapters (fiction_id, number) ON UPDATE CASCADE
);
INSERT INTO "notes" VALUES(1,1,9,4,'Bowed to the empty royal chair. Why?','2026-12-27T08:43:51Z',NULL);
INSERT INTO "notes" VALUES(2,1,NULL,7,'Re-read the shrine inscription. I think it matters more than the plot lets on.','2026-12-27T08:43:51Z',NULL);
INSERT INTO "notes" VALUES(3,1,NULL,12,'Stopped here. Watch how Ilse behaves now that she has shown Wren the page.','2026-12-27T08:43:51Z',NULL);
INSERT INTO "notes" VALUES(4,2,19,9,'Remember the satchel.','2026-12-27T08:43:51Z',NULL);
CREATE TABLE reading_sessions (
    id           INTEGER PRIMARY KEY,
    fiction_id   INTEGER NOT NULL REFERENCES fictions (id) ON DELETE CASCADE,
    from_chapter INTEGER NOT NULL,
    to_chapter   INTEGER NOT NULL,
    read_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
INSERT INTO "reading_sessions" VALUES(1,1,0,12,'2026-12-27T08:43:51Z');
INSERT INTO "reading_sessions" VALUES(2,2,0,40,'2026-12-27T08:43:51Z');
CREATE INDEX reading_sessions_by_fiction ON reading_sessions (fiction_id, read_at);
CREATE INDEX assertions_by_chapter ON assertions (fiction_id, known_from);
CREATE INDEX notes_by_chapter ON notes (fiction_id, chapter);
COMMIT;
PRAGMA user_version = 1;
