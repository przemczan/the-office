-- A Stage's Budget counts only the Stage's own tokens (spec §2.3.1, "A Stage's Budget"), so the
-- built-in numbers that were sums over the Stages before become each Stage's own amount. Only the
-- library's built-in Pipelines and Stage templates change, and only where a Stage still holds the
-- old built-in number; Project Pipelines, the user's own Pipelines and Tasks' Stages are left alone.
UPDATE "pipelines"
SET "stages" = (
  SELECT coalesce(jsonb_agg(
    CASE WHEN "own"."budget" IS NULL THEN "stage"
      ELSE jsonb_set("stage", '{budget}', to_jsonb("own"."budget")) END
    ORDER BY "position"), '[]'::jsonb)
  FROM jsonb_array_elements("pipelines"."stages") WITH ORDINALITY AS "stages"("stage", "position")
  LEFT JOIN (VALUES
    ('full', 'review-and-fix', 370000, 120000),
    ('full', 'office:resolve', 620000, 250000),
    ('quick-fix', 'office:resolve', 450000, 250000),
    ('document', 'review-and-fix', 120000, 40000),
    ('onboard', 'office:resolve', 400000, 250000),
    ('set-up-run-environment', 'office:resolve', 400000, 250000)
  ) AS "own"("pipeline_id", "key", "old_budget", "budget")
    ON "own"."pipeline_id" = "pipelines"."id"
    AND "own"."key" = "stage" ->> 'key'
    AND to_jsonb("own"."old_budget") = "stage" -> 'budget'
)
WHERE "id" IN ('full', 'quick-fix', 'document', 'onboard', 'set-up-run-environment');
--> statement-breakpoint
UPDATE "stage_templates"
SET "stage" = jsonb_set("stage", '{budget}', to_jsonb("own"."budget"))
FROM (VALUES
  ('review-and-fix', 370000, 120000),
  ('resolve', 620000, 250000)
) AS "own"("id", "old_budget", "budget")
WHERE "stage_templates"."id" = "own"."id"
  AND "stage_templates"."stage" -> 'budget' = to_jsonb("own"."old_budget");
