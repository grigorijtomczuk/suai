CREATE TABLE IF NOT EXISTS metadata (`key` VARCHAR(64) PRIMARY KEY, value VARCHAR(64) NOT NULL) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS account (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(200) NOT NULL,
  role VARCHAR(64) NOT NULL CHECK (role IN ('agent','manager','admin','owner','tenant')),
  status VARCHAR(64) NOT NULL CHECK (status IN ('active','blocked')),
  salt VARCHAR(128) NOT NULL,
  hash VARCHAR(128) NOT NULL,
  must_change BOOLEAN NOT NULL DEFAULT FALSE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS property (
  node VARCHAR(64) NOT NULL CHECK (node IN ('office','north','south','replica')),
  id VARCHAR(64) NOT NULL,
  district VARCHAR(64) NOT NULL CHECK (district IN ('N','S')),
  address VARCHAR(120) NOT NULL,
  rent INTEGER NOT NULL CHECK (rent > 0),
  status VARCHAR(64) NOT NULL CHECK (status IN ('available','rented','withdrawn')),
  revision INTEGER NOT NULL CHECK (revision >= 0),
  owner VARCHAR(200) NOT NULL DEFAULT '',
  owner_id VARCHAR(64),
  rooms INTEGER NOT NULL DEFAULT 0 CHECK (rooms >= 0),
  area DOUBLE NOT NULL DEFAULT 0 CHECK (area >= 0),
  checked VARCHAR(64) NOT NULL DEFAULT '',
  terms VARCHAR(1500) NOT NULL DEFAULT '',
  CHECK (node NOT IN ('north','south') OR (node='north' AND district='N') OR (node='south' AND district='S')),
  PRIMARY KEY (node,id),
  KEY ix_property_filter (node,district,status,rent),
  FOREIGN KEY (owner_id) REFERENCES account(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS rental_request (
  revision INT NOT NULL DEFAULT 1 CHECK (revision>0),
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(200) NOT NULL,
  phone VARCHAR(64) NOT NULL,
  tenant_id VARCHAR(64),
  agent_id VARCHAR(64),
  district VARCHAR(64) NOT NULL CHECK (district IN ('N','S')),
  `max` INTEGER NOT NULL CHECK (`max` > 0),
  rooms INTEGER NOT NULL CHECK (rooms >= 0),
  status VARCHAR(64) NOT NULL CHECK (status IN ('open','completed','closed')),
  received VARCHAR(64) NOT NULL,
  registered VARCHAR(64) NOT NULL, CHECK (registered >= received),
  note VARCHAR(1500) NOT NULL DEFAULT '',
  KEY ix_request_tenant (tenant_id,registered), KEY ix_request_period (registered),
  FOREIGN KEY (tenant_id) REFERENCES account(id),
  FOREIGN KEY (agent_id) REFERENCES account(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS selection (
  sid INT AUTO_INCREMENT PRIMARY KEY,
  id VARCHAR(64) NOT NULL,
  criteria JSON NOT NULL,
  time VARCHAR(64) NOT NULL,
  started VARCHAR(64),
  KEY ix_selection_period (time),
  FOREIGN KEY (id) REFERENCES rental_request(id)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS selection_item (
  selection_id INTEGER NOT NULL,
  node VARCHAR(64) NOT NULL DEFAULT 'office' CHECK (node='office'),
  property_id VARCHAR(64) NOT NULL,
  PRIMARY KEY (selection_id,property_id),
  FOREIGN KEY (node,property_id) REFERENCES property(node,id),
  FOREIGN KEY (selection_id) REFERENCES selection(sid) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS viewing (
  revision INT NOT NULL DEFAULT 1 CHECK (revision>0),
  id VARCHAR(64) PRIMARY KEY,
  request VARCHAR(64) NOT NULL,
  node VARCHAR(64) NOT NULL DEFAULT 'office' CHECK (node='office'),
  offer VARCHAR(64) NOT NULL,
  agent_id VARCHAR(64),
  `start` VARCHAR(64) NOT NULL,
  `end` VARCHAR(64) NOT NULL, CHECK (`end` > `start`),
  place VARCHAR(200) NOT NULL,
  status VARCHAR(64) NOT NULL CHECK (status IN ('agreed','done','canceled')),
  note VARCHAR(1500) NOT NULL DEFAULT '',
  FOREIGN KEY (node,offer) REFERENCES property(node,id),
  KEY ix_viewing_agent (agent_id,status,`start`,`end`),
  FOREIGN KEY (request) REFERENCES rental_request(id),
  FOREIGN KEY (agent_id) REFERENCES account(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS deal (
  revision INT NOT NULL DEFAULT 1 CHECK (revision>0),
  request VARCHAR(64) PRIMARY KEY,
  node VARCHAR(64) NOT NULL DEFAULT 'office' CHECK (node='office'),
  offer VARCHAR(64) NOT NULL,
  agent_id VARCHAR(64),
  status VARCHAR(64) NOT NULL CHECK (status IN ('negotiation','refused','signed')),
  rent INTEGER NOT NULL CHECK (rent >= 0),
  fee INTEGER NOT NULL CHECK (fee >= 0),
  number VARCHAR(64) NOT NULL DEFAULT '',
  signed VARCHAR(64) NOT NULL DEFAULT '',
  `from` VARCHAR(64) NOT NULL DEFAULT '',
  `to` VARCHAR(64) NOT NULL DEFAULT '',
  reason VARCHAR(1500) NOT NULL DEFAULT '',
  CHECK (status <> 'signed' OR (rent > 0 AND length(number) > 0 AND signed <> '' AND `from` <> '' AND `to` > `from`)),
  FOREIGN KEY (node,offer) REFERENCES property(node,id),
  signed_number VARCHAR(64) GENERATED ALWAYS AS (CASE WHEN status='signed' THEN number END) STORED, UNIQUE KEY uq_signed_number(signed_number), KEY ix_deal_signed(status,signed),
  FOREIGN KEY (request) REFERENCES rental_request(id),
  FOREIGN KEY (agent_id) REFERENCES account(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS viewing_slot (
  id VARCHAR(64) PRIMARY KEY,
  agent_id VARCHAR(64) NOT NULL,
  starts VARCHAR(64) NOT NULL,
  ends VARCHAR(64) NOT NULL,
  KEY ix_slot_agent(agent_id,starts,ends)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS notification (
  id VARCHAR(64) PRIMARY KEY,
  viewing VARCHAR(64) NOT NULL,
  kind VARCHAR(64) NOT NULL,
  status VARCHAR(64) NOT NULL CHECK (status IN ('pending','accepted','delivered','failed','unknown')),
  FOREIGN KEY (viewing) REFERENCES viewing(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS property_change (
  node VARCHAR(64) NOT NULL DEFAULT 'office' CHECK (node='office'),
  offer VARCHAR(64) PRIMARY KEY,
  base INTEGER NOT NULL CHECK (base >= 0),
  rent INTEGER NOT NULL CHECK (rent > 0),
  terms VARCHAR(1500) NOT NULL,
  status VARCHAR(64) NOT NULL CHECK (status IN ('pending','approved','rejected')),
  FOREIGN KEY (node,offer) REFERENCES property(node,id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS pending_change (
  node VARCHAR(64) NOT NULL CHECK (node IN ('north','south')),
  id VARCHAR(64) NOT NULL,
  base INTEGER NOT NULL CHECK (base >= 0),
  PRIMARY KEY (node,id),
  FOREIGN KEY (node,id) REFERENCES property(node,id)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS merge_receipt (
  serial INT AUTO_INCREMENT PRIMARY KEY,
  node VARCHAR(64) NOT NULL CHECK (node IN ('north','south')),
  id VARCHAR(64) NOT NULL,
  base INTEGER NOT NULL,
  office INTEGER NOT NULL,
  result INTEGER NOT NULL,
  proposed INTEGER NOT NULL,
  accepted INTEGER NOT NULL,
  decision VARCHAR(64) NOT NULL CHECK (decision IN ('inserted','applied','office_wins'))
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS audit_event (
  serial INT AUTO_INCREMENT PRIMARY KEY,
  time VARCHAR(64) NOT NULL,
  actor VARCHAR(200) NOT NULL,
  action VARCHAR(64) NOT NULL,
  target VARCHAR(255) NOT NULL,
  result VARCHAR(12) NOT NULL DEFAULT 'ok' CHECK (result IN ('ok','denied','failed')), KEY ix_audit_time (time)
) ENGINE=InnoDB;



CREATE TABLE IF NOT EXISTS mutation_guard (
  id INT PRIMARY KEY
) ENGINE=InnoDB;
INSERT IGNORE INTO mutation_guard VALUES (1);
