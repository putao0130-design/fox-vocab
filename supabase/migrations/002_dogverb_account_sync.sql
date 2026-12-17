-- Optional account sync for the existing Free project zkvscutsjspzuteogfet.
-- DO NOT run this until Ariel asks. This file was not applied, and it was not
-- run against the production database. It contains no password and no key.
--
-- Where to run, later: Supabase Dashboard → SQL Editor → New query. Paste this
-- whole file and click Run. Do not deploy the site or the Edge Function to
-- apply it. Leave Data API automatic grants OFF.
--
-- The account id is always auth.uid() from the caller's JWT. There is no
-- parameter for a browser-supplied account id. Push and pull are SECURITY
-- INVOKER, so row level security applies.

CREATE SCHEMA IF NOT EXISTS dogverb_private;

REVOKE ALL ON SCHEMA dogverb_private FROM PUBLIC;
REVOKE ALL ON SCHEMA dogverb_private FROM anon;
GRANT USAGE ON SCHEMA dogverb_private TO authenticated;

CREATE TABLE IF NOT EXISTS public.dogverb_account_events (
  seq bigint GENERATED ALWAYS AS IDENTITY,
  user_id uuid NOT NULL,
  event_id text NOT NULL,
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, event_id),
  CONSTRAINT dogverb_account_events_id_len CHECK (char_length(event_id) BETWEEN 1 AND 80)
);

CREATE UNIQUE INDEX IF NOT EXISTS dogverb_account_events_user_seq
  ON public.dogverb_account_events (user_id, seq);

CREATE TABLE IF NOT EXISTS public.dogverb_account_binds (
  user_id uuid NOT NULL,
  migration_id text NOT NULL,
  space_id text NOT NULL,
  conflicts jsonb NOT NULL DEFAULT '[]'::jsonb,
  imported jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, migration_id),
  CONSTRAINT dogverb_account_binds_id_len CHECK (char_length(migration_id) BETWEEN 8 AND 200)
);

-- One legacy learning space belongs to exactly one account.
-- The account is auth.uid() at bind time, never a value from the request body.
CREATE TABLE IF NOT EXISTS public.dogverb_space_owner (
  space_id text PRIMARY KEY,
  user_id uuid NOT NULL,
  migration_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT dogverb_space_owner_len CHECK (char_length(space_id) BETWEEN 8 AND 80)
);

ALTER TABLE public.dogverb_account_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dogverb_account_events FORCE ROW LEVEL SECURITY;
ALTER TABLE public.dogverb_account_binds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dogverb_account_binds FORCE ROW LEVEL SECURITY;
ALTER TABLE public.dogverb_space_owner ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dogverb_space_owner FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.dogverb_account_events FROM PUBLIC;
REVOKE ALL ON TABLE public.dogverb_account_events FROM anon;
REVOKE ALL ON TABLE public.dogverb_account_binds FROM PUBLIC;
REVOKE ALL ON TABLE public.dogverb_account_binds FROM anon;
REVOKE ALL ON TABLE public.dogverb_space_owner FROM PUBLIC;
REVOKE ALL ON TABLE public.dogverb_space_owner FROM anon;
REVOKE ALL ON TABLE public.dogverb_space_owner FROM authenticated;
GRANT SELECT, INSERT ON TABLE public.dogverb_account_events TO authenticated;
GRANT SELECT, INSERT ON TABLE public.dogverb_account_binds TO authenticated;
GRANT SELECT ON TABLE public.dogverb_space_owner TO authenticated;

GRANT USAGE, SELECT ON SEQUENCE public.dogverb_account_events_seq_seq TO authenticated;

DROP POLICY IF EXISTS dogverb_account_events_select ON public.dogverb_account_events;
CREATE POLICY dogverb_account_events_select ON public.dogverb_account_events
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS dogverb_account_events_insert ON public.dogverb_account_events;
CREATE POLICY dogverb_account_events_insert ON public.dogverb_account_events
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS dogverb_account_binds_select ON public.dogverb_account_binds;
CREATE POLICY dogverb_account_binds_select ON public.dogverb_account_binds
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS dogverb_account_binds_insert ON public.dogverb_account_binds;
CREATE POLICY dogverb_account_binds_insert ON public.dogverb_account_binds
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS dogverb_space_owner_select ON public.dogverb_space_owner;
CREATE POLICY dogverb_space_owner_select ON public.dogverb_space_owner
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

