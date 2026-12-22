DELIMITER //
CREATE PROCEDURE assert_viewing_slot(
  IN viewing_id VARCHAR(64), IN agent VARCHAR(64),
  IN proposed_start VARCHAR(64), IN proposed_end VARCHAR(64)
)
BEGIN
  DECLARE locked_agent VARCHAR(64);
  DECLARE overlap_count INT DEFAULT 0;
  SELECT id INTO locked_agent FROM account WHERE id=agent FOR UPDATE;
  SELECT COUNT(*) INTO overlap_count FROM viewing_slot
    WHERE agent_id=agent AND id<>viewing_id
      AND viewing_slot.starts<proposed_end AND viewing_slot.ends>proposed_start FOR UPDATE;
  IF overlap_count>0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Overlapping agreed viewing';
  END IF;
END//
CREATE TRIGGER viewing_overlap_insert BEFORE INSERT ON viewing FOR EACH ROW
BEGIN
  IF NEW.status='agreed' AND NEW.agent_id IS NOT NULL THEN
    CALL assert_viewing_slot(NEW.id, NEW.agent_id, NEW.`start`, NEW.`end`);
  END IF;
END//
CREATE TRIGGER viewing_overlap_update BEFORE UPDATE ON viewing FOR EACH ROW
BEGIN
  IF NEW.status='agreed' AND NEW.agent_id IS NOT NULL THEN
    CALL assert_viewing_slot(OLD.id, NEW.agent_id, NEW.`start`, NEW.`end`);
  END IF;
END//
CREATE TRIGGER viewing_slot_insert AFTER INSERT ON viewing FOR EACH ROW
BEGIN
  IF NEW.status='agreed' AND NEW.agent_id IS NOT NULL THEN
    INSERT INTO viewing_slot VALUES (NEW.id, NEW.agent_id, NEW.`start`, NEW.`end`);
  END IF;
END//
CREATE TRIGGER viewing_slot_update AFTER UPDATE ON viewing FOR EACH ROW
BEGIN
  DELETE FROM viewing_slot WHERE id=OLD.id;
  IF NEW.status='agreed' AND NEW.agent_id IS NOT NULL THEN
    INSERT INTO viewing_slot VALUES (NEW.id, NEW.agent_id, NEW.`start`, NEW.`end`);
  END IF;
END//
CREATE TRIGGER viewing_slot_delete AFTER DELETE ON viewing FOR EACH ROW
  DELETE FROM viewing_slot WHERE id=OLD.id//
CREATE PROCEDURE publish_catalog()
BEGIN
  DELETE FROM property WHERE node='replica';
  INSERT INTO property (node,id,district,address,rent,status,revision,owner,owner_id,rooms,area,checked,terms)
    SELECT 'replica',id,district,address,rent,status,revision,owner,owner_id,rooms,area,checked,terms
      FROM property WHERE node='office';
END//
DELIMITER ;
