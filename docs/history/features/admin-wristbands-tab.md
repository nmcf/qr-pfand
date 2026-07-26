# Admin — Wristbands Tab

**Source:** `ui-admin.md §2`  
**Status:** ✅ Implemented

Paginated wristbands-management view replacing the standalone "Generate Codes" tab. Searchable table listing every wristband with live balances, plus bulk-generation tool in a collapsible section.

## Backend

- **Route:** `GET /events/:id/wristbands` with page/pageSize/search query params
- **Service:** `EventService.getEventWristbands()` — exact UUID match only; non-UUID search returns empty
- **Schema:** `WristbandQuerySchema` in `events.schema.ts`

## Frontend

- **Component:** `WristbandsTab.tsx` — searchable table + collapsible generation form
- **API:** `fetchEventWristbands()` in `events.ts`
- **Types:** `WristbandRow`, `PaginatedWristbands`

## Key Decisions

- Same UUID constraint as transactions — only full 36-char UUIDs work for search
- Generation form lives inside the component as a `<details>` disclosure
- On generation success, table auto-refetches to show new rows
- Dual-state debounce for search (same pattern as TransactionsTab)
