-- A. Однокомнатные квартиры в продаже в Московском районе.
SELECT a.apartment_id, st.name AS street, a.house_no, a.unit_no, a.area, s.price
FROM District d
JOIN Apartment a ON a.district_id = d.district_id
JOIN Street st ON st.street_id = a.street_id
JOIN Sale s ON s.apartment_id = a.apartment_id
WHERE d.city_id = 1 AND d.name = 'Московский'
  AND a.rooms = 1 AND s.sold_on IS NULL
ORDER BY a.apartment_id;

-- B. Квартиры на улицах, проходящих через несколько районов.
WITH shared_street AS (
    SELECT street_id
    FROM Apartment
    GROUP BY street_id
    HAVING MIN(district_id) < MAX(district_id)
)
SELECT a.apartment_id, st.name AS street, d.name AS district, a.house_no, a.unit_no
FROM shared_street m
JOIN Street st ON st.street_id = m.street_id
JOIN Apartment a ON a.street_id = st.street_id
JOIN District d ON d.district_id = a.district_id
WHERE st.city_id = 1
ORDER BY a.apartment_id;

-- C. Двух- и трехкомнатные квартиры равной площади в выбранном городе.
SELECT a.apartment_id, a.rooms, a.area
FROM Apartment a
JOIN District d ON d.district_id = a.district_id
WHERE d.city_id = 1 AND a.rooms IN (2,3)
  AND EXISTS (
      SELECT 1
      FROM Apartment b
      JOIN District db ON db.district_id = b.district_id
      WHERE db.city_id = d.city_id AND b.area = a.area AND b.rooms = 5-a.rooms
  )
ORDER BY a.apartment_id;

-- D. Средняя цена однокомнатного предложения в городе.
SELECT CAST(AVG(s.price) AS decimal(13,2)) AS avg_price
FROM District d
JOIN Apartment a ON a.district_id = d.district_id
JOIN Sale s ON s.apartment_id = a.apartment_id
WHERE d.city_id = 1 AND a.rooms = 1 AND s.sold_on IS NULL;

-- E. Районы с наибольшим количеством активных объявлений.
WITH district_stats AS (
SELECT d.district_id, d.name, COUNT(*) AS active_sales
FROM District d
JOIN Apartment a ON a.district_id = d.district_id
JOIN Sale s ON s.apartment_id = a.apartment_id
WHERE d.city_id = 1 AND s.sold_on IS NULL
GROUP BY d.district_id, d.name
), ranked AS (
    SELECT district_stats.*, DENSE_RANK() OVER (ORDER BY active_sales DESC) AS rnk
    FROM district_stats
)
SELECT district_id, name, active_sales
FROM ranked WHERE rnk = 1
ORDER BY district_id;

-- F. Районы с минимальной средневзвешенной ценой квадратного метра.
WITH district_stats AS (
SELECT d.district_id, d.name,
       SUM(s.price)/SUM(a.area) AS price_per_m2
FROM District d
JOIN Apartment a ON a.district_id = d.district_id
JOIN Sale s ON s.apartment_id = a.apartment_id
WHERE d.city_id = 1 AND s.sold_on IS NULL
GROUP BY d.district_id, d.name
), ranked AS (
    SELECT district_stats.*, DENSE_RANK() OVER (ORDER BY price_per_m2 ASC) AS rnk
    FROM district_stats
)
SELECT district_id, name, price_per_m2
FROM ranked WHERE rnk = 1
ORDER BY district_id;

-- G. Улицы, расположенные в одном районе.
SELECT st.street_id, st.name, MIN(a.district_id) AS district_id
FROM Street st
JOIN Apartment a ON a.street_id = st.street_id
WHERE st.city_id = 1
GROUP BY st.street_id, st.name
HAVING MIN(a.district_id) = MAX(a.district_id)
ORDER BY st.street_id;

-- H. Районы без активных объявлений об однокомнатных квартирах.
SELECT d.district_id, d.name
FROM District d
WHERE d.city_id = 1
  AND NOT EXISTS (
      SELECT 1
      FROM Apartment a
      JOIN Sale s ON s.apartment_id = a.apartment_id
      WHERE a.district_id = d.district_id AND a.rooms = 1 AND s.sold_on IS NULL
  )
ORDER BY d.district_id;

-- I. Районы, где активные объявления охватывают все серии справочника.
SELECT d.district_id, d.name
FROM District d
JOIN Apartment a ON a.district_id = d.district_id
JOIN Sale s ON s.apartment_id = a.apartment_id
WHERE d.city_id = 1 AND s.sold_on IS NULL
GROUP BY d.district_id, d.name
HAVING COUNT(DISTINCT a.series_id) = (SELECT COUNT(*) FROM BuildingSeries)
ORDER BY d.district_id;
