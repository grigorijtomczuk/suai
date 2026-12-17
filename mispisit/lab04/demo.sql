-- north
START TRANSACTION;
UPDATE offer SET rent_rub = 43500 WHERE offer_id = 'N-101';
UPDATE offer SET status = 'rented' WHERE offer_id = 'N-102';
COMMIT;

-- south
START TRANSACTION;
UPDATE offer SET status = 'withdrawn' WHERE offer_id = 'S-201';
INSERT INTO offer (offer_id, district_code, address, rent_rub, status)
VALUES ('S-203', 'S', 'ул. Озерная, 10', 41000, 'available');
COMMIT;

-- office
START TRANSACTION;
UPDATE offer SET rent_rub = 46000 WHERE offer_id = 'N-101';
UPDATE offer SET rent_rub = 39500 WHERE offer_id = 'S-202';
COMMIT;
