CREATE TABLE IF NOT EXISTS daywell_diaries (
    id uuid PRIMARY KEY,
    goal integer NOT NULL CHECK (goal > 0)
);

CREATE TABLE IF NOT EXISTS daywell_meals (
    diary_id uuid NOT NULL REFERENCES daywell_diaries(id),
    id text NOT NULL,
    day date NOT NULL,
    position bigint GENERATED ALWAYS AS IDENTITY,
    meal text NOT NULL,
    name text NOT NULL,
    detail text NOT NULL,
    time text NOT NULL,
    calories double precision NOT NULL CHECK (calories >= 0),
    protein double precision NOT NULL CHECK (protein >= 0),
    carbs double precision NOT NULL CHECK (carbs >= 0),
    fat double precision NOT NULL CHECK (fat >= 0),
    emoji text NOT NULL,
    PRIMARY KEY (diary_id, id)
);
CREATE INDEX IF NOT EXISTS daywell_meals_by_date ON daywell_meals (diary_id, day, position);

CREATE TABLE IF NOT EXISTS daywell_foods (
    name text PRIMARY KEY,
    detail text NOT NULL,
    calories integer NOT NULL,
    protein integer NOT NULL,
    carbs integer NOT NULL,
    fat integer NOT NULL,
    emoji text NOT NULL
);
INSERT INTO daywell_foods VALUES
    ('Avocado toast', '1 slice · whole grain', 280, 8, 32, 14, '🥑'),
    ('Greek yogurt bowl', '1 bowl · berries & honey', 240, 18, 30, 6, '🫐'),
    ('Grilled chicken salad', '1 serving · mixed greens', 380, 36, 22, 16, '🥗'),
    ('Banana', '1 medium', 105, 1, 27, 0, '🍌'),
    ('Oatmeal', '1 cup · cooked', 160, 6, 28, 3, '🥣'),
    ('Almonds', '1 handful · 28g', 164, 6, 6, 14, '🥜'),
    ('Salmon & brown rice', '1 plate · 150g salmon', 520, 38, 48, 18, '🍣'),
    ('Apple', '1 medium', 95, 0, 25, 0, '🍎')
ON CONFLICT (name) DO NOTHING;

CREATE TABLE IF NOT EXISTS daywell_water (
    diary_id uuid REFERENCES daywell_diaries(id),
    day date NOT NULL,
    glasses integer NOT NULL CHECK (glasses >= 0),
    PRIMARY KEY (diary_id, day)
);

ALTER TABLE daywell_meals ADD COLUMN IF NOT EXISTS servings double precision NOT NULL DEFAULT 1 CHECK(servings > 0);
ALTER TABLE daywell_meals ALTER COLUMN protein DROP NOT NULL,
    ALTER COLUMN carbs DROP NOT NULL, ALTER COLUMN fat DROP NOT NULL;

CREATE TABLE IF NOT EXISTS daywell_drinks (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    diary_id uuid NOT NULL REFERENCES daywell_diaries(id),
    day date NOT NULL,
    ml integer NOT NULL CHECK (ml > 0)
);
CREATE INDEX IF NOT EXISTS daywell_drinks_by_date ON daywell_drinks(diary_id,day,id);

ALTER TABLE daywell_diaries ADD COLUMN IF NOT EXISTS recovery_hash text UNIQUE;
ALTER TABLE daywell_diaries ADD COLUMN IF NOT EXISTS legacy_session_closed boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS daywell_sessions (
    digest text PRIMARY KEY,
    diary_id uuid NOT NULL,
    expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS daywell_sessions_by_diary ON daywell_sessions(diary_id);
