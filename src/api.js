const BASE = import.meta.env.VITE_API_URL || 'https://logistics-crm-backend.onrender.com/api';
const ROOT = BASE.replace('/api', '');

// Wake up Render on app start (free tier sleeps after 15 min)
export async function pingServer() {
  try {
    await fetch(ROOT + '/health');
  } catch (_) {}
}

let token = localStorage.getItem('crm_token') || '';

export function setToken(t) {
  token = t;
  localStorage.setItem('crm_token', t);
}

export function getToken() { return token; }

// AuthProvider registers itself here so a 401 anywhere can force a
// sign-out. A stale/expired token used to just fail every request forever
// with no visible error and no way back to the login screen short of
// manually clearing localStorage — this is what that looked like on
// mobile: an authenticated-looking shell that never loads any data.
let onUnauthorized = null;
export function setUnauthorizedHandler(fn) { onUnauthorized = fn; }

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function req(path, options = {}, retries = 2) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(BASE + path, {
        ...options,
        // A hung request (slow backend, dead connection) would otherwise
        // wait forever — fetch has no default timeout of its own — and a
        // page like the manager dashboard would spin indefinitely instead
        // of ever reaching the retry/error path below.
        signal: AbortSignal.timeout(25000),
        headers: {
          ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
          'Authorization': token ? `Bearer ${token}` : '',
          ...options.headers,
        },
      });
      if (res.status === 401) {
        onUnauthorized?.();
        throw Object.assign(new Error('Сессия истекла — войдите заново'), { status: 401 });
      }
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    } catch (e) {
      // Retrying a rejected token just repeats the same 401 three times —
      // bail immediately once onUnauthorized has already fired.
      if (attempt < retries && e.message !== 'Сессия истекла — войдите заново') {
        await sleep(2000 * (attempt + 1));
      } else {
        if (e.name === 'TimeoutError') throw Object.assign(new Error('Сервер не отвечает — превышено время ожидания'), { name: e.name });
        throw e;
      }
    }
  }
}

// Auth
export const login = (login, password) => req('/auth/login', { method: 'POST', body: JSON.stringify({ login, password }) }, 0);

// Dashboard
export const getDashboard = (period) => req(`/dashboard?period=${period || 'month'}`);
export const getGoals = (month) => req(`/goals?month=${month}`);
export const saveGoals = (payload) => req('/goals', { method: 'POST', body: JSON.stringify(payload) });

