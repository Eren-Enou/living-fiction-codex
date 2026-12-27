PRAGMA user_version = 2;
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
INSERT INTO "assertion_links" VALUES(2,95,75,'changed');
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
INSERT INTO "assertions" VALUES(1,1,'name',1,'primary','Wren Ashdown',NULL,1,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(2,1,'fact',1,'description','A traveller carrying a lantern that will not go out.',NULL,1,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(3,1,'name',2,'primary','Corin Vale',NULL,1,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(4,1,'fact',2,'description','A generous man who asks few questions.',NULL,1,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(5,1,'name',3,'primary','Harrowgate',NULL,1,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(6,1,'fact',3,'description','A river town built around its toll bridge.',NULL,1,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(7,1,'name',4,'primary','Wren''s lantern',NULL,1,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(8,1,'fact',4,'description','Burns without oil and cannot be put out.',NULL,1,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(9,1,'fact',2,'occupation','Salt merchant',NULL,1,'narrative','verified','import','“A salt merchant named Corin Vale”','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(10,1,'relationship',2,'befriends','',1,1,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(11,1,'relationship',1,'carries','',4,1,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(12,1,'name',5,'primary','The Ashen Company',NULL,2,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(13,1,'fact',5,'description','Mercenaries who hold the Harrowgate bridge.',NULL,2,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(14,1,'name',6,'primary','Ilse Marrow',NULL,2,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(15,1,'fact',6,'description','Captain of the bridge. Keeps the ledger herself.',NULL,2,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(16,1,'relationship',6,'captain of','',5,2,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(17,1,'relationship',5,'controls','',3,2,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(18,1,'name',7,'primary','Wicklight',NULL,3,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(19,1,'fact',7,'description','A lantern-bearer burns part of themselves to keep the flame.',NULL,3,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(20,1,'fact',7,'cost','Usually memory. The bearer may not notice what is gone.',NULL,3,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(21,1,'name',8,'primary','Who was Wren''s mother?',NULL,3,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(22,1,'fact',8,'description','Wren cannot remember her face.',NULL,3,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(23,1,'name',9,'primary','The Heron',NULL,4,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(24,1,'fact',9,'description','A masked duelist who disarms rather than kills.',NULL,4,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(25,1,'name',10,'primary','The Harrowgate fair',NULL,4,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(26,1,'fact',10,'description','The Heron defeats nine opponents and bows to an empty royal chair.',NULL,4,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(27,1,'relationship',9,'took part in','',10,4,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(28,1,'name',11,'primary','Who burned the ledger?',NULL,5,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(29,1,'fact',11,'description','The Company''s ledger was destroyed in blue fire.',NULL,5,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(30,1,'name',12,'primary','The ledger burns',NULL,5,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(31,1,'fact',12,'description','The Company loses its record of every name that crossed.',NULL,5,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(32,1,'fact',11,'Ilse''s account','The Heron did it.',NULL,5,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(33,1,'fact',11,'Wren''s account','The flame was blue, like her own lantern''s.',NULL,5,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(34,1,'relationship',6,'hunts','',9,5,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(35,1,'fact',11,'theory','The Heron is being framed by someone inside the Company.',NULL,5,'theory','unverified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(36,1,'relationship',1,'sworn member of','Swore the oath in the rain',5,6,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(37,1,'relationship',6,'mentors','',1,6,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(38,1,'fact',2,'demeanour','Uneasy whenever the Company is mentioned; probably hiding something from Wren.',NULL,6,'interpretation','unverified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(39,1,'name',13,'primary','The Lanternwrights',NULL,7,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(40,1,'fact',13,'description','An ancient order.',NULL,7,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(41,1,'fact',13,'role','Believed to have made the first lanterns.',NULL,7,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(42,1,'fact',13,'true role','They were the fuel, not the makers.',NULL,7,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(43,1,'name',14,'primary','The Drowned Shrine',NULL,7,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(44,1,'fact',14,'description','A shrine to the Lanternwrights beneath the river.',NULL,7,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(45,1,'identity',9,'','',2,8,'narrative','verified','import','“It is Corin.”','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(46,1,'relationship',9,'protects','',1,8,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(47,1,'name',15,'primary','The burning of Harrowgate bridge',NULL,9,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(48,1,'fact',15,'description','The bridge burns blue from end to end.',NULL,9,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(49,1,'relationship',1,'took part in','',15,9,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(50,1,'relationship',6,'enemy of','After learning Wren had lied',1,9,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(51,1,'relationship',1,'deserter from','',5,9,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(52,1,'name',2,'primary','Corin Halloran',NULL,10,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(53,1,'fact',2,'true station','The prince the kingdom believes it buried eleven years ago.',NULL,10,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(54,1,'name',16,'primary','House Halloran',NULL,10,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(55,1,'fact',16,'description','The royal house. Its heir was declared dead eleven years ago.',NULL,10,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(56,1,'relationship',2,'lost heir of','',16,10,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(57,1,'name',17,'primary','The face on the coin',NULL,10,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(58,1,'fact',17,'description','Wren recognises Corin on the kingdom''s coinage.',NULL,10,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(59,1,'fact',11,'resolution','Wren''s own lantern did, while she slept. It burned her memory of it too.',NULL,11,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(60,1,'fact',6,'secret','Has known since the fair that Wren''s lantern burned the ledger.',NULL,11,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(61,1,'name',18,'primary','Who wrote the surviving page?',NULL,12,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(62,1,'fact',18,'description','It is in Wren''s handwriting and dated before her birth.',NULL,12,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(63,1,'relationship',6,'uneasy ally of','',1,12,'narrative','verified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(64,1,'fact',18,'theory','Wren is far older than she remembers. The lantern burned the years.',NULL,12,'theory','unverified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(65,2,'name',19,'primary','Odile Renn',NULL,1,'narrative','unverified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(66,2,'fact',19,'description','A rigger nobody else would hire.',NULL,1,'narrative','unverified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(67,2,'name',20,'primary','Teo Marsh',NULL,1,'narrative','unverified','import','Captain Teo Marsh reads her papers twice','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(68,2,'fact',20,'description','Captain of the salvage tug Patience.',NULL,1,'narrative','unverified','import','Captain Teo Marsh reads her papers twice','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(69,2,'name',21,'primary','Ines Renn',NULL,1,'narrative','unverified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(70,2,'fact',21,'description','Odile''s sister.',NULL,1,'narrative','unverified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(71,2,'name',22,'primary','Latch',NULL,1,'narrative','unverified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(72,2,'fact',22,'description','The Patience''s pilot mind. Unreliable about the time.',NULL,1,'narrative','unverified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(73,2,'name',23,'primary','The Patience',NULL,1,'narrative','unverified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(74,2,'fact',23,'description','A salvage tug.',NULL,1,'narrative','unverified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(75,2,'fact',19,'rank','Third rigger',NULL,1,'narrative','unverified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(76,2,'fact',21,'status','Lost with the Halcyon six years ago',NULL,1,'narrative','unverified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(77,2,'relationship',19,'sister of','',21,1,'narrative','unverified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(78,2,'relationship',19,'serves under','',20,1,'narrative','unverified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(79,2,'relationship',22,'pilots','',23,1,'narrative','unverified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(80,2,'name',24,'primary','The Halcyon',NULL,2,'narrative','unverified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(81,2,'fact',24,'description','A derelict, lamps lit and tables laid for forty.',NULL,2,'narrative','unverified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(82,2,'name',25,'primary','Sparrow',NULL,2,'narrative','unverified','import','says it is the last one aboard','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(83,2,'fact',25,'description','A voice on the radio.',NULL,2,'narrative','unverified','import','says it is the last one aboard','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(84,2,'name',26,'primary','Where is the Halcyon''s crew?',NULL,2,'narrative','unverified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(85,2,'fact',26,'description','Forty people are gone, with no sign of leaving.',NULL,2,'narrative','unverified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(86,2,'name',27,'primary','Boarding the Halcyon',NULL,2,'narrative','unverified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(87,2,'fact',27,'description','The crew of the Patience board the wreck.',NULL,2,'narrative','unverified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(88,2,'fact',25,'claim','Says it is the last one aboard the Halcyon.',NULL,2,'narrative','unverified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(89,2,'fact',26,'theory','They never left the ship at all.',NULL,2,'theory','unverified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(90,2,'relationship',19,'took part in','',27,2,'narrative','unverified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(91,2,'relationship',25,'hides from','',20,2,'narrative','unverified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(92,2,'name',28,'primary','Load-bearing',NULL,3,'narrative','unverified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(93,2,'fact',28,'description','Riggers take a ship''s weight into the body and set it down elsewhere.',NULL,3,'narrative','unverified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(94,2,'fact',28,'limit','There are six grades, and a rigger can bear no more than their grade.',NULL,3,'narrative','unverified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(95,2,'fact',19,'rank','Second rigger',NULL,3,'narrative','unverified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(96,2,'fact',19,'load','Held nine tonnes without shaking.',NULL,3,'narrative','unverified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(97,2,'relationship',20,'mentors','',19,3,'narrative','unverified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(98,2,'fact',20,'demeanour','Had the explanation ready too quickly. He may be hiding something.',NULL,4,'interpretation','unverified','import','','2026-12-27T09:33:14Z',NULL);
INSERT INTO "assertions" VALUES(99,2,'identity',25,'','',22,4,'narrative','unverified','import','Sparrow is Latch, he says','2026-12-27T09:33:14Z',NULL);
CREATE TABLE batches (
    id             INTEGER PRIMARY KEY,
    fiction_id     INTEGER NOT NULL REFERENCES fictions (id) ON DELETE CASCADE,
    chapter        INTEGER NOT NULL,
    extractor      TEXT NOT NULL,
    origin         TEXT NOT NULL CHECK (origin IN ('ai', 'import')),
    format_version INTEGER NOT NULL,
    -- Hash of the normalized proposals: importing the same response again finds this batch.
    fingerprint    TEXT NOT NULL,
    created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    UNIQUE (fiction_id, id),
    UNIQUE (fiction_id, chapter, fingerprint),
    FOREIGN KEY (fiction_id, chapter) REFERENCES chapters (fiction_id, number) ON UPDATE CASCADE
);
INSERT INTO "batches" VALUES(1,2,1,'demo extractor','import',1,'ce202e85b6c00469d0499a8b71db7cf46f086a7067029e7c5a88c8b38a3a4492','2026-12-27T09:33:14Z');
INSERT INTO "batches" VALUES(2,2,2,'demo extractor','import',1,'a8c8b82215f0614970909e9e975d93878f6df3c8d1280a58d2d8c8dc7db43bfc','2026-12-27T09:33:14Z');
INSERT INTO "batches" VALUES(3,2,3,'demo extractor','import',1,'8ff7c7d262b3098d2a72fdefc6daba1d529fdc79d9709fa570333eb32e38cd82','2026-12-27T09:33:14Z');
INSERT INTO "batches" VALUES(4,2,4,'demo extractor','import',1,'205fa819e495349b352791325f791fd1993b80bbdedb2dc91e974007d1faae18','2026-12-27T09:33:14Z');
INSERT INTO "batches" VALUES(5,2,5,'demo extractor','import',1,'403226c3ee60940756a3f247cbe038576594ad8cf4dccb594a22fa13b04970a8','2026-12-27T09:33:14Z');
CREATE TABLE chapters (
    fiction_id INTEGER NOT NULL REFERENCES fictions (id) ON DELETE CASCADE,
    number     INTEGER NOT NULL CHECK (number >= 0),
    title      TEXT NOT NULL DEFAULT '',
    body       TEXT NOT NULL DEFAULT '', source_url TEXT NOT NULL DEFAULT '', processed_at TEXT,
    PRIMARY KEY (fiction_id, number)
) WITHOUT ROWID;
INSERT INTO "chapters" VALUES(1,1,'The Salt Merchant','Wren Ashdown reaches Harrowgate with two coppers and a lantern that will not go out. A salt merchant named Corin Vale buys her supper and asks no questions about the lantern, which is itself a kind of question.','',NULL);
INSERT INTO "chapters" VALUES(1,2,'Toll at the Bridge','The Ashen Company holds the bridge and takes its toll in names. Captain Ilse Marrow writes Wren''s in a ledger. Corin gives his too quickly, as if he had practised.','',NULL);
INSERT INTO "chapters" VALUES(1,3,'Wick and Flame','Corin explains wicklight: every lantern-bearer burns something to keep the flame. Memory, usually. Wren cannot remember her mother''s face and had not noticed until now.','',NULL);
INSERT INTO "chapters" VALUES(1,4,'The Masked Duelist','At the Harrowgate fair a masked duelist called the Heron disarms nine opponents and bows to an empty chair in the royal box. Wren looks for Corin in the crowd and cannot find him.','',NULL);
INSERT INTO "chapters" VALUES(1,5,'What the Ledger Said','Someone has burned the Company''s ledger. Ilse blames the Heron. Wren saw the fire start and it was the wrong colour: blue, like her own lantern.','',NULL);
INSERT INTO "chapters" VALUES(1,6,'An Oath in Rain','Ilse offers Wren a place in the Ashen Company, and Wren swears the oath. Corin says he is glad for her. He says it to the floor.','',NULL);
INSERT INTO "chapters" VALUES(1,7,'The Drowned Shrine','Below the river stands a shrine to the Lanternwrights, the order thought to have made the first lanterns. The inscription says they were not makers. They were what was burned.','',NULL);
INSERT INTO "chapters" VALUES(1,8,'Nine Swords, One Bow','Cornered on the shrine stair, the Heron saves Wren and loses the mask. It is Corin. He asks her not to tell the Company, and she does not.','',NULL);
INSERT INTO "chapters" VALUES(1,9,'The Bridge Burns','Ilse learns that Wren lied to her. The Company turns on them both, and the bridge at Harrowgate burns blue from end to end. Wren breaks her oath by crossing it.','',NULL);
INSERT INTO "chapters" VALUES(1,10,'The Empty Chair','In the capital every coin bears a boy''s face. Wren holds one beside Corin''s. He was never a merchant. He is Corin Halloran, the prince the kingdom buried eleven years ago.','',NULL);
INSERT INTO "chapters" VALUES(1,11,'Blue Fire','The blue fire was Wren''s own. Her lantern burned the ledger while she slept, and burned her memory of it. Ilse, reading the ashes, has known since the fair.','',NULL);
INSERT INTO "chapters" VALUES(1,12,'The Road Goes On','Ilse brings Wren the one page that survived. It is in Wren''s handwriting, and dated before she was born.','',NULL);
INSERT INTO "chapters" VALUES(2,1,'Berth Nine','Odile Renn signs onto the salvage tug Patience as third rigger, because nobody else will have her. Captain Teo Marsh reads her papers twice. "Renn," he says. "Like Ines Renn?" Her sister went down with the Halcyon six years ago, and Odile says so. The ship''s pilot mind, Latch, wishes her a good morning at what turns out to be midnight.','',NULL);
INSERT INTO "chapters" VALUES(2,2,'The Quiet Hull','They find the Halcyon drifting with her lamps lit and her tables laid for forty. There is no crew and no sign of one leaving. On the inner deck a voice comes over Odile''s suit radio. It calls itself Sparrow, says it is the last one aboard, and asks her not to tell Teo Marsh.','',NULL);
INSERT INTO "chapters" VALUES(2,3,'Graded Vacuum','Teo Marsh teaches Odile Renn to bear load. A rigger can take a ship''s weight into the body and set it down elsewhere, he says, up to the limit of their grade, and there are six grades. Odile holds nine tonnes without shaking. He makes her second rigger on the spot and shows her how to breathe through it.','',NULL);
INSERT INTO "chapters" VALUES(2,4,'The Captain''s Answer','Odile tells the captain about the voice after all. Teo Marsh is not surprised. Sparrow is Latch, he says: the tug''s own signal, bounced off a dead hull and come back strange. Latch agrees that this is so. The captain has the answer ready very quickly, and Odile writes that down.','',NULL);
INSERT INTO "chapters" VALUES(2,5,'Two Voices','Latch is reading out the hull figures when Sparrow speaks over it. Two voices, at once, in two places. Whatever Sparrow is, it is not Latch. Then Odile finds the contract in the captain''s desk: Teo Marsh sold the Halcyon, and everything aboard, to the Corrant Combine a week before they found her.','',NULL);
INSERT INTO "chapters" VALUES(2,6,'Salvage Rights','Sparrow asks Odile whether she still bites her nails. Nobody else alive would ask it. Sparrow is Ines Renn. She bore the whole crew when the hull failed, forty people taken in as load, and has been holding them for six years. Odile takes the Patience from Teo Marsh with one hand on the wheel, and tells the Combine that the wreck is occupied. The captain says he never knew. The contract says otherwise.','https://example.com/6','2026-12-27 09:33:14');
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
INSERT INTO "entities" VALUES(19,2,'character',1,NULL);
INSERT INTO "entities" VALUES(20,2,'character',1,NULL);
INSERT INTO "entities" VALUES(21,2,'character',1,NULL);
INSERT INTO "entities" VALUES(22,2,'character',1,NULL);
INSERT INTO "entities" VALUES(23,2,'location',1,NULL);
INSERT INTO "entities" VALUES(24,2,'location',2,NULL);
INSERT INTO "entities" VALUES(25,2,'character',2,NULL);
INSERT INTO "entities" VALUES(26,2,'mystery',2,NULL);
INSERT INTO "entities" VALUES(27,2,'event',2,NULL);
INSERT INTO "entities" VALUES(28,2,'power',3,NULL);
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
INSERT INTO "fictions" VALUES(1,'The Lantern Road','Synthetic demonstration','','','reading',12,'2026-12-27T09:33:14Z',NULL);
INSERT INTO "fictions" VALUES(2,'Salvage Rights','Synthetic demonstration','','','reading',6,'2026-12-27T09:33:14Z',NULL);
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
INSERT INTO "notes" VALUES(1,1,9,4,'Bowed to the empty royal chair. Why?','2026-12-27T09:33:14Z',NULL);
INSERT INTO "notes" VALUES(2,1,NULL,7,'Re-read the shrine inscription. I think it matters more than the plot lets on.','2026-12-27T09:33:14Z',NULL);
INSERT INTO "notes" VALUES(3,1,NULL,12,'Stopped here. Watch how Ilse behaves now that she has shown Wren the page.','2026-12-27T09:33:14Z',NULL);
CREATE TABLE proposal_results (
    id           INTEGER PRIMARY KEY,
    fiction_id   INTEGER NOT NULL,
    proposal_id  INTEGER NOT NULL,
    entity_id    INTEGER,
    assertion_id INTEGER,
    -- The assertion as accepted. If it differs now, the reader has edited it and it is kept.
    snapshot     TEXT NOT NULL DEFAULT '',
    CHECK ((entity_id IS NULL) <> (assertion_id IS NULL)),
    FOREIGN KEY (fiction_id, proposal_id) REFERENCES proposals (fiction_id, id) ON DELETE CASCADE,
    FOREIGN KEY (fiction_id, entity_id) REFERENCES entities (fiction_id, id),
    FOREIGN KEY (fiction_id, assertion_id) REFERENCES assertions (fiction_id, id)
);
INSERT INTO "proposal_results" VALUES(1,2,1,19,NULL,'');
INSERT INTO "proposal_results" VALUES(2,2,1,NULL,65,'[19, "primary", "Odile Renn", null, 1, "narrative", "unverified", ""]');
INSERT INTO "proposal_results" VALUES(3,2,1,NULL,66,'[19, "description", "A rigger nobody else would hire.", null, 1, "narrative", "unverified", ""]');
INSERT INTO "proposal_results" VALUES(4,2,2,20,NULL,'');
INSERT INTO "proposal_results" VALUES(5,2,2,NULL,67,'[20, "primary", "Teo Marsh", null, 1, "narrative", "unverified", "Captain Teo Marsh reads her papers twice"]');
INSERT INTO "proposal_results" VALUES(6,2,2,NULL,68,'[20, "description", "Captain of the salvage tug Patience.", null, 1, "narrative", "unverified", "Captain Teo Marsh reads her papers twice"]');
INSERT INTO "proposal_results" VALUES(7,2,3,21,NULL,'');
INSERT INTO "proposal_results" VALUES(8,2,3,NULL,69,'[21, "primary", "Ines Renn", null, 1, "narrative", "unverified", ""]');
INSERT INTO "proposal_results" VALUES(9,2,3,NULL,70,'[21, "description", "Odile''s sister.", null, 1, "narrative", "unverified", ""]');
INSERT INTO "proposal_results" VALUES(10,2,4,22,NULL,'');
INSERT INTO "proposal_results" VALUES(11,2,4,NULL,71,'[22, "primary", "Latch", null, 1, "narrative", "unverified", ""]');
INSERT INTO "proposal_results" VALUES(12,2,4,NULL,72,'[22, "description", "The Patience''s pilot mind. Unreliable about the time.", null, 1, "narrative", "unverified", ""]');
INSERT INTO "proposal_results" VALUES(13,2,5,23,NULL,'');
INSERT INTO "proposal_results" VALUES(14,2,5,NULL,73,'[23, "primary", "The Patience", null, 1, "narrative", "unverified", ""]');
INSERT INTO "proposal_results" VALUES(15,2,5,NULL,74,'[23, "description", "A salvage tug.", null, 1, "narrative", "unverified", ""]');
INSERT INTO "proposal_results" VALUES(16,2,6,NULL,75,'[19, "rank", "Third rigger", null, 1, "narrative", "unverified", ""]');
INSERT INTO "proposal_results" VALUES(17,2,7,NULL,76,'[21, "status", "Lost with the Halcyon six years ago", null, 1, "narrative", "unverified", ""]');
INSERT INTO "proposal_results" VALUES(18,2,8,NULL,77,'[19, "sister of", "", 21, 1, "narrative", "unverified", ""]');
INSERT INTO "proposal_results" VALUES(19,2,9,NULL,78,'[19, "serves under", "", 20, 1, "narrative", "unverified", ""]');
INSERT INTO "proposal_results" VALUES(20,2,10,NULL,79,'[22, "pilots", "", 23, 1, "narrative", "unverified", ""]');
INSERT INTO "proposal_results" VALUES(21,2,11,24,NULL,'');
INSERT INTO "proposal_results" VALUES(22,2,11,NULL,80,'[24, "primary", "The Halcyon", null, 2, "narrative", "unverified", ""]');
INSERT INTO "proposal_results" VALUES(23,2,11,NULL,81,'[24, "description", "A derelict, lamps lit and tables laid for forty.", null, 2, "narrative", "unverified", ""]');
INSERT INTO "proposal_results" VALUES(24,2,12,25,NULL,'');
INSERT INTO "proposal_results" VALUES(25,2,12,NULL,82,'[25, "primary", "Sparrow", null, 2, "narrative", "unverified", "says it is the last one aboard"]');
INSERT INTO "proposal_results" VALUES(26,2,12,NULL,83,'[25, "description", "A voice on the radio.", null, 2, "narrative", "unverified", "says it is the last one aboard"]');
INSERT INTO "proposal_results" VALUES(27,2,13,26,NULL,'');
INSERT INTO "proposal_results" VALUES(28,2,13,NULL,84,'[26, "primary", "Where is the Halcyon''s crew?", null, 2, "narrative", "unverified", ""]');
INSERT INTO "proposal_results" VALUES(29,2,13,NULL,85,'[26, "description", "Forty people are gone, with no sign of leaving.", null, 2, "narrative", "unverified", ""]');
INSERT INTO "proposal_results" VALUES(30,2,14,27,NULL,'');
INSERT INTO "proposal_results" VALUES(31,2,14,NULL,86,'[27, "primary", "Boarding the Halcyon", null, 2, "narrative", "unverified", ""]');
INSERT INTO "proposal_results" VALUES(32,2,14,NULL,87,'[27, "description", "The crew of the Patience board the wreck.", null, 2, "narrative", "unverified", ""]');
INSERT INTO "proposal_results" VALUES(33,2,15,NULL,88,'[25, "claim", "Says it is the last one aboard the Halcyon.", null, 2, "narrative", "unverified", ""]');
INSERT INTO "proposal_results" VALUES(34,2,16,NULL,89,'[26, "theory", "They never left the ship at all.", null, 2, "theory", "unverified", ""]');
INSERT INTO "proposal_results" VALUES(35,2,17,NULL,90,'[19, "took part in", "", 27, 2, "narrative", "unverified", ""]');
INSERT INTO "proposal_results" VALUES(36,2,18,NULL,91,'[25, "hides from", "", 20, 2, "narrative", "unverified", ""]');
INSERT INTO "proposal_results" VALUES(37,2,19,28,NULL,'');
INSERT INTO "proposal_results" VALUES(38,2,19,NULL,92,'[28, "primary", "Load-bearing", null, 3, "narrative", "unverified", ""]');
INSERT INTO "proposal_results" VALUES(39,2,19,NULL,93,'[28, "description", "Riggers take a ship''s weight into the body and set it down elsewhere.", null, 3, "narrative", "unverified", ""]');
INSERT INTO "proposal_results" VALUES(40,2,20,NULL,94,'[28, "limit", "There are six grades, and a rigger can bear no more than their grade.", null, 3, "narrative", "unverified", ""]');
INSERT INTO "proposal_results" VALUES(41,2,21,NULL,95,'[19, "rank", "Second rigger", null, 3, "narrative", "unverified", ""]');
INSERT INTO "proposal_results" VALUES(42,2,22,NULL,96,'[19, "load", "Held nine tonnes without shaking.", null, 3, "narrative", "unverified", ""]');
INSERT INTO "proposal_results" VALUES(43,2,23,NULL,97,'[20, "mentors", "", 19, 3, "narrative", "unverified", ""]');
INSERT INTO "proposal_results" VALUES(44,2,24,NULL,98,'[20, "demeanour", "Had the explanation ready too quickly. He may be hiding something.", null, 4, "interpretation", "unverified", ""]');
INSERT INTO "proposal_results" VALUES(45,2,25,NULL,99,'[25, "", "", 22, 4, "narrative", "unverified", "Sparrow is Latch, he says"]');
CREATE TABLE proposals (
    id         INTEGER PRIMARY KEY,
    fiction_id INTEGER NOT NULL,
    batch_id   INTEGER NOT NULL,
    key        TEXT NOT NULL,
    kind       TEXT NOT NULL CHECK (kind IN ('entity', 'name', 'fact', 'relationship', 'identity')),
    data       TEXT NOT NULL CHECK (json_valid(data)),
    state      TEXT NOT NULL DEFAULT 'pending'
               CHECK (state IN ('pending', 'accepted', 'rejected', 'reversed')),
    decided_at TEXT,
    UNIQUE (fiction_id, id),
    UNIQUE (batch_id, key),
    FOREIGN KEY (fiction_id, batch_id) REFERENCES batches (fiction_id, id) ON DELETE CASCADE
);
INSERT INTO "proposals" VALUES(1,2,1,'odile','entity','{"known_from": 1, "quote": "", "kind": "character", "name": "Odile Renn", "description": "A rigger nobody else would hire.", "existing": null}','accepted','2026-12-27 09:33:14');
INSERT INTO "proposals" VALUES(2,2,1,'marsh','entity','{"known_from": 1, "quote": "Captain Teo Marsh reads her papers twice", "kind": "character", "name": "Teo Marsh", "description": "Captain of the salvage tug Patience.", "existing": null}','accepted','2026-12-27 09:33:14');
INSERT INTO "proposals" VALUES(3,2,1,'ines','entity','{"known_from": 1, "quote": "", "kind": "character", "name": "Ines Renn", "description": "Odile''s sister.", "existing": null}','accepted','2026-12-27 09:33:14');
INSERT INTO "proposals" VALUES(4,2,1,'latch','entity','{"known_from": 1, "quote": "", "kind": "character", "name": "Latch", "description": "The Patience''s pilot mind. Unreliable about the time.", "existing": null}','accepted','2026-12-27 09:33:14');
INSERT INTO "proposals" VALUES(5,2,1,'patience','entity','{"known_from": 1, "quote": "", "kind": "location", "name": "The Patience", "description": "A salvage tug.", "existing": null}','accepted','2026-12-27 09:33:14');
INSERT INTO "proposals" VALUES(6,2,1,'fact-1','fact','{"known_from": 1, "quote": "", "subject": {"key": "odile"}, "predicate": "rank", "value": "Third rigger", "basis": "narrative", "links": []}','accepted','2026-12-27 09:33:14');
INSERT INTO "proposals" VALUES(7,2,1,'fact-2','fact','{"known_from": 1, "quote": "", "subject": {"key": "ines"}, "predicate": "status", "value": "Lost with the Halcyon six years ago", "basis": "narrative", "links": []}','accepted','2026-12-27 09:33:14');
INSERT INTO "proposals" VALUES(8,2,1,'relationship-1','relationship','{"known_from": 1, "quote": "", "subject": {"key": "odile"}, "object": {"key": "ines"}, "predicate": "sister of", "value": "", "basis": "narrative", "links": []}','accepted','2026-12-27 09:33:14');
INSERT INTO "proposals" VALUES(9,2,1,'relationship-2','relationship','{"known_from": 1, "quote": "", "subject": {"key": "odile"}, "object": {"key": "marsh"}, "predicate": "serves under", "value": "", "basis": "narrative", "links": []}','accepted','2026-12-27 09:33:14');
INSERT INTO "proposals" VALUES(10,2,1,'relationship-3','relationship','{"known_from": 1, "quote": "", "subject": {"key": "latch"}, "object": {"key": "patience"}, "predicate": "pilots", "value": "", "basis": "narrative", "links": []}','accepted','2026-12-27 09:33:14');
INSERT INTO "proposals" VALUES(11,2,2,'halcyon','entity','{"known_from": 2, "quote": "", "kind": "location", "name": "The Halcyon", "description": "A derelict, lamps lit and tables laid for forty.", "existing": null}','accepted','2026-12-27 09:33:14');
INSERT INTO "proposals" VALUES(12,2,2,'sparrow','entity','{"known_from": 2, "quote": "says it is the last one aboard", "kind": "character", "name": "Sparrow", "description": "A voice on the radio.", "existing": null}','accepted','2026-12-27 09:33:14');
INSERT INTO "proposals" VALUES(13,2,2,'crew','entity','{"known_from": 2, "quote": "", "kind": "mystery", "name": "Where is the Halcyon''s crew?", "description": "Forty people are gone, with no sign of leaving.", "existing": null}','accepted','2026-12-27 09:33:14');
INSERT INTO "proposals" VALUES(14,2,2,'boarding','entity','{"known_from": 2, "quote": "", "kind": "event", "name": "Boarding the Halcyon", "description": "The crew of the Patience board the wreck.", "existing": null}','accepted','2026-12-27 09:33:14');
INSERT INTO "proposals" VALUES(15,2,2,'fact-1','fact','{"known_from": 2, "quote": "", "subject": {"key": "sparrow"}, "predicate": "claim", "value": "Says it is the last one aboard the Halcyon.", "basis": "narrative", "links": []}','accepted','2026-12-27 09:33:14');
INSERT INTO "proposals" VALUES(16,2,2,'fact-2','fact','{"known_from": 2, "quote": "", "subject": {"key": "crew"}, "predicate": "theory", "value": "They never left the ship at all.", "basis": "theory", "links": []}','accepted','2026-12-27 09:33:14');
INSERT INTO "proposals" VALUES(17,2,2,'relationship-1','relationship','{"known_from": 2, "quote": "", "subject": {"id": 19}, "object": {"key": "boarding"}, "predicate": "took part in", "value": "", "basis": "narrative", "links": []}','accepted','2026-12-27 09:33:14');
INSERT INTO "proposals" VALUES(18,2,2,'relationship-2','relationship','{"known_from": 2, "quote": "", "subject": {"key": "sparrow"}, "object": {"id": 20}, "predicate": "hides from", "value": "", "basis": "narrative", "links": []}','accepted','2026-12-27 09:33:14');
INSERT INTO "proposals" VALUES(19,2,3,'load','entity','{"known_from": 3, "quote": "", "kind": "power", "name": "Load-bearing", "description": "Riggers take a ship''s weight into the body and set it down elsewhere.", "existing": null}','accepted','2026-12-27 09:33:14');
INSERT INTO "proposals" VALUES(20,2,3,'fact-1','fact','{"known_from": 3, "quote": "", "subject": {"key": "load"}, "predicate": "limit", "value": "There are six grades, and a rigger can bear no more than their grade.", "basis": "narrative", "links": []}','accepted','2026-12-27 09:33:14');
INSERT INTO "proposals" VALUES(21,2,3,'fact-2','fact','{"known_from": 3, "quote": "", "subject": {"id": 19}, "predicate": "rank", "value": "Second rigger", "basis": "narrative", "links": [{"record": 75, "mode": "changed"}]}','accepted','2026-12-27 09:33:14');
INSERT INTO "proposals" VALUES(22,2,3,'fact-3','fact','{"known_from": 3, "quote": "", "subject": {"id": 19}, "predicate": "load", "value": "Held nine tonnes without shaking.", "basis": "narrative", "links": []}','accepted','2026-12-27 09:33:14');
INSERT INTO "proposals" VALUES(23,2,3,'relationship-1','relationship','{"known_from": 3, "quote": "", "subject": {"id": 20}, "object": {"id": 19}, "predicate": "mentors", "value": "", "basis": "narrative", "links": []}','accepted','2026-12-27 09:33:14');
INSERT INTO "proposals" VALUES(24,2,4,'fact-1','fact','{"known_from": 4, "quote": "", "subject": {"id": 20}, "predicate": "demeanour", "value": "Had the explanation ready too quickly. He may be hiding something.", "basis": "interpretation", "links": []}','accepted','2026-12-27 09:33:14');
INSERT INTO "proposals" VALUES(25,2,4,'identity-1','identity','{"known_from": 4, "quote": "Sparrow is Latch, he says", "subject": {"id": 25}, "object": {"id": 22}, "basis": "narrative", "links": []}','accepted','2026-12-27 09:33:14');
INSERT INTO "proposals" VALUES(26,2,5,'combine','entity','{"known_from": 5, "quote": "", "kind": "faction", "name": "The Corrant Combine", "description": "Buyers of the Halcyon and everything aboard.", "existing": null}','rejected','2026-12-27 09:33:14');
INSERT INTO "proposals" VALUES(27,2,5,'voices','entity','{"known_from": 5, "quote": "", "kind": "event", "name": "Two voices at once", "description": "Sparrow speaks while Latch is speaking.", "existing": null}','pending',NULL);
INSERT INTO "proposals" VALUES(28,2,5,'fact-1','fact','{"known_from": 5, "quote": "it is not Latch", "subject": {"id": 25}, "predicate": "nature", "value": "Not Latch. The two spoke at the same moment.", "basis": "narrative", "links": [{"record": 99, "mode": "corrected"}]}','pending',NULL);
INSERT INTO "proposals" VALUES(29,2,5,'fact-2','fact','{"known_from": 5, "quote": "", "subject": {"id": 20}, "predicate": "secret", "value": "Sold the Halcyon a week before finding her.", "basis": "narrative", "links": []}','pending',NULL);
INSERT INTO "proposals" VALUES(30,2,5,'relationship-1','relationship','{"known_from": 5, "quote": "", "subject": {"id": 20}, "object": {"key": "combine"}, "predicate": "sold the Halcyon to", "value": "", "basis": "narrative", "links": []}','pending',NULL);
INSERT INTO "proposals" VALUES(31,2,5,'relationship-2','relationship','{"known_from": 5, "quote": "", "subject": {"id": 19}, "object": {"id": 20}, "predicate": "no longer trusts", "value": "", "basis": "narrative", "links": [{"record": 97, "mode": "changed"}]}','pending',NULL);
CREATE TABLE reading_sessions (
    id           INTEGER PRIMARY KEY,
    fiction_id   INTEGER NOT NULL REFERENCES fictions (id) ON DELETE CASCADE,
    from_chapter INTEGER NOT NULL,
    to_chapter   INTEGER NOT NULL,
    read_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
INSERT INTO "reading_sessions" VALUES(1,1,0,12,'2026-12-27T09:33:14Z');
INSERT INTO "reading_sessions" VALUES(2,2,0,6,'2026-12-27T09:33:14Z');
CREATE INDEX reading_sessions_by_fiction ON reading_sessions (fiction_id, read_at);
CREATE INDEX assertions_by_chapter ON assertions (fiction_id, known_from);
CREATE INDEX notes_by_chapter ON notes (fiction_id, chapter);
CREATE INDEX results_by_proposal ON proposal_results (proposal_id);
COMMIT;
