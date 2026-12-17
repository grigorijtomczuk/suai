-- Для ручного опыта выполняйте блоки по порядку из README в разных сессиях.
-- reader_dirty
SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED;
START TRANSACTION;

-- reader_committed
SET TRANSACTION ISOLATION LEVEL READ COMMITTED;
START TRANSACTION;

-- reader_repeatable
SET TRANSACTION ISOLATION LEVEL REPEATABLE READ;
START TRANSACTION;

-- reader_serial
SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;
START TRANSACTION;

-- read_price
SELECT price FROM Sale WHERE apartment_id = 101;

-- lock_price
SELECT price FROM Sale WHERE apartment_id = 101 FOR SHARE;

-- write_price
START TRANSACTION;
UPDATE Sale SET price = 6200000.00 WHERE apartment_id = 101;

-- read_range
SELECT apartment_id
FROM Sale FORCE INDEX (ix_sale_price)
WHERE price BETWEEN 5900000.00 AND 7000000.00
  AND sold_on IS NULL
ORDER BY apartment_id;

-- insert_sale
START TRANSACTION;
INSERT INTO Sale (apartment_id, agent_id, price, sold_on)
VALUES (104, 1, 6700000.00, NULL);

-- insert_sale_serial
START TRANSACTION;
INSERT INTO Sale (apartment_id, agent_id, price, sold_on)
VALUES (105, 1, 6800000.00, NULL);

-- take_101
START TRANSACTION;
UPDATE Sale SET price = price + 10 WHERE apartment_id = 101;

-- take_102
START TRANSACTION;
UPDATE Sale SET price = price + 20 WHERE apartment_id = 102;

-- request_102
UPDATE Sale SET price = price + 10 WHERE apartment_id = 102;

-- request_101
UPDATE Sale SET price = price + 20 WHERE apartment_id = 101;

-- commit
COMMIT;

-- rollback
ROLLBACK;
