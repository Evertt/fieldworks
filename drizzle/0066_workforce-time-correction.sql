ALTER TABLE `workforce_time` ADD `correction_minutes` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
UPDATE workforce_time SET correction_minutes = minutes - (
  1440 + 60 * (substr("end",1,2) - substr(start,1,2)) + substr("end",4,2) - substr(start,4,2)
) % 1440 WHERE start IS NOT NULL AND "end" IS NOT NULL;
--> statement-breakpoint
UPDATE deletion_row SET "values" = json_set("values", '$.correction_minutes',
  json_extract("values",'$.minutes') - (
    1440 + 60 * (substr(json_extract("values",'$.end'),1,2) - substr(json_extract("values",'$.start'),1,2))
    + substr(json_extract("values",'$.end'),4,2) - substr(json_extract("values",'$.start'),4,2)
  ) % 1440)
WHERE table_name = 'workforce_time' AND json_extract("values",'$.start') IS NOT NULL
  AND json_extract("values",'$.end') IS NOT NULL;
