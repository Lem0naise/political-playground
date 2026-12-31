# Event variable banks

`public/data/event_variables.json` supplies the named entities substituted into event, story and news templates (`{newspaper}`, `{organisation}`, `{region}`, etc.). It has a shared `generic` fallback and a `countrySpecific` bank for every one of the 59 bundled countries.

## Structure

Every country bank contains all 13 keys from `generic`, each with at least four non-empty, trimmed, brace-free, case-insensitively unique entries:

| Key | What it holds |
| --- | --- |
| `newspaper` | Local newspapers, broadcasters and news outlets |
| `foreign_country` | Relevant neighbouring / partner countries (actual countries, not blocs or abbreviations) |
| `organisation` | Local institutions, unions, business groups, courts, NGOs, universities, religious bodies and media |
| `social_media_platform` | Platforms actually used in that country (global plus notable local services) |
| `company` | Major locally headquartered/associated companies and brands |
| `region` | Subnational regions/states/provinces/counties; merged from curated lists and district map admin regions, excluding electoral/overseas artifacts |
| `city` | Major cities / in-universe places; all curated `places.json` cities are present exactly |
| `religious_group` | Neutral, factual religious communities and currents |
| `industry` | Major economic sectors and industries |
| `historical_figure` | Widely recognised deceased national or in-universe figures |
| `minority_group` | Factual ethnic, linguistic, regional, indigenous, immigrant and religious minority communities |
| `activist_group` | Civil-society, protest and campaign categories/groups |
| `infrastructure` | Tangible infrastructure systems, networks and landmarks |

`generic.social_media_platform` is the country-agnostic global list (`WhatsApp`, `Facebook`, `Instagram`, `X`, `TikTok`, `YouTube`, `LinkedIn`). `generic.foreign_country` lists real countries rather than blocs/duplicate aliases. Country-specific lists provide local colour; template resolution still uses the generic fallback where present.

## Validation

`scripts/validate-data.mjs` now requires:
- every generic key to be a clean list of at least four entries;
- every country bank to contain every generic key with at least four clean, unique entries;
- curated `places.json` cities and regions to exist in the corresponding country banks;
- no unknown variable keys.

## Maintenance

- Use real current names where known; keep `religious_group` and `minority_group` descriptive and non-inflammatory.
- `region` lists were merged from curated country lists plus admin regions extracted from `src/data/districts.json` where appropriate (Mexico uses state names instead of PR circumscriptions; Portugal uses district names rather than Mainland/Europe/Rest of World; USA uses states from the House layer; France excludes Français établis hors de France).
- For fictional/special entries (`SORDLAND`, `KRESIMIRIA, REPUBLIC OF`, `AIRSTRIP ONE`, `ROMAN EMPIRE 117 AD`, `SOVIET UNION 1925`, `SOVIET UNION 1991`, `YUGOSLAVIA 1990`, `EU`, `NORTH KOREA`), entries are in-universe or historically appropriate rather than modern real-world data.
- When adding a country, add all 13 keys to its bank and ensure its curated places use those cities/regions.
