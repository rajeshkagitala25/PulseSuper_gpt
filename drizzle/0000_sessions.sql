CREATE TABLE sessions(day TEXT PRIMARY KEY, updated INTEGER NOT NULL, snapshot TEXT NOT NULL, samples TEXT NOT NULL, decisions TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE models(version TEXT PRIMARY KEY, payload TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE controls(name TEXT PRIMARY KEY, value TEXT NOT NULL);
