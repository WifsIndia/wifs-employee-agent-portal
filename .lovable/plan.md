# WiFS ONE visual redesign

## Scope
Change presentation only. Keep all existing wording and meaning, features, permissions, data, and page logic unchanged.

## Plan
- Refresh the shared theme in `src/styles.css`: light-first colors, one sans-serif family, consistent corner radius, shadows, spacing, and restrained color roles. Use orange from the available WiFS mark only for the brand, primary buttons, and active menu item. Use blue for Leads, teal for Customers, green for Targets, purple for Tasks, and indigo for Attendance/people, consistently across matching menus, page headers, and cards. Reserve amber for warnings and red for errors.
- Use the supplied WiFS mark in the sidebar and login, retain a dark navy sidebar with clear active navigation, and make the signed-in header show the user greeting and current date.
- Update shared dashboard cards, page headings, buttons, form controls, tables, badges, empty states, loading placeholders, and target progress bars so existing pages inherit one polished visual style. Give lead stages and common statuses consistent, readable badges.
- Restyle the public landing and sign-in pages with the same brand system, without changing their text or sign-in behavior.
- Check the shared layouts and representative screens at desktop and phone widths for contrast, clipping, and horizontal overflow; leave all data and access rules untouched.

## Technical details
- Keep colors and design values in semantic CSS theme tokens and shared UI styles; avoid page-specific color values and strong gradients.
- Reuse the current responsive layouts and existing UI components; change only visual classes/variants and the requested greeting/date display.
- No database, permission, content, or workflow changes.
