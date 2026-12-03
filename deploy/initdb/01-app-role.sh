#!/bin/sh
# Creates the application role as a normal (non-superuser) owner of the database,
# so PostgreSQL row-level security applies to every query the server makes.
set -eu
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres <<SQL
CREATE ROLE sumah_app LOGIN PASSWORD '${APP_DB_PASSWORD}' NOSUPERUSER NOBYPASSRLS;
CREATE DATABASE sumah_commerce OWNER sumah_app;
SQL
