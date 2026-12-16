import * as migration_20260702_231336_initial_schema from './20260702_231336_initial_schema';
import * as migration_20260714_014601_add_wtb_schema from './20260714_014601_add_wtb_schema';
import * as migration_20260801_082303_migration_hardening from './20260801_082303_migration_hardening';
import * as migration_20260805_023748_add_pinned_until from './20260805_023748_add_pinned_until';
import * as migration_20260820_084629_add_content_type from './20260820_084629_add_content_type';
import * as migration_20260824_000000_add_exclusive_flag from './20260824_000000_add_exclusive_flag';
import * as migration_20260904_000000_dtw_dashboards_port from './20260904_000000_dtw_dashboards_port';
import * as migration_20260910_000000_add_video_support from './20260910_000000_add_video_support';
import * as migration_20260910_010000_add_video_media_credit_fields from './20260910_010000_add_video_media_credit_fields';
import * as migration_20260915_000000_add_podcast_youtube_fields from './20260915_000000_add_podcast_youtube_fields';
import * as migration_20260924_000000_add_content_engines_hub_read from './20260924_000000_add_content_engines_hub_read';
import * as migration_20260925_000000_add_content_engines_hub_write from './20260925_000000_add_content_engines_hub_write';
import * as migration_20260930_000000_add_content_engines_hub_author from './20260930_000000_add_content_engines_hub_author';
import * as migration_20261021_000000_add_podcast_series from './20261021_000000_add_podcast_series';
import * as migration_20261022_000000_add_booths_exhibition from './20261022_000000_add_booths_exhibition';
import * as migration_20261027_000000_add_amb_booth_halls from './20261027_000000_add_amb_booth_halls';
import * as migration_20261216_000000_add_apcg_featured from './20261216_000000_add_apcg_featured';

export const migrations = [
  {
    up: migration_20260702_231336_initial_schema.up,
    down: migration_20260702_231336_initial_schema.down,
    name: '20260702_231336_initial_schema',
  },
  {
    up: migration_20260714_014601_add_wtb_schema.up,
    down: migration_20260714_014601_add_wtb_schema.down,
    name: '20260714_014601_add_wtb_schema',
  },
  {
    up: migration_20260801_082303_migration_hardening.up,
    down: migration_20260801_082303_migration_hardening.down,
    name: '20260801_082303_migration_hardening',
  },
  {
    up: migration_20260805_023748_add_pinned_until.up,
    down: migration_20260805_023748_add_pinned_until.down,
    name: '20260805_023748_add_pinned_until'
  },
  {
    up: migration_20260820_084629_add_content_type.up,
    down: migration_20260820_084629_add_content_type.down,
    name: '20260820_084629_add_content_type'
  },
  {
    up: migration_20260824_000000_add_exclusive_flag.up,
    down: migration_20260824_000000_add_exclusive_flag.down,
    name: '20260824_000000_add_exclusive_flag'
  },
  {
    up: migration_20260904_000000_dtw_dashboards_port.up,
    down: migration_20260904_000000_dtw_dashboards_port.down,
    name: '20260904_000000_dtw_dashboards_port'
  },
  {
    up: migration_20260910_000000_add_video_support.up,
    down: migration_20260910_000000_add_video_support.down,
    name: '20260910_000000_add_video_support'
  },
  {
    up: migration_20260910_010000_add_video_media_credit_fields.up,
    down: migration_20260910_010000_add_video_media_credit_fields.down,
    name: '20260910_010000_add_video_media_credit_fields'
  },
  {
    up: migration_20260915_000000_add_podcast_youtube_fields.up,
    down: migration_20260915_000000_add_podcast_youtube_fields.down,
    name: '20260915_000000_add_podcast_youtube_fields'
  },
  {
    up: migration_20260924_000000_add_content_engines_hub_read.up,
    down: migration_20260924_000000_add_content_engines_hub_read.down,
    name: '20260924_000000_add_content_engines_hub_read'
  },
  {
    up: migration_20260925_000000_add_content_engines_hub_write.up,
    down: migration_20260925_000000_add_content_engines_hub_write.down,
    name: '20260925_000000_add_content_engines_hub_write'
  },
  {
    up: migration_20260930_000000_add_content_engines_hub_author.up,
    down: migration_20260930_000000_add_content_engines_hub_author.down,
    name: '20260930_000000_add_content_engines_hub_author'
  },
  {
    up: migration_20261021_000000_add_podcast_series.up,
    down: migration_20261021_000000_add_podcast_series.down,
    name: '20261021_000000_add_podcast_series'
  },
  {
    up: migration_20261022_000000_add_booths_exhibition.up,
    down: migration_20261022_000000_add_booths_exhibition.down,
    name: '20261022_000000_add_booths_exhibition'
  },
  {
    up: migration_20261027_000000_add_amb_booth_halls.up,
    down: migration_20261027_000000_add_amb_booth_halls.down,
    name: '20261027_000000_add_amb_booth_halls'
  },
  {
    up: migration_20261216_000000_add_apcg_featured.up,
    down: migration_20261216_000000_add_apcg_featured.down,
    name: '20261216_000000_add_apcg_featured'
  },
];
