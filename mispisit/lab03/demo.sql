-- Выполнять на источнике по одному блоку с проверкой на реплике.
USE rental_agency;

-- insert
START TRANSACTION;
INSERT INTO property (property_id, landlord_id, address, monthly_rent_rub)
VALUES (103, 2, 'ул. Полевая, 5', 38000);
INSERT INTO lease VALUES
    (502, 103, 202, '2027-01-01', '2027-06-30', 'pending');
COMMIT;

-- update
START TRANSACTION;
UPDATE property SET monthly_rent_rub = 40000 WHERE property_id = 103;
UPDATE lease SET status = 'signed' WHERE lease_id = 502;
COMMIT;

-- delete
START TRANSACTION;
DELETE FROM lease WHERE lease_id = 502;
DELETE FROM property WHERE property_id = 103;
COMMIT;

-- ddl
ALTER TABLE property
    ADD COLUMN deposit_rub INT NOT NULL DEFAULT 0 CHECK (deposit_rub >= 0);
UPDATE property SET deposit_rub = 20000 WHERE property_id = 101;

-- rollback
START TRANSACTION;
INSERT INTO property (property_id, landlord_id, address, monthly_rent_rub)
VALUES (104, 1, 'ул. Речная, 7', 37000);
ROLLBACK;
