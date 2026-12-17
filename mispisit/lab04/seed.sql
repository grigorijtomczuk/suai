USE rental_merge;
START TRANSACTION;
INSERT INTO district VALUES ('N', 'Северный'), ('S', 'Южный');
INSERT INTO subscriber VALUES ('north', 'N'), ('south', 'S');
INSERT INTO offer (offer_id, district_code, address, rent_rub, status) VALUES
    ('N-101', 'N', 'ул. Садовая, 12', 42000, 'available'),
    ('N-102', 'N', 'ул. Лесная, 8', 38000, 'available'),
    ('S-201', 'S', 'ул. Полевая, 5', 45000, 'available'),
    ('S-202', 'S', 'ул. Речная, 7', 37000, 'available');
COMMIT;