// Orders
export const getOrders = (params = {}) => req('/orders?' + new URLSearchParams(params));
export const getOrder = (id) => req(`/orders/${id}`);
export const createOrder = (data) => req('/orders', { method: 'POST', body: JSON.stringify(data) });
export const updateOrder = (id, data) => req(`/orders/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const deleteOrder = (id) => req(`/orders/${id}`, { method: 'DELETE' });

// Clients
export const getClients = (search) => req('/clients' + (search ? `?search=${search}` : ''));
export const getClient = (id) => req(`/clients/${id}`);
export const createClient = (data) => req('/clients', { method: 'POST', body: JSON.stringify(data) });
export const updateClient = (id, data) => req(`/clients/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const deleteClient = (id) => req(`/clients/${id}`, { method: 'DELETE' });

// Carriers
export const getCarriers = (search) => req('/carriers' + (search ? `?search=${search}` : ''));
export const getCarrierRouteActivity = () => req('/carriers/route-activity');
export const getCarrier = (id) => req(`/carriers/${id}`);
export const createCarrier = (data) => req('/carriers', { method: 'POST', body: JSON.stringify(data) });
export const updateCarrier = (id, data) => req(`/carriers/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const deleteCarrier = (id) => req(`/carriers/${id}`, { method: 'DELETE' });

// Tasks
// status defaults to 'pending' on the backend now — pass 'all' for the
// "Завершённые" tab, or an explicit status ('done'/'pending').
export const getTasks = (status) => req('/tasks' + (status ? `?status=${status}` : ''));
export const createTask = (data) => req('/tasks', { method: 'POST', body: JSON.stringify(data) });
export const updateTask = (id, data) => req(`/tasks/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const deleteTask = (id) => req(`/tasks/${id}`, { method: 'DELETE' });
export const assignTask = (id, userId) => req(`/tasks/${id}/assign`, { method: 'POST', body: JSON.stringify({ user_id: userId }) });

// Leads
export const getLeads = (params = {}) => req('/leads?' + new URLSearchParams(params));
export const getLead = (id) => req(`/leads/${id}`);
export const createLead = (data) => req('/leads', { method: 'POST', body: JSON.stringify(data) });
export const updateLead = (id, data) => req(`/leads/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const deleteLead = (id) => req(`/leads/${id}`, { method: 'DELETE' });
// похожие записи по телефону, названию, УНП; kind — 'leads' | 'carriers'
export const findDuplicates = (kind, fields) => req(`/${kind}/duplicates?` + new URLSearchParams(fields));
export const lookupCompany = async (query) => {
  try {
    const localRes = await fetch('/api/lookup/company?' + new URLSearchParams({ query }));
    if (localRes.ok) return await localRes.json();
  } catch (_) {}
  return req('/lookup/company?' + new URLSearchParams({ query }));
};
// limit 500: сервер по умолчанию отдаёт 50 — очередь «кончалась», а счётчики упирались в 50
export const getCallQueue = (industry, limit = 500) =>
  req(`/leads/queue?limit=${limit}` + (industry ? `&industry=${encodeURIComponent(industry)}` : ''));
export const logCall = (leadId, data) =>
  req(`/leads/${leadId}/call`, { method: 'POST', body: JSON.stringify(data) });
export const getCallHistory = (leadId) => req(`/leads/${leadId}/calls`);
export const convertLead = (leadId) => req(`/leads/${leadId}/convert`, { method: 'POST' });
export const getIndustries = () => req('/leads/industries');
export const getScripts = () => req('/leads/scripts');
export const saveScripts = (scripts) =>
  req('/leads/scripts', { method: 'PUT', body: JSON.stringify({ scripts }) });
export const getLeadsAnalytics = (period) => req(`/leads/analytics?period=${period || 'month'}`);
export const getLeadPriorities = (industry) =>
  req('/leads/priorities' + (industry ? '?' + new URLSearchParams({ industry }) : ''));
export const saveLeadQualification = (id, data) =>
  req(`/leads/${encodeURIComponent(id)}/qualification`, { method: 'PUT', body: JSON.stringify(data) });
export const getLeadPaidConversion = (period) => req('/leads/paid-conversion?' + new URLSearchParams({ period }));
export const getLeadReactivation = () => req('/leads/reactivation');
export const completeLeadReactivation = (id) =>
  req(`/leads/reactivation/${encodeURIComponent(id)}/complete`, { method: 'POST' });
export const claimLead = (id) => req(`/leads/${id}/claim`, { method: 'POST' });

// Finance
export const getPaymentsIn = (params = {}) => req('/payments/in?' + new URLSearchParams(params));
export const getPaymentsOut = (params = {}) => req('/payments/out?' + new URLSearchParams(params));
export const createPaymentIn = (data) => req('/payments/in', { method: 'POST', body: JSON.stringify(data) });
export const createPaymentOut = (data) => req('/payments/out', { method: 'POST', body: JSON.stringify(data) });
export const deletePaymentIn = (id) => req(`/payments/in/${id}`, { method: 'DELETE' });
export const deletePaymentOut = (id) => req(`/payments/out/${id}`, { method: 'DELETE' });

// Reconciliation
export const previewReconciliation = (data) => req('/reconciliation/preview', { method: 'POST', body: JSON.stringify(data) }, 0);
export const generateReconciliation = (data) => req('/reconciliation/generate', { method: 'POST', body: JSON.stringify(data) }, 0);
export const getReconciliationHistory = (params = {}) => req('/reconciliation/history?' + new URLSearchParams(params));

// Client PP ledger — persistent payment list feeding the reconciliation act
export const getClientPPLedger = (clientId) => req(`/client_pp_ledger/${clientId}`);
export const addClientPPEntry = (clientId, data) => req(`/client_pp_ledger/${clientId}`, { method: 'POST', body: JSON.stringify(data) });
export const deleteClientPPEntry = (clientId, entryId) => req(`/client_pp_ledger/${clientId}/${entryId}`, { method: 'DELETE' });

// Carrier PP ledger — same, mirrored for carriers
export const getCarrierPPLedger = (carrierId) => req(`/carrier_pp_ledger/${carrierId}`);
export const addCarrierPPEntry = (carrierId, data) => req(`/carrier_pp_ledger/${carrierId}`, { method: 'POST', body: JSON.stringify(data) });
export const deleteCarrierPPEntry = (carrierId, entryId) => req(`/carrier_pp_ledger/${carrierId}/${entryId}`, { method: 'DELETE' });

// Document generation — endpoint: POST /orders/{id}/docs/{kind}?regenerate=true
export const generateClientDoc  = (orderId, regen = true) => req(`/orders/${orderId}/docs/client?regenerate=${regen}`,  { method: 'POST' });
export const generateCarrierDoc = (orderId, regen = true) => req(`/orders/${orderId}/docs/carrier?regenerate=${regen}`, { method: 'POST' });
export const generateAct        = (orderId, regen = true) => req(`/orders/${orderId}/docs/act?regenerate=${regen}`,     { method: 'POST' });
export const generateAllActs = (clientId) => req(`/clients/${clientId}/generate_acts`, { method: 'POST' });

// Google OAuth — re-authorize when the stored refresh token expires/revokes
export const getGoogleAuthUrl = () => req('/auth/google/start');

// Google Tasks
export const createGoogleTask = (data) => req('/google/tasks', { method: 'POST', body: JSON.stringify(data) });

// Google Calendar
export const createCalendarEvent = (data) => req('/google/calendar/event', { method: 'POST', body: JSON.stringify(data) });

// Google Sheets sync
export const syncToSheets = () => req('/sheets/sync', { method: 'POST' });

// Google Sheets import (Sheets -> CRM, director-only, preview-before-apply)
export const getImportPreview = () => req('/sync/import_preview');
export const applyImportFromSheets = () => req('/sync/import_from_sheets', { method: 'POST' });

// Trash
export const getTrash = () => req('/trash');
export const restoreTrash = (collection, itemId) => req(`/trash/restore/${collection}/${itemId}`, { method: 'POST' });
export const purgeTrash = () => req('/trash/purge', { method: 'POST' });

// Duplicate order
export const duplicateOrder = (orderId) => req(`/orders/${orderId}/duplicate`, { method: 'POST' });
export const syncOrderDocUrls = (orderId) => req(`/orders/${orderId}/sync_doc_urls`, { method: 'POST' });

// Mark order payment (side: 'client' | 'carrier')
// retries=0: this POST isn't idempotent (mark_payment also writes a KUDiR
// entry), so a transient failure must not be silently retried — that risks
// duplicate entries. The caller sees the failure and can retry deliberately.
export const markPayment = (orderId, side, data) =>
  req(`/orders/${orderId}/mark_payment?side=${side}`, { method: 'POST', body: JSON.stringify(data) }, 0);

// Partial payments (multiple PPs per order side, must sum to the order's rate)
// retries=0: same non-idempotency reasoning as markPayment above — each call
// also writes a KUDiR row, so a retried POST could double it.
export const addPayment = (orderId, side, data) =>
  req(`/orders/${orderId}/payments/${side}`, { method: 'POST', body: JSON.stringify(data) }, 0);
export const deletePayment = (orderId, side, paymentId) =>
  req(`/orders/${orderId}/payments/${side}/${paymentId}`, { method: 'DELETE' }, 0);
// Возврат оплаты стороны из серверного снимка payment_undo (после случайного
// снятия отметки) — восстанавливает ПП, даты и флаг «оплачено».
export const restorePayment = (orderId, side) =>
  req(`/orders/${orderId}/payments/${side}/restore`, { method: 'POST' }, 0);

// Global search (Cmd+K)
export const globalSearch = (q) => req(`/search?q=${encodeURIComponent(q)}`);

// Order change history
export const getOrderHistory = (orderId) => req(`/orders/${orderId}/logs`);

// Restore a soft-deleted order (wraps the existing trash-restore endpoint)
export const restoreOrder = (id) => restoreTrash('orders', id);

// Backups (admin-only on the backend)
export const getBackups = () => req('/backup/list');
export const createBackupNow = () => req('/backup/create', { method: 'POST' });
export const restoreBackup = (id, confirmWord) =>
  req(`/backup/restore/${id}`, { method: 'POST', body: JSON.stringify({ confirm_word: confirmWord }) });

// Calls heatmap drill-down
export const getCallsByDay = (date) => req(`/leads/calls_by_day?date=${date}`);

// Admin — manager accounts (backed by the existing /users CRUD, role-scoped)
export const createManager = (data) => req('/users', { method: 'POST', body: JSON.stringify({ ...data, role: 'manager' }) });
export const getManagers = () => req('/users?role=manager');
export const getAllUsers = () => req('/users');
export const updateManager = (id, data) => req(`/users/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const deleteManager = (id) => req(`/users/${id}`, { method: 'DELETE' });

// Admin — sessions
export const getSessions = () => req('/admin/sessions');
export const forceLogoutSession = (id) => req(`/admin/sessions/${id}/logout`, { method: 'POST' });

// Admin — manager stats
export const getManagerStats = (period) => req(`/admin/manager_stats?period=${period || 'today'}`);
export const getLeaderboard = (period) => req(`/leads/leaderboard?period=${period || 'today'}`);
export const getMyDashboard = () => req('/leads/my_dashboard');
export const getManagerStatsDetail = (id, period) => req(`/admin/manager_stats/${id}?period=${period || 'week'}`);

// Admin — notifications
export const getNotifications = () => req('/notifications');
export const markNotificationRead = (id) => req(`/notifications/${id}/read`, { method: 'POST' });

// Reports — daily/weekly/monthly digests (director-only hidden page)
export const getReports = (period) => req('/reports' + (period ? `?period=${period}` : ''));
export const runReport = (period) => req(`/reports/run?period=${period || 'daily'}`, { method: 'POST' });
export const runMorningBriefing = () => req('/reports/morning', { method: 'POST' });
export const runTaskReminders = () => req('/tasks/run_reminders', { method: 'POST' });

// Bot private mode — when on, the bot only messages the listed chat_ids
export const getBotPrivate = () => req('/bot/private');
export const setBotPrivate = (chatIds) => req('/bot/private', { method: 'POST', body: JSON.stringify({ chat_ids: chatIds }) });

// А2 Инфо СРМ — Telegram bot subscription (per-user chat_id)
export const subscribeBot = (chatId) => req('/bot/subscribe', { method: 'POST', body: JSON.stringify({ chat_id: chatId }) });
export const getBotSubscription = () => req('/bot/subscription');

// KUDiR — journal of income/transit rows created on payment mark (director-only)
export const getMissingPP = () => req('/kudir/missing_pp');
export const getKudirEntries = (dateFrom, dateTo) =>
  req(`/kudir/entries?date_from=${dateFrom || ''}&date_to=${dateTo || ''}`);
export const updateKudirEntry = (id, data) => req(`/kudir/entries/${id}`, { method: 'PATCH', body: JSON.stringify(data) });
export const unlockKudirEntry = (id) => req(`/kudir/entries/${id}/unlock`, { method: 'POST' });
export const resyncKudir = () => req('/kudir/resync', { method: 'POST' });
export const resyncKudirStatus = () => req('/kudir/resync/status');
export const resyncKudirCancel = () => req('/kudir/resync/cancel', { method: 'POST' });
export async function downloadKudir(year, quarter) {
  const params = new URLSearchParams({ year })
  if (quarter) params.set('quarter', quarter)
  const res = await fetch(BASE + '/kudir/export?' + params, {
    headers: { Authorization: 'Bearer ' + token },
    cache: 'no-store',
  })
  if (res.status === 401) {
    onUnauthorized?.()
    throw new Error('Войдите в CRM заново')
  }
  if (!res.ok) {
    const error = await res.json().catch(() => null)
    throw new Error(typeof error?.detail === 'string' ? error.detail : 'Ошибка выгрузки КУДиР (' + res.status + ')')
  }
  const file = await res.blob()
  if (await file.slice(0, 2).text() !== 'PK') throw new Error('Сервер не вернул файл Excel')
  const link = document.createElement('a')
  link.download = 'Книга учёта — ' + year + (quarter ? ' кв.' + quarter : ' год') + '.xlsx'
  link.href = URL.createObjectURL(file)
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 60000)
}

// ── Свой автопарк (fleet) — параллельный раздел, свои коллекции fleet_* ──
export const getFleetDashboard = (month) => req('/fleet/dashboard' + (month ? `?month=${month}` : ''));
export const getFleetTrips = () => req('/fleet/trips');
export const createFleetTrip = (data) => req('/fleet/trips', { method: 'POST', body: JSON.stringify(data) });
export const getFleetTrip = (id) => req(`/fleet/trips/${id}`);
export const updateFleetTrip = (id, data) => req(`/fleet/trips/${id}`, { method: 'PATCH', body: JSON.stringify(data) });
export const deleteFleetTrip = (id) => req(`/fleet/trips/${id}`, { method: 'DELETE' });

export const createFleetOrder = (tripId, data) => req(`/fleet/trips/${tripId}/orders`, { method: 'POST', body: JSON.stringify(data) });
export const getFleetOrder = (id) => req(`/fleet/orders/${id}`);
export const updateFleetOrder = (id, data) => req(`/fleet/orders/${id}`, { method: 'PATCH', body: JSON.stringify(data) });
export const deleteFleetOrder = (id) => req(`/fleet/orders/${id}`, { method: 'DELETE' });
export const generateFleetDoc = (id, kind) => req(`/fleet/orders/${id}/generate_doc?kind=${kind}`, { method: 'POST' });

export const getFleetClients = () => req('/fleet/clients');
export const getFleetClient = (id) => req(`/fleet/clients/${id}`);
export const getFleetClientOrders = (id) => req(`/fleet/clients/${id}/orders`);
export const createFleetClient = (data) => req('/fleet/clients', { method: 'POST', body: JSON.stringify(data) });
export const updateFleetClient = (id, data) => req(`/fleet/clients/${id}`, { method: 'PATCH', body: JSON.stringify(data) });
export const deleteFleetClient = (id) => req(`/fleet/clients/${id}`, { method: 'DELETE' });

export const getFleetVehicles = () => req('/fleet/vehicles');
export const createFleetVehicle = (data) => req('/fleet/vehicles', { method: 'POST', body: JSON.stringify(data) });
export const updateFleetVehicle = (id, data) => req(`/fleet/vehicles/${id}`, { method: 'PATCH', body: JSON.stringify(data) });
export const deleteFleetVehicle = (id) => req(`/fleet/vehicles/${id}`, { method: 'DELETE' });

export const getFleetDrivers = () => req('/fleet/drivers');
export const createFleetDriver = (data) => req('/fleet/drivers', { method: 'POST', body: JSON.stringify(data) });
export const updateFleetDriver = (id, data) => req(`/fleet/drivers/${id}`, { method: 'PATCH', body: JSON.stringify(data) });
export const deleteFleetDriver = (id) => req(`/fleet/drivers/${id}`, { method: 'DELETE' });

// ── Финансы автопарка ──
export const addFleetOrderPayment = (orderId, data) => req(`/fleet/orders/${orderId}/payments`, { method: 'POST', body: JSON.stringify(data) });
export const deleteFleetOrderPayment = (orderId, payId) => req(`/fleet/orders/${orderId}/payments/${payId}`, { method: 'DELETE' });
export const addFleetDriverPayout = (tripId, data) => req(`/fleet/trips/${tripId}/driver_payout`, { method: 'POST', body: JSON.stringify(data) });
export const deleteFleetDriverPayout = (tripId, payoutId) => req(`/fleet/trips/${tripId}/driver_payout/${payoutId}`, { method: 'DELETE' });

// ── Мелочи автопарка ──
export const duplicateFleetTrip = (id) => req(`/fleet/trips/${id}/duplicate`, { method: 'POST' });
export const duplicateFleetOrder = (id) => req(`/fleet/orders/${id}/duplicate`, { method: 'POST' });
export const addFleetComment = (entity, id, text) => req(`/fleet/${entity}/${id}/comments`, { method: 'POST', body: JSON.stringify({ text }) });
export const deleteFleetComment = (entity, id, commentId) => req(`/fleet/${entity}/${id}/comments/${commentId}`, { method: 'DELETE' });
export const fleetExportUrl = (month) => `${BASE}/fleet/export${month ? `?month=${month}&` : '?'}token=${encodeURIComponent(token)}`;

// ── Аналитика / акт сверки автопарка ──
export const getFleetAnalytics = (params = {}) => req('/fleet/analytics?' + new URLSearchParams(params));
// ── Цели автопарка (вкладка «План») ──
export const getFleetGoals = (year) => req(`/fleet/goals?year=${year}`);
export const saveFleetGoals = (payload) => req('/fleet/goals', { method: 'POST', body: JSON.stringify(payload) });
export const getFleetReconciliation = (clientId, params = {}) => req(`/fleet/clients/${clientId}/reconciliation?` + new URLSearchParams(params));

// ── Telegram-сводка автопарка ──
export const previewFleetBriefing = () => req('/fleet/briefing/preview');
export const sendFleetBriefing = () => req('/fleet/briefing', { method: 'POST' });

// Рассылка (backend/mailing.py). campaignId — направление; пусто = все направления
const cq = (campaignId) => (campaignId ? `campaign_id=${encodeURIComponent(campaignId)}` : '');
export const getMailingState = (campaignId = '') => req('/mailing/state?' + cq(campaignId));
export const startMailing = (campaignId = '') => req('/mailing/start?' + cq(campaignId), { method: 'POST' });
export const stopMailing = (campaignId = '') => req('/mailing/stop?' + cq(campaignId), { method: 'POST' });
export const checkMailingInbox = () => req('/mailing/check-inbox', { method: 'POST' }, 0);
export const getMailingContacts = (q = '', status = '', group = '', campaignId = '') =>
  req('/mailing/contacts?' + new URLSearchParams({ q, status, group, campaign_id: campaignId || '' }));
export const addMailingContact = (data) => req('/mailing/contacts', { method: 'POST', body: JSON.stringify(data) });
export const updateMailingContact = (id, data) => req(`/mailing/contacts/${id}`, { method: 'PATCH', body: JSON.stringify(data) });
export const deleteMailingContact = (id) => req(`/mailing/contacts/${id}`, { method: 'DELETE' });
export const getMailingReplies = (onlyNew = false, campaignId = '') => req(`/mailing/replies?only_new=${onlyNew}&` + cq(campaignId));
export const resolveMailingReply = (id, status) => req(`/mailing/contacts/${id}/resolve`, { method: 'POST', body: JSON.stringify({ status }) });
export const markMailingRepliesSeen = (ids) => req('/mailing/replies/seen', { method: 'POST', body: JSON.stringify({ ids }) });
export const previewMailing = (data) => req('/mailing/preview', { method: 'POST', body: JSON.stringify(data) });
// Переписка с контактом (вкладка «Почта»)
export const getMailThread = (id) => req(`/mailing/contacts/${id}/thread`, {}, 0);
export const replyMail = (id, text) => req(`/mailing/contacts/${id}/reply`, { method: 'POST', body: JSON.stringify({ text }) }, 0);
export async function downloadMailAttachment(id, msg, index, name) {
  const res = await fetch(BASE + `/mailing/contacts/${id}/attachment?` + new URLSearchParams({ msg, index }), {
    headers: { 'Authorization': token ? `Bearer ${token}` : '' },
  });
  if (res.status === 401) { onUnauthorized?.(); throw new Error('Сессия истекла — войдите заново'); }
  if (!res.ok) throw new Error(await res.text());
  const url = URL.createObjectURL(await res.blob());
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
// «Чаты» — вся переписка выбранного ящика Gmail, как в мессенджере
export const getChats = (mailboxId, q = '', page = '', folder = 'all') => req('/mailing/chats?' + new URLSearchParams({ mailbox_id: mailboxId, q, page, folder }), {}, 0);
export const getChat = (mailboxId, id) => req(`/mailing/chats/${id}?` + new URLSearchParams({ mailbox_id: mailboxId }), {}, 0);
export const replyChat = (mailboxId, id, text) => req(`/mailing/chats/${id}/reply`, { method: 'POST', body: JSON.stringify({ mailbox_id: mailboxId, text }) }, 0);
export const draftChat = (mailboxId, id) => req(`/mailing/chats/${id}/draft`, { method: 'POST', body: JSON.stringify({ mailbox_id: mailboxId }) }, 0);
export const newChat = (data) => req('/mailing/chats/new', { method: 'POST', body: JSON.stringify(data) }, 0);
export async function downloadChatAttachment(mailboxId, msg, index, name) {
  const res = await fetch(BASE + '/mailing/chats/attachment?' + new URLSearchParams({ mailbox_id: mailboxId, msg, index }), {
    headers: { 'Authorization': token ? `Bearer ${token}` : '' },
  });
  if (res.status === 401) { onUnauthorized?.(); throw new Error('Сессия истекла — войдите заново'); }
  if (!res.ok) throw new Error(await res.text());
  const url = URL.createObjectURL(await res.blob());
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
// направления
export const getMailingCampaigns = () => req('/mailing/campaigns');
export const createMailingCampaign = (data) => req('/mailing/campaigns', { method: 'POST', body: JSON.stringify(data) });
export const updateMailingCampaign = (id, data) => req(`/mailing/campaigns/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const deleteMailingCampaign = (id) => req(`/mailing/campaigns/${id}`, { method: 'DELETE' });
// почтовые ящики (у каждого свой Gmail, подпись, лимит и разгон)
export const getMailboxes = () => req('/mailing/mailboxes');
export const createMailbox = (data = {}) => req('/mailing/mailboxes', { method: 'POST', body: JSON.stringify(data) });
export const saveMailbox = (id, data) => req(`/mailing/mailboxes/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const deleteMailbox = (id) => req(`/mailing/mailboxes/${id}`, { method: 'DELETE' });
export const testMailboxConnection = (id) => req(`/mailing/mailboxes/${id}/test-connection`, { method: 'POST' }, 0);
export const sendMailboxTestEmail = (id, to) => req(`/mailing/mailboxes/${id}/test-email`, { method: 'POST', body: JSON.stringify({ to }) }, 0);
export const startMailboxGoogle = (id) => req(`/mailing/mailboxes/${id}/google/start`);
export const disconnectMailboxGoogle = (id) => req(`/mailing/mailboxes/${id}/google`, { method: 'DELETE' });
// поставщики (ответы направлений «закупка»)
export const getSuppliers = (params = {}) => req('/mailing/suppliers?' + new URLSearchParams(params));
export const updateSupplier = (id, data) => req(`/mailing/suppliers/${id}`, { method: 'PATCH', body: JSON.stringify(data) });
export const deleteSupplier = (id) => req(`/mailing/suppliers/${id}`, { method: 'DELETE' });
// multipart — без JSON Content-Type, браузер сам выставит boundary
export async function importMailingContacts(file, campaignId = '') {
  const fd = new FormData();
  fd.append('file', file);
  const res = await fetch(BASE + '/mailing/contacts/import?' + cq(campaignId), {
    method: 'POST', body: fd,
    headers: { 'Authorization': token ? `Bearer ${token}` : '' },
  });
  if (res.status === 401) { onUnauthorized?.(); throw new Error('Сессия истекла — войдите заново'); }
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

// «Борта в управлении» — диспетчеризация чужих фур под комиссию
export const getManagedDashboard = (month = '') => req('/managed/dashboard' + (month ? `?month=${encodeURIComponent(month)}` : ''));
export const getManagedTrips = () => req('/managed/trips');
export const createManagedTrip = (data) => req('/managed/trips', { method: 'POST', body: JSON.stringify(data) });
export const getManagedTrip = (id) => req(`/managed/trips/${id}`);
export const updateManagedTrip = (id, data) => req(`/managed/trips/${id}`, { method: 'PATCH', body: JSON.stringify(data) });
export const deleteManagedTrip = (id) => req(`/managed/trips/${id}`, { method: 'DELETE' });
function managedOrderBody(data, file) {
  if (!file) return JSON.stringify(data);
  const body = new FormData();
  body.append('data', JSON.stringify(data));
  body.append('file', file);
  return body;
}

export const createManagedOrder = (tripId, data, file) =>
  req(`/managed/trips/${tripId}/orders`, { method: 'POST', body: managedOrderBody(data, file) }, 0);
export const getManagedOrder = (id) => req(`/managed/orders/${id}`);
export const updateManagedOrder = (id, data, file) =>
  req(`/managed/orders/${id}`, { method: 'PATCH', body: managedOrderBody(data, file) }, 0);

export async function getManagedOrderFile(id, name) {
  const res = await fetch(BASE + `/managed/orders/${encodeURIComponent(id)}/file`, {
    headers: { Authorization: token ? `Bearer ${token}` : '' },
    signal: AbortSignal.timeout(25000),
  });
  if (res.status === 401) onUnauthorized?.();
  if (!res.ok) throw new Error('Не удалось скачать файл заявки');
  const blob = await res.blob();
  return new File([blob], name, { type: blob.type });
}

export async function downloadManagedOrderFile(id, name) {
  const url = URL.createObjectURL(await getManagedOrderFile(id, name));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const deleteManagedOrder = (id) => req(`/managed/orders/${id}`, { method: 'DELETE' });

export const addManagedCommissionReceipt = (orderId, data) =>
  req(`/managed/orders/${encodeURIComponent(orderId)}/commission-receipts`, {
    method: 'POST', body: JSON.stringify(data),
  }, 0)
export const voidManagedCommissionReceipt = (orderId, receiptId) =>
  req(`/managed/orders/${encodeURIComponent(orderId)}/commission-receipts/${encodeURIComponent(receiptId)}`, { method: 'DELETE' }, 0)

export async function clientPrintPdf(id, signal) {
  const response = await fetch(BASE + '/orders/' + encodeURIComponent(id) + '/client-print', {
    method: 'POST',
    signal,
    headers: { Authorization: token ? 'Bearer ' + token : '' },
  })
  if (response.status === 401) onUnauthorized?.()
  if (!response.ok || !response.headers.get('content-type')?.includes('application/pdf')) {
    const error = await response.json().catch(() => null)
    throw new Error(error?.detail || 'Не удалось подготовить документы для печати')
  }
  return response.blob()
}
