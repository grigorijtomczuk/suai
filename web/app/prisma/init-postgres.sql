-- The official PostgreSQL image executes this file only for a new data volume.
\getenv app_password QUESTCITY_POSTGRES_APP_PASSWORD

CREATE ROLE questcity_app
  WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION
  PASSWORD :'app_password';

CREATE DATABASE questcity
  WITH OWNER = questcity_app
       ENCODING = 'UTF8';

-- Изолированная база для проверки истории миграций Prisma Migrate.
CREATE DATABASE questcity_shadow WITH OWNER = questcity_app ENCODING = 'UTF8';