CREATE OR REPLACE FUNCTION dogverb_private.force_account_owner()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'unauthenticated';
  END IF;
  NEW.user_id := auth.uid();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS dogverb_account_events_owner ON public.dogverb_account_events;
CREATE TRIGGER dogverb_account_events_owner
  BEFORE INSERT ON public.dogverb_account_events
  FOR EACH ROW EXECUTE FUNCTION dogverb_private.force_account_owner();

DROP TRIGGER IF EXISTS dogverb_account_binds_owner ON public.dogverb_account_binds;
CREATE TRIGGER dogverb_account_binds_owner
  BEFORE INSERT ON public.dogverb_account_binds
  FOR EACH ROW EXECUTE FUNCTION dogverb_private.force_account_owner();

REVOKE ALL ON FUNCTION dogverb_private.force_account_owner() FROM PUBLIC;
REVOKE ALL ON FUNCTION dogverb_private.force_account_owner() FROM anon;
REVOKE ALL ON FUNCTION dogverb_private.force_account_owner() FROM authenticated;

-- Looks up a pairing session by the device token itself. The account id is
-- still auth.uid(); this only answers whether this device belongs to a space.
CREATE OR REPLACE FUNCTION dogverb_private.authorized_device(p_token text)
RETURNS TABLE (space_id text, device_id text, role text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  tok_hash text;
  sess jsonb;
  dev jsonb;
  expires_at bigint;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN;
  END IF;
  IF p_token IS NULL OR char_length(p_token) < 16 THEN
    RETURN;
  END IF;
  tok_hash := encode(extensions.digest(p_token, 'sha256'), 'hex');
  SELECT doc INTO sess
    FROM public.dogverb_kv
    WHERE coll = 'sessions' AND id = tok_hash;
  IF sess IS NULL THEN
    RETURN;
  END IF;
  IF sess->>'kind' IS DISTINCT FROM 'access' AND sess->>'kind' IS DISTINCT FROM 'refresh' THEN
    RETURN;
  END IF;
  expires_at := COALESCE((sess->>'expiresAt')::bigint, 0);
  IF expires_at <= (extract(epoch FROM clock_timestamp()) * 1000)::bigint THEN
    RETURN;
  END IF;
  SELECT doc INTO dev
    FROM public.dogverb_kv
    WHERE coll = 'devices' AND id = sess->>'deviceId';
  IF dev IS NULL OR NULLIF(dev->>'revokedAt', '') IS NOT NULL THEN
    RETURN;
  END IF;
  IF dev->>'role' NOT IN ('original', 'recovered', 'member') THEN
    RETURN;
  END IF;
  space_id := sess->>'spaceId';
  device_id := sess->>'deviceId';
  role := dev->>'role';
  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION dogverb_private.authorized_device(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION dogverb_private.authorized_device(text) FROM anon;
GRANT EXECUTE ON FUNCTION dogverb_private.authorized_device(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.dogverb_account_push(p_events jsonb)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  item jsonb;
  eid text;
  payload jsonb;
  acked jsonb := '[]'::jsonb;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'unauthenticated';
  END IF;
  IF p_events IS NULL OR jsonb_typeof(p_events) <> 'array' THEN
    RAISE EXCEPTION 'bad-events';
  END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(p_events)
  LOOP
    eid := item->>'id';
    IF eid IS NULL OR char_length(eid) < 1 OR char_length(eid) > 80 THEN
      CONTINUE;
    END IF;
    payload := COALESCE(item, '{}'::jsonb) - 'userId' - 'accountId' - 'user_id' - 'account_id';
    INSERT INTO public.dogverb_account_events (event_id, payload)
    VALUES (eid, payload)
    ON CONFLICT (user_id, event_id) DO NOTHING;
    IF EXISTS (
      SELECT 1 FROM public.dogverb_account_events
      WHERE user_id = uid AND event_id = eid
    ) THEN
      acked := acked || to_jsonb(eid);
    END IF;
  END LOOP;
  RETURN jsonb_build_object('ackedIds', acked);
END;
$$;

CREATE OR REPLACE FUNCTION public.dogverb_account_pull(p_after bigint, p_limit integer)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  lim integer := least(greatest(COALESCE(p_limit, 100), 1), 100);
  after_seq bigint := COALESCE(p_after, 0);
  page jsonb;
  last_seq bigint;
  n integer;
  more boolean;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'unauthenticated';
  END IF;
  IF after_seq < 0 OR after_seq > 9007199254740991 THEN
    RAISE EXCEPTION 'bad-cursor';
  END IF;
  SELECT COALESCE(jsonb_agg(q.payload ORDER BY q.seq), '[]'::jsonb),
         COALESCE(max(q.seq), after_seq),
         COUNT(*)::integer
    INTO page, last_seq, n
    FROM (
      SELECT seq, payload
      FROM public.dogverb_account_events
      WHERE user_id = uid AND seq > after_seq
      ORDER BY seq
      LIMIT lim
    ) q;
  IF n = 0 THEN
    RETURN jsonb_build_object('events', '[]'::jsonb, 'nextCursor', after_seq, 'hasMore', false);
  END IF;
  SELECT EXISTS (
    SELECT 1 FROM public.dogverb_account_events
    WHERE user_id = uid AND seq > last_seq
  ) INTO more;
  RETURN jsonb_build_object('events', page, 'nextCursor', last_seq, 'hasMore', more);
END;
$$;

-- Non-negative counter. Zero and missing values stay zero. Negatives do not add.
CREATE OR REPLACE FUNCTION dogverb_private.nn(v jsonb)
RETURNS integer
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN v IS NULL OR jsonb_typeof(v) <> 'number' THEN 0
    WHEN (v #>> '{}')::numeric <= 0 THEN 0
    ELSE floor((v #>> '{}')::numeric)::integer
  END;
$$;

REVOKE ALL ON FUNCTION dogverb_private.nn(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION dogverb_private.nn(jsonb) TO authenticated;

-- Builds the account view from this user's events. Duplicate ids are ignored.
-- legacy-bind fills gaps only and does not replace an existing value.
CREATE OR REPLACE FUNCTION dogverb_private.project_account(p_uid uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  row record;
  seen text[] := ARRAY[]::text[];
  cards jsonb := '{}'::jsonb;
  extras jsonb := '{}'::jsonb;
  books jsonb := '{}'::jsonb;
  days jsonb := '{}'::jsonb;
  key text;
  item jsonb;
  day text;
  cur jsonb;
BEGIN
  IF uid IS NULL OR uid IS DISTINCT FROM p_uid THEN
    RAISE EXCEPTION 'unauthenticated';
  END IF;
  FOR row IN
    SELECT payload FROM public.dogverb_account_events
    WHERE user_id = uid
    ORDER BY seq
  LOOP
    IF row.payload->>'id' IS NULL OR row.payload->>'id' = ANY (seen) THEN
      CONTINUE;
    END IF;
    seen := seen || (row.payload->>'id');
    IF row.payload->>'type' = 'card' AND row.payload ? 'bookId' AND row.payload ? 'word' AND row.payload ? 'card' THEN
      key := (row.payload->>'bookId') || E'\n' || (row.payload->>'word');
      cards := jsonb_set(cards, ARRAY[key], row.payload->'card', true);
    ELSIF row.payload->>'type' = 'extra' AND row.payload ? 'entry' THEN
      key := (row.payload->>'bookId') || E'\n' || (row.payload #>> '{entry,word}');
      extras := jsonb_set(extras, ARRAY[key], row.payload->'entry', true);
    ELSIF row.payload->>'type' = 'custom-book' AND row.payload ? 'book' THEN
      books := jsonb_set(books, ARRAY[row.payload #>> '{book,id}'], row.payload->'book', true);
    ELSIF row.payload->>'type' = 'study-day' AND COALESCE(row.payload->>'day', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN
      day := row.payload->>'day';
      cur := COALESCE(days->day, '{"new":0,"review":0,"correct":0,"wrong":0}'::jsonb);
      days := jsonb_set(days, ARRAY[day], jsonb_build_object(
        'new', dogverb_private.nn(cur->'new') + dogverb_private.nn(row.payload->'new'),
        'review', dogverb_private.nn(cur->'review') + dogverb_private.nn(row.payload->'review'),
        'correct', dogverb_private.nn(cur->'correct') + dogverb_private.nn(row.payload->'correct'),
        'wrong', dogverb_private.nn(cur->'wrong') + dogverb_private.nn(row.payload->'wrong')
      ), true);
    ELSIF row.payload->>'type' = 'legacy-bind' THEN
      FOR item IN SELECT value FROM jsonb_array_elements(COALESCE(row.payload #> '{imported,cards}', '[]'::jsonb))
      LOOP
        key := (item->>'bookId') || E'\n' || (item->>'word');
        IF NOT cards ? key THEN
          cards := jsonb_set(cards, ARRAY[key], COALESCE(item->'card', '{}'::jsonb), true);
        END IF;
      END LOOP;
      FOR item IN SELECT value FROM jsonb_array_elements(COALESCE(row.payload #> '{imported,extras}', '[]'::jsonb))
      LOOP
        key := (item->>'bookId') || E'\n' || (item #>> '{entry,word}');
        IF NOT extras ? key THEN
          extras := jsonb_set(extras, ARRAY[key], COALESCE(item->'entry', '{}'::jsonb), true);
        END IF;
      END LOOP;
      FOR item IN SELECT value FROM jsonb_array_elements(COALESCE(row.payload #> '{imported,books}', '[]'::jsonb))
      LOOP
        IF item->>'id' IS NOT NULL AND NOT books ? (item->>'id') THEN
          books := jsonb_set(books, ARRAY[item->>'id'], item, true);
        END IF;
      END LOOP;
      FOR item IN SELECT value FROM jsonb_array_elements(COALESCE(row.payload #> '{imported,days}', '[]'::jsonb))
      LOOP
        day := item->>'day';
        IF day ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND NOT days ? day THEN
          days := jsonb_set(days, ARRAY[day], jsonb_build_object(
            'new', dogverb_private.nn(item->'new'),
            'review', dogverb_private.nn(item->'review'),
            'correct', dogverb_private.nn(item->'correct'),
            'wrong', dogverb_private.nn(item->'wrong')
          ), true);
        END IF;
      END LOOP;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('cards', cards, 'extras', extras, 'books', books, 'days', days);
END;
$$;

REVOKE ALL ON FUNCTION dogverb_private.project_account(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION dogverb_private.project_account(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION dogverb_private.project_account(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION dogverb_private.legacy_plan(p_snapshot jsonb, p_account jsonb)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  conflicts jsonb := '[]'::jsonb;
  imported jsonb := '{"cards":[],"extras":[],"books":[],"days":[]}'::jsonb;
  book jsonb;
  cards jsonb;
  entry jsonb;
  word text;
  book_id text;
  key text;
  local_card jsonb;
  account_card jsonb;
  local_extra jsonb;
  account_extra jsonb;
  local_book jsonb;
  account_book jsonb;
  day text;
  local_day jsonb;
  account_day jsonb;
  local_words int := 0;
  account_words int := 0;
  same_words int := 0;
  only_local_words int := 0;
  card_conflicts int := 0;
  local_extras int := 0;
  account_extras int := 0;
  only_local_extras int := 0;
  extra_conflicts int := 0;
  local_books int := 0;
  account_books int := 0;
  only_local_books int := 0;
  book_conflicts int := 0;
  local_days int := 0;
  account_days int := 0;
  only_local_days int := 0;
  day_conflicts int := 0;
BEGIN
  FOR book_id, book IN SELECT key, value FROM jsonb_each(COALESCE(p_snapshot->'books', '{}'::jsonb))
  LOOP
    cards := COALESCE(book->'cards', '{}'::jsonb);
    FOR word, local_card IN SELECT key, value FROM jsonb_each(cards)
    LOOP
      local_words := local_words + 1;
      key := book_id || E'\n' || word;
      account_card := p_account #> ARRAY['cards', key];
      IF account_card IS NULL THEN
        only_local_words := only_local_words + 1;
        imported := jsonb_set(imported, '{cards}', (imported->'cards') || jsonb_build_array(jsonb_build_object(
          'bookId', book_id, 'word', word, 'card', local_card
        )), true);
      ELSIF account_card = local_card THEN
        same_words := same_words + 1;
      ELSE
        card_conflicts := card_conflicts + 1;
        conflicts := conflicts || jsonb_build_array(jsonb_build_object(
          'area', '复习计划', 'key', word, 'bookId', book_id,
          'local', local_card, 'account', account_card,
          'localText', '复习 ' || dogverb_private.nn(local_card->'reps')::text || ' 次',
          'accountText', '复习 ' || dogverb_private.nn(account_card->'reps')::text || ' 次'
        ));
      END IF;
    END LOOP;
    FOR entry IN SELECT value FROM jsonb_array_elements(COALESCE(book->'extra', '[]'::jsonb))
    LOOP
      word := entry->>'word';
      IF word IS NULL THEN CONTINUE; END IF;
      local_extras := local_extras + 1;
      key := book_id || E'\n' || word;
      account_extra := p_account #> ARRAY['extras', key];
      IF account_extra IS NULL THEN
        only_local_extras := only_local_extras + 1;
        imported := jsonb_set(imported, '{extras}', (imported->'extras') || jsonb_build_array(jsonb_build_object(
          'bookId', book_id, 'entry', entry
        )), true);
      ELSIF account_extra IS DISTINCT FROM entry THEN
        extra_conflicts := extra_conflicts + 1;
        conflicts := conflicts || jsonb_build_array(jsonb_build_object(
          'area', '生词', 'key', word, 'bookId', book_id,
          'local', entry, 'account', account_extra,
          'localText', COALESCE(entry->>'meaning', entry->>'word'),
          'accountText', COALESCE(account_extra->>'meaning', account_extra->>'word')
        ));
      END IF;
    END LOOP;
  END LOOP;

  SELECT COUNT(*) INTO account_words FROM jsonb_object_keys(COALESCE(p_account->'cards', '{}'::jsonb));
  SELECT COUNT(*) INTO account_extras FROM jsonb_object_keys(COALESCE(p_account->'extras', '{}'::jsonb));

  FOR book IN SELECT value FROM jsonb_array_elements(COALESCE(p_snapshot->'customBooks', '[]'::jsonb))
  LOOP
    IF book->>'id' IS NULL THEN CONTINUE; END IF;
    local_books := local_books + 1;
    account_book := p_account #> ARRAY['books', book->>'id'];
    IF account_book IS NULL THEN
      only_local_books := only_local_books + 1;
      imported := jsonb_set(imported, '{books}', (imported->'books') || jsonb_build_array(book), true);
    ELSIF account_book->>'name' IS DISTINCT FROM book->>'name'
       OR COALESCE(account_book->'words', '[]'::jsonb) IS DISTINCT FROM COALESCE(book->'words', '[]'::jsonb) THEN
      book_conflicts := book_conflicts + 1;
      conflicts := conflicts || jsonb_build_array(jsonb_build_object(
        'area', '自建词书', 'key', COALESCE(book->>'name', book->>'id'), 'bookId', book->>'id',
        'local', book, 'account', account_book,
        'localText', COALESCE(book->>'name', '未命名'),
        'accountText', COALESCE(account_book->>'name', '未命名')
      ));
    END IF;
  END LOOP;
  SELECT COUNT(*) INTO account_books FROM jsonb_object_keys(COALESCE(p_account->'books', '{}'::jsonb));

  FOR day, local_day IN SELECT key, value FROM jsonb_each(COALESCE(p_snapshot->'days', '{}'::jsonb))
  LOOP
    IF day !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN CONTINUE; END IF;
    local_days := local_days + 1;
    account_day := p_account->'days'->day;
    IF account_day IS NULL THEN
      only_local_days := only_local_days + 1;
      imported := jsonb_set(imported, '{days}', (imported->'days') || jsonb_build_array(jsonb_build_object(
        'day', day,
        'new', dogverb_private.nn(local_day->'new'),
        'review', dogverb_private.nn(local_day->'review'),
        'correct', dogverb_private.nn(local_day->'correct'),
        'wrong', dogverb_private.nn(local_day->'wrong')
      )), true);
    ELSIF dogverb_private.nn(account_day->'new') IS DISTINCT FROM dogverb_private.nn(local_day->'new')
       OR dogverb_private.nn(account_day->'review') IS DISTINCT FROM dogverb_private.nn(local_day->'review')
       OR dogverb_private.nn(account_day->'correct') IS DISTINCT FROM dogverb_private.nn(local_day->'correct')
       OR dogverb_private.nn(account_day->'wrong') IS DISTINCT FROM dogverb_private.nn(local_day->'wrong') THEN
      day_conflicts := day_conflicts + 1;
      conflicts := conflicts || jsonb_build_array(jsonb_build_object(
        'area', '每日记录', 'key', day,
        'local', local_day, 'account', account_day,
        'localText', '新词 ' || dogverb_private.nn(local_day->'new')::text,
        'accountText', '新词 ' || dogverb_private.nn(account_day->'new')::text
      ));
    END IF;
  END LOOP;
  SELECT COUNT(*) INTO account_days FROM jsonb_object_keys(COALESCE(p_account->'days', '{}'::jsonb));

  RETURN jsonb_build_object(
    'wrote', false,
    'conflicts', conflicts,
    'imported', imported,
    'summary', jsonb_build_object(
      'words', jsonb_build_object('local', local_words, 'account', account_words, 'same', same_words, 'onlyLocal', only_local_words, 'conflicts', card_conflicts),
      'schedule', jsonb_build_object('conflicts', card_conflicts),
      'newWords', jsonb_build_object('local', local_extras, 'account', account_extras, 'onlyLocal', only_local_extras, 'conflicts', extra_conflicts),
      'customBooks', jsonb_build_object('local', local_books, 'account', account_books, 'onlyLocal', only_local_books, 'conflicts', book_conflicts),
      'days', jsonb_build_object('local', local_days, 'account', account_days, 'onlyLocal', only_local_days, 'conflicts', day_conflicts)
    ),
    'incoming', jsonb_build_object(
      'words', jsonb_array_length(imported->'cards'),
      'newWords', jsonb_array_length(imported->'extras'),
      'customBooks', jsonb_array_length(imported->'books'),
      'days', jsonb_array_length(imported->'days')
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION dogverb_private.legacy_plan(jsonb, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION dogverb_private.legacy_plan(jsonb, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.dogverb_account_preview(p_device_token text, p_snapshot jsonb)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  device record;
  plan jsonb;
  mid text;
BEGIN
  IF uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'bind-not-allowed', 'wrote', false);
  END IF;
  SELECT * INTO device FROM dogverb_private.authorized_device(p_device_token) LIMIT 1;
  IF NOT FOUND OR device.space_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'bind-not-allowed', 'wrote', false);
  END IF;
  IF p_snapshot IS NULL OR jsonb_typeof(p_snapshot) <> 'object' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'bad-snapshot', 'wrote', false);
  END IF;
  plan := dogverb_private.legacy_plan(p_snapshot, dogverb_private.project_account(uid));
  mid := 'legacy:' || encode(extensions.digest(p_snapshot::text, 'sha256'), 'hex');
  RETURN plan || jsonb_build_object('ok', true, 'wrote', false, 'migrationId', mid, 'spaceId', device.space_id);
END;
$$;

-- Claims a learning space for auth.uid(). A second account is rejected and nothing is written.
CREATE OR REPLACE FUNCTION dogverb_private.claim_space(p_space_id text, p_migration_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  owner uuid;
BEGIN
  IF uid IS NULL OR p_space_id IS NULL OR char_length(p_space_id) < 8 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'bind-not-allowed');
  END IF;
  SELECT user_id INTO owner FROM public.dogverb_space_owner WHERE space_id = p_space_id;
  IF FOUND THEN
    IF owner = uid THEN
      RETURN jsonb_build_object('ok', true, 'noop', true);
    END IF;
    RETURN jsonb_build_object('ok', false, 'error', 'space-already-bound');
  END IF;
  BEGIN
    INSERT INTO public.dogverb_space_owner (space_id, user_id, migration_id)
    VALUES (p_space_id, uid, p_migration_id);
  EXCEPTION WHEN unique_violation THEN
    SELECT user_id INTO owner FROM public.dogverb_space_owner WHERE space_id = p_space_id;
    IF owner = uid THEN
      RETURN jsonb_build_object('ok', true, 'noop', true);
    END IF;
    RETURN jsonb_build_object('ok', false, 'error', 'space-already-bound');
  END;
  RETURN jsonb_build_object('ok', true, 'claimed', true);
END;
$$;

REVOKE ALL ON FUNCTION dogverb_private.claim_space(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION dogverb_private.claim_space(text, text) FROM anon;
REVOKE ALL ON FUNCTION dogverb_private.claim_space(text, text) FROM authenticated;

CREATE OR REPLACE FUNCTION public.dogverb_account_confirm(p_device_token text, p_snapshot jsonb)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  device record;
  plan jsonb;
  mid text;
  claim jsonb;
  target_email text := COALESCE(auth.jwt()->>'email', '');
BEGIN
  IF uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'bind-not-allowed', 'wrote', false, 'applied', false);
  END IF;
  SELECT * INTO device FROM dogverb_private.authorized_device(p_device_token) LIMIT 1;
  IF NOT FOUND OR device.space_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'bind-not-allowed', 'wrote', false, 'applied', false);
  END IF;
  IF p_snapshot IS NULL OR jsonb_typeof(p_snapshot) <> 'object' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'bad-snapshot', 'wrote', false, 'applied', false);
  END IF;
  mid := 'legacy:' || encode(extensions.digest(p_snapshot::text, 'sha256'), 'hex');
  claim := dogverb_private.claim_space(device.space_id, mid);
  IF COALESCE(claim->>'ok', 'false') <> 'true' THEN
    RETURN jsonb_build_object(
      'ok', false, 'error', COALESCE(claim->>'error', 'bind-not-allowed'),
      'wrote', false, 'applied', false, 'targetEmail', target_email
    );
  END IF;
  IF COALESCE(claim->>'noop', 'false') = 'true' THEN
    RETURN jsonb_build_object(
      'ok', true, 'applied', false, 'noop', true, 'wrote', false,
      'migrationId', mid, 'targetEmail', target_email
    );
  END IF;
  plan := dogverb_private.legacy_plan(p_snapshot, dogverb_private.project_account(uid));
  INSERT INTO public.dogverb_account_events (event_id, payload)
  VALUES (
    'bind:' || mid,
    jsonb_build_object(
      'id', 'bind:' || mid,
      'type', 'legacy-bind',
      'migrationId', mid,
      'spaceId', device.space_id,
      'imported', plan->'imported',
      'conflicts', plan->'conflicts'
    )
  )
  ON CONFLICT (user_id, event_id) DO NOTHING;
  INSERT INTO public.dogverb_account_binds (migration_id, space_id, conflicts, imported)
  VALUES (mid, device.space_id, COALESCE(plan->'conflicts', '[]'::jsonb), COALESCE(plan->'imported', '{}'::jsonb));
  RETURN jsonb_build_object(
    'ok', true, 'applied', true, 'noop', false, 'wrote', true,
    'migrationId', mid, 'conflicts', COALESCE(plan->'conflicts', '[]'::jsonb),
    'targetEmail', target_email
  );
END;
$$;

REVOKE ALL ON FUNCTION public.dogverb_account_push(jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.dogverb_account_push(jsonb) FROM anon;
GRANT EXECUTE ON FUNCTION public.dogverb_account_push(jsonb) TO authenticated;

REVOKE ALL ON FUNCTION public.dogverb_account_pull(bigint, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.dogverb_account_pull(bigint, integer) FROM anon;
GRANT EXECUTE ON FUNCTION public.dogverb_account_pull(bigint, integer) TO authenticated;

REVOKE ALL ON FUNCTION public.dogverb_account_preview(text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.dogverb_account_preview(text, jsonb) FROM anon;
GRANT EXECUTE ON FUNCTION public.dogverb_account_preview(text, jsonb) TO authenticated;

REVOKE ALL ON FUNCTION public.dogverb_account_confirm(text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.dogverb_account_confirm(text, jsonb) FROM anon;
GRANT EXECUTE ON FUNCTION public.dogverb_account_confirm(text, jsonb) TO authenticated;
