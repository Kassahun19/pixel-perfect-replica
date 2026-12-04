<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules
- Site-wide motion is progressive enhancement in SiteMotion and shared CSS; content stays visible, routes are never remounted for animation, and reduced-motion/print modes disable movement.
- Google sign-in uses Supabase Auth and a public same-origin callback before dashboard navigation; external provider credentials are configured in Supabase, not browser code.
- Homepage statistics use a server-only aggregate RPC; never expose private rows or fabricate counts/ratings when data is unavailable.
- Dashboard tables and repeated card lists use shared Table/ReviewList review controls; pre-paginated lists opt out and use Pager with a selectable row limit to avoid double pagination.
- Course ratings are caller-owned, one per enrolled user/course, validated in both the server function and database; homepage averages come only from persisted ratings for published courses.
- Payment receipts live in the private `payment-receipts` bucket under `<uploader id>/...`; `payments.receipt_path` stores the path and staff view it via short-lived signed URLs — keeps receipts private to the payer and Owner/Admin.
- Payment accounts, the online pay link and receipt limits live only in `src/lib/payment-info.ts` — one place to update when the owner changes them.
- Lesson videos render through `VideoPlayer` (direct files or YouTube embeds, with a bundled fallback clip) — so any video link format plays in-site.
