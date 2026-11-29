import * as backend from './backend.js';

export const getAnalytics = (event = 'view') => backend.api(`/api/admin/analytics?event=${encodeURIComponent(event)}`);
export const getUserAnalytics = () => backend.api('/api/admin/analytics/users');
export const getADRAnalytics = () => backend.api('/api/admin/analytics/adr');
export const getSearchAnalytics = () => backend.api('/api/admin/analytics/searches');
export const getChatAnalytics = () => backend.api('/api/admin/analytics/chat');
export const getAdherenceAnalytics = () => backend.api('/api/admin/analytics/adherence');
export const logAnalyticsExport = () => backend.api('/api/admin/analytics/export', { method: 'POST' });
export const recordMedicineSearch = (medicine) => backend.api('/api/analytics/medicine-search', {
  method: 'POST',
  body: { medicine },
  auth: false,
});
