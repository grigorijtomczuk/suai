CREATE DATABASE IF NOT EXISTS rental_merge CHARACTER SET utf8mb4;
USE rental_merge;

CREATE TABLE district (
    district_code CHAR(1) PRIMARY KEY,
    district_name VARCHAR(80) NOT NULL
) ENGINE=InnoDB;

CREATE TABLE offer (
    offer_id VARCHAR(48) PRIMARY KEY,
    district_code CHAR(1) NOT NULL,
    address VARCHAR(120) NOT NULL,
    rent_rub INT NOT NULL,
    status ENUM('available', 'rented', 'withdrawn') NOT NULL,
    revision INT NOT NULL DEFAULT __REVISION_DEFAULT__,
    CHECK (rent_rub > 0),
    CHECK (revision >= 0),
    CHECK (LEFT(offer_id, 2) = CONCAT(district_code, '-')),
    FOREIGN KEY (district_code) REFERENCES district (district_code),
    KEY ix_offer_district (district_code, offer_id)
) ENGINE=InnoDB;
