CREATE TABLE City (
    city_id int PRIMARY KEY,
    name varchar(80) NOT NULL
);
CREATE TABLE District (
    district_id int PRIMARY KEY,
    city_id int NOT NULL,
    name varchar(80) NOT NULL,
    FOREIGN KEY (city_id) REFERENCES City(city_id)
);
CREATE TABLE Street (
    street_id int PRIMARY KEY,
    city_id int NOT NULL,
    name varchar(80) NOT NULL,
    FOREIGN KEY (city_id) REFERENCES City(city_id)
);
CREATE TABLE BuildingSeries (
    series_id int PRIMARY KEY,
    name varchar(40) NOT NULL
);
CREATE TABLE Agent (
    agent_id int PRIMARY KEY,
    name varchar(80) NOT NULL
);
CREATE TABLE Apartment (
    apartment_id int PRIMARY KEY,
    district_id int NOT NULL,
    street_id int NOT NULL,
    series_id int NOT NULL,
    house_no int NOT NULL,
    unit_no int NOT NULL,
    rooms tinyint NOT NULL CHECK (rooms BETWEEN 1 AND 4),
    area decimal(7,2) NOT NULL CHECK (area > 0),
    FOREIGN KEY (district_id) REFERENCES District(district_id),
    FOREIGN KEY (street_id) REFERENCES Street(street_id),
    FOREIGN KEY (series_id) REFERENCES BuildingSeries(series_id)
);
CREATE TABLE Room (
    apartment_id int NOT NULL,
    room_no tinyint NOT NULL CHECK (room_no BETWEEN 1 AND 4),
    area decimal(7,2) NOT NULL CHECK (area > 0),
    PRIMARY KEY (apartment_id, room_no),
    FOREIGN KEY (apartment_id) REFERENCES Apartment(apartment_id)
);
CREATE TABLE Sale (
    apartment_id int PRIMARY KEY,
    agent_id int NOT NULL,
    price decimal(13,2) NOT NULL CHECK (price > 0),
    sold_on date NULL,
    FOREIGN KEY (apartment_id) REFERENCES Apartment(apartment_id),
    FOREIGN KEY (agent_id) REFERENCES Agent(agent_id)
);

START TRANSACTION;

INSERT INTO City VALUES (1,'Санкт-Петербург'), (2,'Пушкин');
INSERT INTO District VALUES
    (1,1,'Московский'), (2,1,'Кировский'), (3,1,'Невский'),
    (4,1,'Фрунзенский'), (5,1,'Выборгский'), (6,1,'Приморский'),
    (7,1,'Калининский'), (8,1,'Красногвардейский'), (9,1,'Центральный'),
    (10,1,'Петроградский'), (11,1,'Василеостровский'),
    (12,1,'Адмиралтейский'), (13,2,'София'), (14,2,'Центральный');
INSERT INTO BuildingSeries VALUES
    (1,'1-ЛГ-600'), (2,'1-ЛГ-602'), (3,'1-ЛГ-606'),
    (4,'504'), (5,'137'), (6,'Кирпично-монолитная');

CREATE TEMPORARY TABLE Numbers (n int PRIMARY KEY);
INSERT INTO Numbers
WITH digit(n) AS (
    SELECT 0 UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3
    UNION ALL SELECT 4 UNION ALL SELECT 5 UNION ALL SELECT 6
    UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9
)
SELECT 1 + a.n + 10*b.n + 100*c.n + 1000*d.n + 10000*e.n + 100000*f.n
FROM digit a CROSS JOIN digit b CROSS JOIN digit c
CROSS JOIN digit d CROSS JOIN digit e CROSS JOIN digit f
WHERE f.n < 2 OR (f.n = 2 AND e.n < 4);

INSERT INTO Agent
SELECT n, CONCAT('Агент ', n) FROM Numbers WHERE n <= 200;

-- Две общие улицы в городе и по 20 улиц для каждого района.
INSERT INTO Street VALUES
    (1,1,'Северная'), (2,1,'Южная'), (3,2,'Садовая'), (4,2,'Парковая');
INSERT INTO Street
SELECT 100 + 20*(d.district_id-1) + n.n, d.city_id,
       CONCAT('Улица ', d.district_id, '-', n.n)
FROM District d CROSS JOIN Numbers n WHERE n.n <= 20;

INSERT INTO Apartment
SELECT n.n, d.district_id,
       CASE WHEN g.block_id % 40 = 0 THEN 2*d.city_id - g.block_id DIV 40 % 2
            ELSE 101 + 20*(d.district_id-1) + g.block_id % 20 END,
       1 + g.block_id DIV 4 % CASE WHEN d.district_id = 12 THEN 3 ELSE 6 END,
       1 + g.block_id DIV 20 % 1000, 1 + n.n, r.rooms,
       CAST(CASE WHEN r.rooms IN (2,3) AND g.block_id DIV 4 % 71 = 0
                 THEN 65.00
                 ELSE 18 + 16*r.rooms + (g.block_id*197 % 1200)/100.0 END
            AS decimal(7,2))
FROM Numbers n
JOIN LATERAL (SELECT (n.n-1) DIV 14 AS block_id) g ON TRUE
JOIN District d ON d.district_id = 1 + (n.n-1)%14
JOIN LATERAL (SELECT
    CASE WHEN d.district_id = 11 THEN 2 + g.block_id%3
         ELSE 1 + g.block_id%4 END AS rooms
) r ON TRUE;

INSERT INTO Room
SELECT a.apartment_id, n.n, CAST(a.area*0.72/a.rooms AS decimal(7,2))
FROM Apartment a
JOIN (SELECT 1 AS n UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4) n
    ON n.n <= a.rooms;

-- Меньшая доля объявлений остается активной. В районе 10 продажи завершены.
INSERT INTO Sale
SELECT a.apartment_id, 1 + a.apartment_id*13 % 200,
       CAST(a.area*(112000 + 4800*a.district_id + a.apartment_id*149 % 19000)
            AS decimal(13,2)),
       CASE WHEN a.district_id <> 10
                 AND (a.apartment_id*137 % 1009) < 32 + 8*a.district_id
            THEN NULL
            ELSE DATE_SUB(DATE '2026-12-10', INTERVAL (a.apartment_id%900) DAY) END
FROM Apartment a;

DROP TEMPORARY TABLE Numbers;
COMMIT;

SELECT 'City' AS entity, COUNT(*) AS row_count FROM City
UNION ALL SELECT 'District', COUNT(*) FROM District
UNION ALL SELECT 'Street', COUNT(*) FROM Street
UNION ALL SELECT 'BuildingSeries', COUNT(*) FROM BuildingSeries
UNION ALL SELECT 'Agent', COUNT(*) FROM Agent
UNION ALL SELECT 'Apartment', COUNT(*) FROM Apartment
UNION ALL SELECT 'Room', COUNT(*) FROM Room
UNION ALL SELECT 'Sale', COUNT(*) FROM Sale
UNION ALL SELECT 'Active', COUNT(*) FROM Sale WHERE sold_on IS NULL;
