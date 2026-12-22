/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
export const baseSchema = `create table if not exists people(id serial primary key,login text unique,name text,secret text,admin boolean);
create table if not exists sessions(token text primary key,person int references people,expires timestamptz);
create table if not exists spaces(id serial primary key,title text,org int default 1);
alter table spaces add column if not exists icon int;
create table if not exists members(person int references people,space int references spaces,role text,primary key(person,space));
create table if not exists pages(id uuid primary key,space int references spaces,folder text,rev int,trash boolean default false,versions jsonb);
create table if not exists uploads(id uuid primary key,space int references spaces,kind text,data bytea);`;
