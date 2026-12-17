CREATE DATABASE IF NOT EXISTS Lab02Transactions CHARACTER SET utf8mb4;
USE Lab02Transactions;

CREATE TABLE IF NOT EXISTS Apartment (
    apartment_id INT PRIMARY KEY
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS Agent (
    agent_id INT PRIMARY KEY
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS Sale (
    apartment_id INT PRIMARY KEY,
    agent_id INT NOT NULL,
    price DECIMAL(13,2) NOT NULL CHECK (price > 0),
    sold_on DATE NULL,
    KEY ix_sale_price (price),
    FOREIGN KEY (apartment_id) REFERENCES Apartment (apartment_id),
    FOREIGN KEY (agent_id) REFERENCES Agent (agent_id)
) ENGINE=InnoDB;

START TRANSACTION;
INSERT IGNORE INTO Apartment VALUES (101), (102), (103), (104), (105);
INSERT IGNORE INTO Agent VALUES (1);
DELETE FROM Sale WHERE apartment_id IN (101, 102, 103, 104, 105);
INSERT INTO Sale (apartment_id, agent_id, price, sold_on) VALUES
    (101, 1, 6000000.00, NULL),
    (102, 1, 6500000.00, NULL),
    (103, 1, 8000000.00, NULL);
COMMIT;
