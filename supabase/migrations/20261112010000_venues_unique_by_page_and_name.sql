-- One page can list several venues (e.g. two party rooms on a city page): a venue is unique by
-- its source page and its name, not the page alone, so a second room no longer overwrites the first.
drop index if exists venues_source_url_idx;
create unique index venues_source_url_name_idx on venues (source_url, name) where source_url is not null;
