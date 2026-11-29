import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../js/services/backend.js', () => ({ api: vi.fn() }));
vi.mock('../../js/components/auth.js', () => ({ currentUser: vi.fn() }));

describe('medication tracker access and initialization', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    document.body.innerHTML = '<section id="pageTracker"><button id="addScheduleBtn"></button><form id="scheduleForm"></form><form id="quickLogForm"></form><input id="scheduleTimes"/><div id="scheduleList"></div></section>';
  });

  it('does not make a protected request while logged out and shows the login gate', async () => {
    const { currentUser } = await import('../../js/components/auth.js');
    const backend = await import('../../js/services/backend.js');
    currentUser.mockReturnValue(null);
    const { loadSchedules } = await import('../../js/components/medicationTracker.js');

    await loadSchedules();

    expect(backend.api).not.toHaveBeenCalled();
    expect(document.querySelector('#scheduleList').textContent).toContain('Log in to view');
    expect(document.querySelector('#addScheduleBtn').disabled).toBe(true);
  });

  it('loads schedules after login and enables schedule creation', async () => {
    const { currentUser } = await import('../../js/components/auth.js');
    const backend = await import('../../js/services/backend.js');
    currentUser.mockReturnValue({ id: 'user-1' });
    backend.api.mockResolvedValue({ schedules: [] });
    const { loadSchedules } = await import('../../js/components/medicationTracker.js');

    await loadSchedules();

    expect(backend.api).toHaveBeenCalledWith('/api/schedules', { auth: true });
    expect(document.querySelector('#addScheduleBtn').disabled).toBe(false);
    expect(document.querySelector('#scheduleList').textContent).toContain('No medication schedules yet');
  });

  it('binds tracker actions once when the user revisits the page', async () => {
    const { currentUser } = await import('../../js/components/auth.js');
    const backend = await import('../../js/services/backend.js');
    currentUser.mockReturnValue(null);
    const { initMedicationTracker } = await import('../../js/components/medicationTracker.js');
    const addButton = document.querySelector('#addScheduleBtn');
    const addListener = vi.spyOn(addButton, 'addEventListener');
    const formListener = vi.spyOn(document.querySelector('#scheduleForm'), 'addEventListener');

    initMedicationTracker();
    initMedicationTracker();

    expect(addListener.mock.calls.filter(([event]) => event === 'click')).toHaveLength(1);
    expect(formListener.mock.calls.filter(([event]) => event === 'submit')).toHaveLength(1);
    expect(backend.api).not.toHaveBeenCalled();
  });
});
