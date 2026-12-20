/**
 * Switches for features that are built but not offered yet.
 *
 * WhatsApp (PRD.md §6) is hidden until Meta's access is in place (decided by
 * the user on 2026-12-19), so no screen promises something that cannot be used.
 * The webhook, the handlers, and the data stay; turning this on brings the
 * screens back.
 */
export const WHATSAPP_VISIBLE: boolean = false;
