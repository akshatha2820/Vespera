# DEVELOPMENT_RULES.md

- **Language:** Pure JavaScript (`.js`/`.jsx`), React 19, Vite, Tailwind CSS. No TypeScript unless explicitly approved.
- **Visual System:** Warm Ivory (`#FBF7F1`), Secondary Ivory (`#F4EADF`), Champagne (`#E8D6C1`), Sand (`#D8BEA2`), Taupe (`#A58B73`), Muted Gold (`#B58A4A`), Espresso (`#493326` / `#241710`), Ink (`#211812`); Cormorant Garamond + Manrope; zero hardcoded hex literals in UI/pages (enforced by ESLint).
- **Security:** Never expose `service_role` keys or DB passwords; enforce RBAC in PostgreSQL RLS + `SECURITY DEFINER` RPCs; never allow public admin registration; never record secrets/OTPs/passwords in `activity_logs`.
- **Data Integrity:** Keep historical snapshots on orders, order items, addresses, stock receipts, and issued invoices; never seed fake fragrances, orders, customers, suppliers, or GST rates.
- **SQL Rule:** Maintain a single consolidated `database/database_setup.sql`; never execute SQL directly against the owner's Supabase project.
