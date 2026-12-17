USE rental_merge;

ALTER TABLE offer ADD CONSTRAINT ck_subscriber_district
    CHECK (district_code = '__DISTRICT__');

CREATE TABLE pending_change (
    offer_id VARCHAR(48) PRIMARY KEY,
    change_id CHAR(36) NOT NULL UNIQUE,
    base_revision INT NOT NULL,
    FOREIGN KEY (offer_id) REFERENCES offer (offer_id)
) ENGINE=InnoDB;

DELIMITER //
CREATE TRIGGER branch_offer_insert AFTER INSERT ON offer
FOR EACH ROW
BEGIN
    IF COALESCE(@merge_import, 0) = 0 THEN
        INSERT INTO pending_change (offer_id, change_id, base_revision)
        VALUES (NEW.offer_id, UUID(), NEW.revision);
    END IF;
END//

CREATE TRIGGER branch_offer_update AFTER UPDATE ON offer
FOR EACH ROW
BEGIN
    IF COALESCE(@merge_import, 0) = 0 THEN
        IF NEW.offer_id <> OLD.offer_id OR NEW.district_code <> OLD.district_code
           OR NEW.revision <> OLD.revision THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Offer identity, district and revision are managed by synchronization';
        END IF;
        IF NEW.address <> OLD.address OR NEW.rent_rub <> OLD.rent_rub OR NEW.status <> OLD.status THEN
            INSERT INTO pending_change (offer_id, change_id, base_revision)
            VALUES (NEW.offer_id, UUID(), OLD.revision)
            ON DUPLICATE KEY UPDATE change_id = UUID();
        END IF;
    END IF;
END//
CREATE TRIGGER branch_offer_delete BEFORE DELETE ON offer
FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Withdraw the offer by changing its status';
END//
DELIMITER ;
