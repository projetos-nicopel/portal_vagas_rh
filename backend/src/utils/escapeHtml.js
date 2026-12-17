// Escapa texto para uso seguro dentro de HTML (e-mails, páginas geradas no servidor).
const MAP = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => MAP[c]);
