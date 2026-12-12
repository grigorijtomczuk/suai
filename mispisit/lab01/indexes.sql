CREATE INDEX IX_Apartment_District_Rooms
ON Apartment (district_id, rooms, street_id, house_no, unit_no, area, series_id);

CREATE INDEX IX_Apartment_Street_District
ON Apartment (street_id, district_id, house_no, unit_no);

CREATE INDEX IX_Apartment_Rooms_Area
ON Apartment (rooms, area, district_id);

CREATE INDEX IX_Sale_Active
ON Sale (sold_on, apartment_id, price);
