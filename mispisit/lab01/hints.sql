-- A. Однокомнатные квартиры в продаже в Московском районе.
SELECT a.apartment_id, st.name AS street, a.house_no, a.unit_no, a.area, s.price
FROM District d
JOIN Apartment a FORCE INDEX (IX_Apartment_District_Rooms) ON a.district_id = d.district_id
JOIN Street st ON st.street_id = a.street_id
JOIN Sale s FORCE INDEX (IX_Sale_Active) ON s.apartment_id = a.apartment_id
WHERE d.city_id = 1 AND d.name = 'Московский'
  AND a.rooms = 1 AND s.sold_on IS NULL
ORDER BY a.apartment_id;

-- D. Средняя цена однокомнатного предложения в городе.
SELECT /*+ JOIN_ORDER(d, a, s) */ CAST(AVG(s.price) AS decimal(13,2)) AS avg_price
FROM District d
JOIN Apartment a ON a.district_id = d.district_id
JOIN Sale s ON s.apartment_id = a.apartment_id
WHERE d.city_id = 1 AND a.rooms = 1 AND s.sold_on IS NULL;

-- H. Районы без активных объявлений об однокомнатных квартирах.
SELECT d.district_id, d.name
FROM District d
WHERE d.city_id = 1
  AND NOT EXISTS (
      SELECT 1
      FROM Apartment a FORCE INDEX (IX_Apartment_District_Rooms)
      JOIN Sale s ON s.apartment_id = a.apartment_id
      WHERE a.district_id = d.district_id AND a.rooms = 1 AND s.sold_on IS NULL
  )
ORDER BY d.district_id;

-- G. Хеш-соединение улиц с квартирами.
SELECT /*+ JOIN_ORDER(st,a) BNL(a) NO_INDEX(a) */
       st.street_id, st.name, MIN(a.district_id) AS district_id
FROM Street st
JOIN Apartment a ON a.street_id = st.street_id
WHERE st.city_id = 1
GROUP BY st.street_id, st.name
HAVING MIN(a.district_id) = MAX(a.district_id)
ORDER BY st.street_id;
