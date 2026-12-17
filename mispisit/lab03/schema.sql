CREATE DATABASE rental_agency CHARACTER SET utf8mb4;
USE rental_agency;

CREATE TABLE landlord (
    landlord_id INT PRIMARY KEY,
    full_name VARCHAR(100) NOT NULL
) ENGINE=InnoDB;

CREATE TABLE tenant (
    tenant_id INT PRIMARY KEY,
    full_name VARCHAR(100) NOT NULL
) ENGINE=InnoDB;

CREATE TABLE property (
    property_id INT PRIMARY KEY,
    landlord_id INT NOT NULL,
    address VARCHAR(120) NOT NULL UNIQUE,
    monthly_rent_rub INT NOT NULL CHECK (monthly_rent_rub > 0),
    FOREIGN KEY (landlord_id) REFERENCES landlord (landlord_id)
) ENGINE=InnoDB;

CREATE TABLE lease (
    lease_id INT PRIMARY KEY,
    property_id INT NOT NULL,
    tenant_id INT NOT NULL,
    begins_on DATE NOT NULL,
    ends_on DATE NOT NULL,
    status ENUM('pending', 'signed') NOT NULL,
    CHECK (ends_on > begins_on),
    FOREIGN KEY (property_id) REFERENCES property (property_id),
    FOREIGN KEY (tenant_id) REFERENCES tenant (tenant_id)
) ENGINE=InnoDB;

START TRANSACTION;
INSERT INTO landlord VALUES (1, 'Мария Орлова'), (2, 'Павел Фролов');
INSERT INTO tenant VALUES (201, 'Анна Волкова'), (202, 'Илья Смирнов');
INSERT INTO property VALUES
    (101, 1, 'ул. Садовая, 12', 45000),
    (102, 2, 'ул. Лесная, 8', 41000);
INSERT INTO lease VALUES
    (501, 101, 201, '2026-12-01', '2027-05-31', 'signed');
COMMIT;
