-- Run as the owner in the private audit database. Only the RPC is exposed.
BEGIN;
DO $$ BEGIN
 IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='pulse_writer') THEN
  CREATE ROLE pulse_writer NOLOGIN;
 END IF;
END $$;
CREATE SCHEMA IF NOT EXISTS pulse_private;
REVOKE ALL ON SCHEMA pulse_private FROM PUBLIC;
CREATE TABLE IF NOT EXISTS pulse_private.paper_order_events (
 event text PRIMARY KEY,
 order_ref text NOT NULL,
 book text NOT NULL CHECK (book IN ('A','B','C','D','O')),
 instrument text NOT NULL,
 started_at timestamptz NOT NULL,
 ended_at timestamptz,
 entry numeric, target numeric, initial_stop numeric, current_stop numeric, trailed_stop numeric,
 lot_size integer, units integer, remaining integer, amount_used numeric, exit_price numeric,
 record jsonb NOT NULL,
 received_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS paper_order_history ON pulse_private.paper_order_events(order_ref,received_at);
-- One pointer per fill identity keeps current state and history consistent.
CREATE TABLE IF NOT EXISTS pulse_private.order_heads (
 order_ref text PRIMARY KEY,
 event text NOT NULL REFERENCES pulse_private.paper_order_events(event)
);
CREATE OR REPLACE VIEW pulse_private.paper_orders AS
 SELECT e.* FROM pulse_private.order_heads h
 JOIN pulse_private.paper_order_events e USING (order_ref,event);

CREATE OR REPLACE FUNCTION public.append_paper_orders(events jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF jsonb_array_length(events) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Invalid batch'; END IF;
 INSERT INTO pulse_private.paper_order_events
 (event,order_ref,book,instrument,started_at,ended_at,entry,target,initial_stop,current_stop,trailed_stop,
  lot_size,units,remaining,amount_used,exit_price,record)
 SELECT event,order_ref,book,instrument,to_timestamp(started_at/1000.0),to_timestamp(ended_at/1000.0),
  entry,target,initial_stop,current_stop,trailed_stop,lot_size,units,remaining,amount_used,exit_price,record
 FROM jsonb_to_recordset(events) AS r(event text,order_ref text,book text,instrument text,
  started_at bigint,ended_at bigint,entry numeric,target numeric,initial_stop numeric,current_stop numeric,
  trailed_stop numeric,lot_size integer,units integer,remaining integer,amount_used numeric,exit_price numeric,record jsonb)
 ON CONFLICT (event) DO NOTHING;
 -- Use execution progress, not arrival order. A batch may have several updates
 -- to the same order. Stops only rise in the supported long paper books.
 INSERT INTO pulse_private.order_heads AS h (order_ref,event)
 SELECT DISTINCT ON (e.order_ref) e.order_ref,e.event
 FROM pulse_private.paper_order_events e
 JOIN (SELECT DISTINCT x->>'order_ref' AS ref FROM jsonb_array_elements(events) x) batch
 ON e.order_ref=batch.ref
 ORDER BY e.order_ref,e.ended_at DESC NULLS LAST,e.remaining ASC NULLS LAST,
          e.current_stop DESC NULLS LAST,e.received_at DESC,e.event
 ON CONFLICT (order_ref) DO UPDATE SET event=excluded.event
 WHERE h.event<>excluded.event;

 -- A failed or mismatched write must leave the Worker batch queued.
 IF EXISTS (
  SELECT FROM jsonb_array_elements(events) x
  LEFT JOIN pulse_private.paper_order_events e ON e.event=x->>'event'
  WHERE e.order_ref IS DISTINCT FROM x->>'order_ref'
     OR e.record->'fills' IS DISTINCT FROM x->'record'->'fills'
     OR (to_jsonb(e) - ARRAY['received_at','record','started_at','ended_at'])
        IS DISTINCT FROM (x - ARRAY['record','started_at','ended_at'])
     OR e.started_at IS DISTINCT FROM to_timestamp((x->>'started_at')::bigint/1000.0)
     OR e.ended_at IS DISTINCT FROM to_timestamp((x->>'ended_at')::bigint/1000.0)
 ) THEN RAISE EXCEPTION 'Order event mismatch'; END IF;
 RETURN jsonb_array_length(events);
END $$;
REVOKE ALL ON FUNCTION public.append_paper_orders(jsonb) FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO pulse_writer;
GRANT EXECUTE ON FUNCTION public.append_paper_orders(jsonb) TO pulse_writer;
COMMIT;
