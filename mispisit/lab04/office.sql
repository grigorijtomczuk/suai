USE rental_merge;

CREATE TABLE subscriber (
    subscriber_name VARCHAR(16) PRIMARY KEY,
    district_code CHAR(1) NOT NULL UNIQUE,
    FOREIGN KEY (district_code) REFERENCES district (district_code)
) ENGINE=InnoDB;

CREATE TABLE merge_receipt (
    change_id CHAR(36) PRIMARY KEY,
    subscriber_name VARCHAR(16) NOT NULL,
    offer_id VARCHAR(48) NOT NULL,
    base_revision INT NOT NULL,
    office_revision INT NOT NULL,
    result_revision INT NOT NULL,
    decision ENUM('inserted', 'applied', 'office_wins') NOT NULL,
    proposed_address VARCHAR(120) NOT NULL,
    proposed_rent INT NOT NULL,
    proposed_status VARCHAR(12) NOT NULL,
    accepted_address VARCHAR(120) NOT NULL,
    accepted_rent INT NOT NULL,
    accepted_status VARCHAR(12) NOT NULL,
    resolved_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (subscriber_name) REFERENCES subscriber (subscriber_name),
    FOREIGN KEY (offer_id) REFERENCES offer (offer_id)
) ENGINE=InnoDB;

DELIMITER //
CREATE TRIGGER office_offer_revision BEFORE UPDATE ON offer
FOR EACH ROW
BEGIN
    IF NEW.offer_id <> OLD.offer_id OR NEW.district_code <> OLD.district_code THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Offer identity and district are immutable';
    END IF;
    SET NEW.revision = OLD.revision + 1;
END//

CREATE TRIGGER office_offer_delete BEFORE DELETE ON offer
FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Withdraw the offer by changing its status';
END//

CREATE PROCEDURE apply_offer_change(
    IN p_change CHAR(36), IN p_subscriber VARCHAR(16),
    IN p_offer VARCHAR(48), IN p_district CHAR(1), IN p_base INT,
    IN p_address VARCHAR(120), IN p_rent INT, IN p_status VARCHAR(12)
)
merge_once: BEGIN
    DECLARE v_scope CHAR(1) DEFAULT NULL;
    DECLARE v_district CHAR(1) DEFAULT NULL;
    DECLARE v_office INT DEFAULT 0;
    DECLARE v_result INT;
    DECLARE v_address VARCHAR(120);
    DECLARE v_rent INT;
    DECLARE v_status VARCHAR(12);
    DECLARE v_decision VARCHAR(12);
    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;

    START TRANSACTION;
    SELECT district_code INTO v_scope
    FROM subscriber WHERE subscriber_name = p_subscriber FOR UPDATE;
    IF v_scope IS NULL OR v_scope <> p_district THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Offer is outside the subscriber fragment';
    END IF;

    IF EXISTS (SELECT 1 FROM merge_receipt
               WHERE change_id = p_change AND subscriber_name = p_subscriber) THEN
        COMMIT;
        LEAVE merge_once;
    END IF;

    SELECT district_code, revision INTO v_district, v_office
    FROM offer WHERE offer_id = p_offer FOR UPDATE;
    IF v_district IS NULL AND p_base = 0 THEN
        INSERT INTO offer (offer_id, district_code, address, rent_rub, status)
        VALUES (p_offer, p_district, p_address, p_rent, p_status);
        SET v_decision = 'inserted';
    ELSEIF v_district IS NULL OR v_district <> p_district OR p_base > v_office THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Invalid offer revision or scope';
    ELSEIF p_base = v_office THEN
        UPDATE offer
        SET address = p_address, rent_rub = p_rent, status = p_status
        WHERE offer_id = p_offer;
        SET v_decision = 'applied';
    ELSE
        SET v_decision = 'office_wins';
    END IF;

    SELECT address, rent_rub, status, revision
    INTO v_address, v_rent, v_status, v_result
    FROM offer WHERE offer_id = p_offer;
    INSERT INTO merge_receipt
        (change_id, subscriber_name, offer_id, base_revision, office_revision,
         result_revision, decision, proposed_address, proposed_rent, proposed_status,
         accepted_address, accepted_rent, accepted_status)
    VALUES
        (p_change, p_subscriber, p_offer, p_base, v_office, v_result, v_decision,
         p_address, p_rent, p_status, v_address, v_rent, v_status);
    COMMIT;
END//
DELIMITER ;
