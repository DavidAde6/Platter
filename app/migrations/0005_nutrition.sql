-- M2: USDA match and portion estimate per food.
--
-- Only the inputs are stored: nutrients per 100 g and the model's grams after the
-- weight correction (GRAMS_MULTIPLIER; the untouched reply is in the nutrition
-- artifact). Per-food and meal numbers are calculated on read
-- (app/nutrition.py), so a change to the range rule applies to every meal.

-- One USDA search per food name, so the same food is not looked up twice.
-- An empty list means USDA was asked and had nothing; failures are not stored.
CREATE TABLE usda_search_cache (
    query      TEXT PRIMARY KEY,
    foods      JSONB NOT NULL,
    fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE meal_food_nutrition (
    run_id       BIGINT NOT NULL,
    ordinal      INTEGER NOT NULL,

    -- included: already part of another food in the meal, so not counted twice.
    -- no_match: USDA has nothing close. unavailable: USDA or the model failed.
    match_status TEXT NOT NULL CHECK (match_status IN
                     ('matched', 'substitute', 'included', 'no_match', 'unavailable')),

    -- Copied from USDA, so a later USDA change cannot rewrite old meals.
    fdc_id       BIGINT,
    usda_name    TEXT,
    data_type    TEXT,
    kcal_100g    DOUBLE PRECISION CHECK (kcal_100g >= 0),
    protein_100g DOUBLE PRECISION CHECK (protein_100g >= 0),
    carbs_100g   DOUBLE PRECISION CHECK (carbs_100g >= 0),
    fat_100g     DOUBLE PRECISION CHECK (fat_100g >= 0),

    -- All visible pieces of the food together.
    grams_low    DOUBLE PRECISION CHECK (grams_low > 0),
    grams_likely DOUBLE PRECISION,
    grams_high   DOUBLE PRECISION,

    PRIMARY KEY (run_id, ordinal),
    FOREIGN KEY (run_id, ordinal)
        REFERENCES meal_foods (run_id, ordinal) ON DELETE CASCADE,

    CONSTRAINT nutrition_grams_ordered
        CHECK (grams_low <= grams_likely AND grams_likely <= grams_high),
    -- All numbers when there is a match, none when there is not.
    CONSTRAINT nutrition_match_complete
        CHECK (num_nonnulls(fdc_id, usda_name, data_type, kcal_100g, protein_100g,
                            carbs_100g, fat_100g, grams_low, grams_likely, grams_high)
               = CASE WHEN match_status IN ('matched', 'substitute') THEN 10 ELSE 0 END)
);

-- Same columns as 0004, plus nutrition_foods at the end. It is NULL for meals
-- scanned before M2.
CREATE OR REPLACE VIEW v_meal_list AS
SELECT m.meal_id, m.user_id, m.source, m.created_at, m.lifecycle,
       orig.image_format, orig.width, orig.height,
       (orig.image_id IS NOT NULL) AS has_original,
       (thumb.image_id IS NOT NULL) AS has_thumbnail,
       CASE WHEN m.lifecycle = 'failed' THEN 'rejected'
            WHEN m.lifecycle = 'pending' THEN 'processing'
            WHEN v.accepted IS NULL THEN 'processing'
            WHEN v.accepted THEN 'completed' ELSE 'rejected' END AS status,
       COALESCE(v.nutrition_ready, FALSE) AS nutrition_ready,
       v.nutrition_blocked_reason, v.message AS rejection_reason,
       dc.likely_meal_type, dc.meal_time_source, r.finished_at AS processed_at,
       CASE WHEN v.accepted IS NOT TRUE THEN 'not_applicable'
            WHEN visible.status = 'ok' AND visible.payload->>'result' = 'identified' THEN 'available'
            ELSE 'unavailable' END AS food_analysis_status,
       COALESCE(labels.food_labels, ARRAY[]::text[]) AS food_labels,
       nutrition.foods AS nutrition_foods
FROM meals m
LEFT JOIN meal_images orig ON orig.meal_id = m.meal_id AND orig.role = 'original'
LEFT JOIN meal_images thumb ON thumb.meal_id = m.meal_id AND thumb.role = 'thumbnail'
LEFT JOIN v_meal_latest_run r ON r.meal_id = m.meal_id
LEFT JOIN meal_gate_verdicts v ON v.run_id = r.run_id
LEFT JOIN v_meal_derived_context dc ON dc.meal_id = m.meal_id
LEFT JOIN analysis_artifacts visible ON visible.run_id = r.run_id AND visible.stage = 'visible_foods'
LEFT JOIN LATERAL (
    SELECT array_agg(d.label ORDER BY d.first_ordinal) AS food_labels
    FROM (
        SELECT mf.label, MIN(mf.ordinal) AS first_ordinal
        FROM meal_foods mf WHERE mf.run_id = r.run_id
        GROUP BY mf.label
    ) d
) labels ON TRUE
LEFT JOIN LATERAL (
    SELECT json_agg(json_build_object('label', mf.label,
       'match_status', n.match_status, 'usda_name', n.usda_name,
       'kcal_100g', n.kcal_100g, 'protein_100g', n.protein_100g,
       'carbs_100g', n.carbs_100g, 'fat_100g', n.fat_100g,
       'grams_low', n.grams_low, 'grams_likely', n.grams_likely,
       'grams_high', n.grams_high) ORDER BY n.ordinal) AS foods
    FROM meal_food_nutrition n
    JOIN meal_foods mf ON mf.run_id = n.run_id AND mf.ordinal = n.ordinal
    WHERE n.run_id = r.run_id
) nutrition ON TRUE;

CREATE OR REPLACE VIEW v_meal_detail AS
-- Keep the pre-M1 output columns in their existing positions. PostgreSQL
-- permits CREATE OR REPLACE VIEW to append columns, but not to slide these
-- fields after the new columns that v_meal_list gains.
SELECT l.meal_id, l.user_id, l.source, l.created_at, l.lifecycle,
       l.image_format, l.width, l.height, l.has_original, l.has_thumbnail,
       l.status, l.nutrition_ready, l.nutrition_blocked_reason,
       l.rejection_reason, l.likely_meal_type,
       l.meal_time_source, l.processed_at,
       r.run_id, r.pipeline_version, r.status AS run_status,
       v.usability_status, v.recommended_action, v.is_food_image,
       v.food_confidence, v.analysis_complete, v.rules_version,
       COALESCE(f.foods, '[]'::json) AS foods,
       l.food_analysis_status, l.food_labels, l.nutrition_foods
FROM v_meal_list l
LEFT JOIN v_meal_latest_run r ON r.meal_id = l.meal_id
LEFT JOIN meal_gate_verdicts v ON v.run_id = r.run_id
LEFT JOIN LATERAL (
    SELECT json_agg(json_build_object('label', mf.label,
       'possible_types', mf.possible_types,
       'possible_preparations', mf.possible_preparations,
       'count', mf.item_count,
       'confidence', mf.confidence) ORDER BY mf.ordinal) AS foods
    FROM meal_foods mf WHERE mf.run_id = r.run_id
) f ON TRUE;
