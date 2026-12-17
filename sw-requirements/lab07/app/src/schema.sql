CREATE TABLE IF NOT EXISTS metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;

CREATE TABLE IF NOT EXISTS account (
  id TEXT PRIMARY KEY COLLATE NOCASE,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('agent','manager','admin','owner','tenant')),
  status TEXT NOT NULL CHECK (status IN ('active','blocked')),
  salt TEXT NOT NULL,
  hash TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS property (
  node TEXT NOT NULL CHECK (node IN ('office','north','south','replica')),
  id TEXT NOT NULL,
  district TEXT NOT NULL CHECK (district IN ('N','S')),
  address TEXT NOT NULL,
  rent INTEGER NOT NULL CHECK (rent > 0),
  status TEXT NOT NULL CHECK (status IN ('available','rented','withdrawn')),
  revision INTEGER NOT NULL CHECK (revision >= 0),
  owner TEXT NOT NULL DEFAULT '',
  owner_id TEXT REFERENCES account(id),
  rooms INTEGER NOT NULL DEFAULT 0 CHECK (rooms >= 0),
  area REAL NOT NULL DEFAULT 0 CHECK (area >= 0),
  checked TEXT NOT NULL DEFAULT '',
  terms TEXT NOT NULL DEFAULT '',
  CHECK (node NOT IN ('north','south') OR (node='north' AND district='N') OR (node='south' AND district='S')),
  PRIMARY KEY (node,id)
) STRICT;

CREATE TABLE IF NOT EXISTS rental_request (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  tenant_id TEXT REFERENCES account(id),
  agent_id TEXT REFERENCES account(id),
  district TEXT NOT NULL CHECK (district IN ('N','S')),
  max INTEGER NOT NULL CHECK (max > 0),
  rooms INTEGER NOT NULL CHECK (rooms >= 0),
  status TEXT NOT NULL CHECK (status IN ('open','completed','closed')),
  received TEXT NOT NULL,
  registered TEXT NOT NULL CHECK (registered >= received),
  note TEXT NOT NULL DEFAULT ''
) STRICT;

CREATE TABLE IF NOT EXISTS selection (
  sid INTEGER PRIMARY KEY,
  id TEXT NOT NULL REFERENCES rental_request(id),
  criteria TEXT NOT NULL CHECK (json_valid(criteria)),
  time TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS selection_item (
  selection_id INTEGER NOT NULL REFERENCES selection(sid) ON DELETE CASCADE,
  node TEXT NOT NULL DEFAULT 'office' CHECK (node='office'),
  property_id TEXT NOT NULL,
  PRIMARY KEY (selection_id,property_id),
  FOREIGN KEY (node,property_id) REFERENCES property(node,id)
) STRICT;

CREATE TABLE IF NOT EXISTS viewing (
  id TEXT PRIMARY KEY,
  request TEXT NOT NULL REFERENCES rental_request(id),
  node TEXT NOT NULL DEFAULT 'office' CHECK (node='office'),
  offer TEXT NOT NULL,
  agent_id TEXT REFERENCES account(id),
  start TEXT NOT NULL,
  end TEXT NOT NULL CHECK (end > start),
  place TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('agreed','done','canceled')),
  note TEXT NOT NULL DEFAULT '',
  FOREIGN KEY (node,offer) REFERENCES property(node,id)
) STRICT;

CREATE TABLE IF NOT EXISTS deal (
  request TEXT PRIMARY KEY REFERENCES rental_request(id),
  node TEXT NOT NULL DEFAULT 'office' CHECK (node='office'),
  offer TEXT NOT NULL,
  agent_id TEXT REFERENCES account(id),
  status TEXT NOT NULL CHECK (status IN ('negotiation','refused','signed')),
  rent INTEGER NOT NULL CHECK (rent >= 0),
  fee INTEGER NOT NULL CHECK (fee >= 0),
  number TEXT NOT NULL DEFAULT '',
  signed TEXT NOT NULL DEFAULT '',
  "from" TEXT NOT NULL DEFAULT '',
  "to" TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL DEFAULT '',
  CHECK (status <> 'signed' OR (rent > 0 AND length(number) > 0 AND signed <> '' AND "from" <> '' AND "to" > "from")),
  FOREIGN KEY (node,offer) REFERENCES property(node,id)
) STRICT;
CREATE UNIQUE INDEX IF NOT EXISTS uq_signed_number ON deal(number) WHERE status = 'signed';

CREATE TABLE IF NOT EXISTS notification (
  id TEXT PRIMARY KEY,
  viewing TEXT NOT NULL REFERENCES viewing(id),
  kind TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending','accepted','delivered','failed','unknown'))
) STRICT;

CREATE TABLE IF NOT EXISTS property_change (
  node TEXT NOT NULL DEFAULT 'office' CHECK (node='office'),
  offer TEXT PRIMARY KEY,
  base INTEGER NOT NULL CHECK (base >= 0),
  rent INTEGER NOT NULL CHECK (rent > 0),
  terms TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending','approved','rejected')),
  FOREIGN KEY (node,offer) REFERENCES property(node,id)
) STRICT;

CREATE TABLE IF NOT EXISTS pending_change (
  node TEXT NOT NULL CHECK (node IN ('north','south')),
  id TEXT NOT NULL,
  base INTEGER NOT NULL CHECK (base >= 0),
  PRIMARY KEY (node,id),
  FOREIGN KEY (node,id) REFERENCES property(node,id)
) STRICT;
CREATE TABLE IF NOT EXISTS merge_receipt (
  serial INTEGER PRIMARY KEY,
  node TEXT NOT NULL CHECK (node IN ('north','south')),
  id TEXT NOT NULL,
  base INTEGER NOT NULL,
  office INTEGER NOT NULL,
  result INTEGER NOT NULL,
  proposed INTEGER NOT NULL,
  accepted INTEGER NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('inserted','applied','office_wins'))
) STRICT;
CREATE TABLE IF NOT EXISTS audit_event (
  serial INTEGER PRIMARY KEY,
  time TEXT NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  target TEXT NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS ix_property_filter ON property(node,district,status,rent);
CREATE INDEX IF NOT EXISTS ix_request_tenant ON rental_request(tenant_id,registered);
CREATE INDEX IF NOT EXISTS ix_viewing_agent ON viewing(agent_id,status,start,end);
CREATE INDEX IF NOT EXISTS ix_notice_viewing ON notification(viewing);
