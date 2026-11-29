import * as backend from './backend.js';

export async function saveChatRecord(record) {
  return backend.api('/api/chat/history', { method: 'POST', body: record });
}

export async function loadChatHistory() {
  return backend.api('/api/chat/history');
}

export async function clearCloudChatHistory() {
  return backend.api('/api/chat/history', { method: 'DELETE' });
}
