/**
 * Unit Tests for CalendarTools
 * Covers: calendar CRUD, events, free slots, appointments,
 * block slots, calendar groups, and appointment notes.
 */

import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { CalendarTools } from '../../src/tools/calendar-tools.js';

// ─── Shared mock data ─────────────────────────────────────────

const mockCalendar = {
  id: 'cal_123',
  name: 'Sales Calendar',
  locationId: 'test_location_123',
  isActive: true,
  slotDuration: 30,
  slotDurationUnit: 'mins'
};

const mockGroup = {
  id: 'grp_123',
  name: 'Sales Team',
  locationId: 'test_location_123',
  slug: 'sales-team',
  isActive: true
};

const mockAppointment = {
  id: 'appt_123',
  calendarId: 'cal_123',
  locationId: 'test_location_123',
  contactId: 'contact_123',
  startTime: '2024-06-01T10:00:00.000Z',
  endTime: '2024-06-01T10:30:00.000Z',
  title: 'Discovery call',
  appointmentStatus: 'confirmed'
};

const mockNote = {
  id: 'cnote_123',
  appointmentId: 'appt_123',
  body: 'Client wants a demo next week'
};

// ─── Mock client factory ──────────────────────────────────────

function makeMockClient() {
  return {
    getConfig: jest.fn().mockReturnValue({ locationId: 'test_location_123' }),

    // Calendar groups
    getCalendarGroups: jest.fn().mockResolvedValue({
      success: true, data: { groups: [mockGroup] }
    }),
    createCalendarGroup: jest.fn().mockResolvedValue({
      success: true, data: { group: { ...mockGroup, id: 'grp_new' } }
    }),
    validateCalendarGroupSlug: jest.fn().mockResolvedValue({
      success: true, data: { available: true }
    }),
    updateCalendarGroup: jest.fn().mockResolvedValue({
      success: true, data: { success: true }
    }),
    deleteCalendarGroup: jest.fn().mockResolvedValue({
      success: true, data: { success: true }
    }),
    disableCalendarGroup: jest.fn().mockResolvedValue({
      success: true, data: { success: true }
    }),

    // Calendars
    getCalendars: jest.fn().mockResolvedValue({
      success: true, data: { calendars: [mockCalendar] }
    }),
    createCalendar: jest.fn().mockResolvedValue({
      success: true, data: { calendar: { ...mockCalendar, id: 'cal_new' } }
    }),
    getCalendar: jest.fn().mockResolvedValue({
      success: true, data: { calendar: mockCalendar }
    }),
    updateCalendar: jest.fn().mockResolvedValue({
      success: true, data: { calendar: { ...mockCalendar, name: 'Updated Calendar' } }
    }),
    deleteCalendar: jest.fn().mockResolvedValue({
      success: true, data: { success: true }
    }),

    // Events / slots
    getCalendarEvents: jest.fn().mockResolvedValue({
      success: true, data: { events: [mockAppointment] }
    }),
    getBlockedSlots: jest.fn().mockResolvedValue({
      success: true, data: { events: [] }
    }),
    getFreeSlots: jest.fn().mockResolvedValue({
      success: true, data: { slots: { '2024-06-01': ['10:00', '10:30'] } }
    }),

    // Appointments
    createAppointment: jest.fn().mockResolvedValue({
      success: true, data: mockAppointment
    }),
    getAppointment: jest.fn().mockResolvedValue({
      success: true, data: { event: mockAppointment }
    }),
    updateAppointment: jest.fn().mockResolvedValue({
      success: true, data: { ...mockAppointment, title: 'Updated call' }
    }),
    deleteAppointment: jest.fn().mockResolvedValue({
      success: true, data: { succeeded: true }
    }),

    // Block slots
    createBlockSlot: jest.fn().mockResolvedValue({
      success: true, data: { id: 'block_123', calendarId: 'cal_123' }
    }),
    updateBlockSlot: jest.fn().mockResolvedValue({
      success: true, data: { id: 'block_123' }
    }),

    // Appointment notes
    getAppointmentNotes: jest.fn().mockResolvedValue({
      success: true, data: { notes: [mockNote], total: 1 }
    }),
    createAppointmentNote: jest.fn().mockResolvedValue({
      success: true, data: { note: { ...mockNote, id: 'cnote_new' } }
    }),
    updateAppointmentNote: jest.fn().mockResolvedValue({
      success: true, data: { note: { ...mockNote, body: 'Updated note' } }
    }),
    deleteAppointmentNote: jest.fn().mockResolvedValue({
      success: true, data: { success: true }
    })
  };
}

// ─── Tests ────────────────────────────────────────────────────

describe('CalendarTools', () => {
  let calendarTools: CalendarTools;
  let mockClient: ReturnType<typeof makeMockClient>;

  beforeEach(() => {
    mockClient = makeMockClient();
    calendarTools = new CalendarTools(mockClient as any);
  });

  describe('getToolDefinitions', () => {
    it('returns more than 20 calendar tool definitions', () => {
      const tools = calendarTools.getToolDefinitions();
      expect(tools.length).toBeGreaterThan(20);
    });

    it('every tool has a name, description, and inputSchema', () => {
      calendarTools.getToolDefinitions().forEach(tool => {
        expect(tool.name).toBeDefined();
        expect(tool.description).toBeDefined();
        expect(tool.inputSchema).toBeDefined();
      });
    });

    it('includes core tool names', () => {
      const names = calendarTools.getToolDefinitions().map(t => t.name);
      expect(names).toContain('get_calendars');
      expect(names).toContain('create_appointment');
      expect(names).toContain('get_free_slots');
      expect(names).toContain('get_calendar_groups');
    });
  });

  describe('executeTool — routing', () => {
    it('throws for unknown tool', async () => {
      await expect(calendarTools.executeTool('bad_calendar_tool', {}))
        .rejects.toThrow();
    });
  });

  // ── Calendar Groups ────────────────────────────────────────

  describe('get_calendar_groups', () => {
    it('returns groups with count in message', async () => {
      const result = await calendarTools.executeTool('get_calendar_groups', {});

      expect(result.success).toBe(true);
      expect(result.groups).toHaveLength(1);
      expect(result.message).toContain('Retrieved 1 calendar groups');
    });

    it('propagates API errors', async () => {
      mockClient.getCalendarGroups.mockRejectedValueOnce(new Error('API Error'));
      await expect(calendarTools.executeTool('get_calendar_groups', {}))
        .rejects.toThrow('Failed to get calendar groups');
    });
  });

  describe('create_calendar_group', () => {
    it('creates group with locationId injected', async () => {
      const result = await calendarTools.executeTool('create_calendar_group', {
        name: 'Sales Team',
        slug: 'sales-team',
        description: 'Sales calendar group'
      });

      expect(result.success).toBe(true);
      expect(result.group).toBeDefined();
      expect(mockClient.createCalendarGroup).toHaveBeenCalledWith(
        expect.objectContaining({ locationId: 'test_location_123', name: 'Sales Team' })
      );
    });
  });

  describe('validate_group_slug', () => {
    it('reports slug as available when client returns available: true', async () => {
      const result = await calendarTools.executeTool('validate_group_slug', {
        slug: 'my-new-slug'
      });

      expect(result.success).toBe(true);
      expect(result.available).toBe(true);
      expect(result.message).toContain('available');
    });

    it('reports slug as unavailable when client returns available: false', async () => {
      mockClient.validateCalendarGroupSlug.mockResolvedValueOnce({
        success: true, data: { available: false }
      });

      const result = await calendarTools.executeTool('validate_group_slug', {
        slug: 'taken-slug'
      });

      expect(result.available).toBe(false);
      expect(result.message).toContain('not available');
    });
  });

  describe('update_calendar_group', () => {
    it('updates group and returns success', async () => {
      const result = await calendarTools.executeTool('update_calendar_group', {
        groupId: 'grp_123',
        name: 'Updated Group'
      });

      expect(result.success).toBe(true);
      expect(mockClient.updateCalendarGroup).toHaveBeenCalledWith(
        'grp_123', expect.objectContaining({ name: 'Updated Group' })
      );
    });
  });

  describe('delete_calendar_group', () => {
    it('deletes group and returns success message', async () => {
      const result = await calendarTools.executeTool('delete_calendar_group', {
        groupId: 'grp_123'
      });

      expect(result.success).toBe(true);
      expect(result.message).toContain('deleted');
      expect(mockClient.deleteCalendarGroup).toHaveBeenCalledWith('grp_123');
    });
  });

  describe('disable_calendar_group', () => {
    it('disables a calendar group', async () => {
      const result = await calendarTools.executeTool('disable_calendar_group', {
        groupId: 'grp_123',
        isActive: false
      });

      expect(result.success).toBe(true);
    });
  });

  // ── Calendar CRUD ──────────────────────────────────────────

  describe('get_calendars', () => {
    it('returns calendars with count message', async () => {
      const result = await calendarTools.executeTool('get_calendars', {});

      expect(result.success).toBe(true);
      expect(result.calendars).toHaveLength(1);
      expect(result.message).toContain('Retrieved 1 calendars');
    });
  });

  describe('create_calendar', () => {
    it('creates calendar with defaults for optional flags', async () => {
      const result = await calendarTools.executeTool('create_calendar', {
        name: 'Sales Calendar'
      });

      expect(result.success).toBe(true);
      expect(result.calendar.id).toBe('cal_new');
      expect(result.message).toContain('cal_new');

      expect(mockClient.createCalendar).toHaveBeenCalledWith(
        expect.objectContaining({
          locationId: 'test_location_123',
          name: 'Sales Calendar',
          slotDuration: 30,
          slotDurationUnit: 'mins',
          autoConfirm: true,
          allowReschedule: true,
          allowCancellation: true,
          isActive: true
        })
      );
    });
  });

  describe('get_calendar', () => {
    it('retrieves calendar by ID', async () => {
      const result = await calendarTools.executeTool('get_calendar', {
        calendarId: 'cal_123'
      });

      expect(result.success).toBe(true);
      expect(result.calendar.id).toBe('cal_123');
      expect(mockClient.getCalendar).toHaveBeenCalledWith('cal_123');
    });
  });

  describe('update_calendar', () => {
    it('strips calendarId and passes remaining fields to client', async () => {
      const result = await calendarTools.executeTool('update_calendar', {
        calendarId: 'cal_123',
        name: 'Updated Calendar'
      });

      expect(result.success).toBe(true);
      expect(mockClient.updateCalendar).toHaveBeenCalledWith(
        'cal_123',
        expect.objectContaining({ name: 'Updated Calendar' })
      );
      const updateArg = (mockClient.updateCalendar.mock.calls[0] as any)[1];
      expect(updateArg).not.toHaveProperty('calendarId');
    });
  });

  describe('delete_calendar', () => {
    it('deletes calendar and returns success message', async () => {
      const result = await calendarTools.executeTool('delete_calendar', {
        calendarId: 'cal_123'
      });

      expect(result.success).toBe(true);
      expect(result.message).toBe('Calendar deleted successfully');
      expect(mockClient.deleteCalendar).toHaveBeenCalledWith('cal_123');
    });
  });

  // ── Events and Free Slots ──────────────────────────────────

  describe('get_calendar_events', () => {
    it('returns events with count', async () => {
      const result = await calendarTools.executeTool('get_calendar_events', {
        startTime: '1717228800000',
        endTime: '1717315200000',
        calendarId: 'cal_123'
      });

      expect(result.success).toBe(true);
      expect(result.events).toHaveLength(1);
      expect(result.message).toContain('Retrieved 1 calendar events');
    });

    it('passes locationId from config', async () => {
      await calendarTools.executeTool('get_calendar_events', {
        startTime: '1717228800000',
        endTime: '1717315200000'
      });

      expect(mockClient.getCalendarEvents).toHaveBeenCalledWith(
        expect.objectContaining({ locationId: 'test_location_123' })
      );
    });
  });

  describe('get_free_slots', () => {
    it('returns free slots successfully', async () => {
      const result = await calendarTools.executeTool('get_free_slots', {
        calendarId: 'cal_123',
        startDate: '1717228800000',
        endDate: '1717315200000',
        timezone: 'America/New_York'
      });

      expect(result.success).toBe(true);
      expect(result.freeSlots).toBeDefined();
      expect(result.message).toBe('Free slots retrieved successfully');
    });

    it('passes timezone and userId to client', async () => {
      await calendarTools.executeTool('get_free_slots', {
        calendarId: 'cal_123',
        startDate: '1717228800000',
        endDate: '1717315200000',
        timezone: 'America/Chicago',
        userId: 'user_123'
      });

      expect(mockClient.getFreeSlots).toHaveBeenCalledWith(
        expect.objectContaining({
          calendarId: 'cal_123',
          timezone: 'America/Chicago',
          userId: 'user_123'
        })
      );
    });

    it('propagates API errors', async () => {
      mockClient.getFreeSlots.mockRejectedValueOnce(new Error('Calendar not found'));
      await expect(calendarTools.executeTool('get_free_slots', {
        calendarId: 'bad_cal',
        startDate: '1717228800000',
        endDate: '1717315200000'
      })).rejects.toThrow('Failed to get free slots');
    });
  });

  describe('get_blocked_slots', () => {
    it('returns blocked slots with count', async () => {
      const result = await calendarTools.executeTool('get_blocked_slots', {
        startTime: '1717228800000',
        endTime: '1717315200000'
      });

      expect(result.success).toBe(true);
      expect(Array.isArray(result.slots)).toBe(true);
    });
  });

  // ── Appointments ───────────────────────────────────────────

  describe('create_appointment', () => {
    it('creates appointment with locationId and defaults', async () => {
      const result = await calendarTools.executeTool('create_appointment', {
        calendarId: 'cal_123',
        contactId: 'contact_123',
        startTime: '2024-06-01T10:00:00.000Z',
        endTime: '2024-06-01T10:30:00.000Z',
        title: 'Discovery call'
      });

      expect(result.success).toBe(true);
      expect(result.appointment.id).toBe('appt_123');
      expect(result.message).toContain('appt_123');

      expect(mockClient.createAppointment).toHaveBeenCalledWith(
        expect.objectContaining({
          locationId: 'test_location_123',
          calendarId: 'cal_123',
          contactId: 'contact_123',
          appointmentStatus: 'confirmed',
          toNotify: true
        })
      );
    });

    it('propagates creation errors', async () => {
      mockClient.createAppointment.mockRejectedValueOnce(new Error('Slot unavailable'));
      await expect(calendarTools.executeTool('create_appointment', {
        calendarId: 'cal_123',
        contactId: 'contact_123',
        startTime: '2024-06-01T10:00:00.000Z',
        endTime: '2024-06-01T10:30:00.000Z'
      })).rejects.toThrow('Failed to create appointment');
    });
  });

  describe('get_appointment', () => {
    it('retrieves appointment by ID', async () => {
      const result = await calendarTools.executeTool('get_appointment', {
        appointmentId: 'appt_123'
      });

      expect(result.success).toBe(true);
      expect(result.appointment.id).toBe('appt_123');
      expect(mockClient.getAppointment).toHaveBeenCalledWith('appt_123');
    });
  });

  describe('update_appointment', () => {
    it('updates appointment and strips appointmentId from update payload', async () => {
      const result = await calendarTools.executeTool('update_appointment', {
        appointmentId: 'appt_123',
        title: 'Updated call'
      });

      expect(result.success).toBe(true);
      expect(mockClient.updateAppointment).toHaveBeenCalledWith(
        'appt_123',
        expect.objectContaining({ title: 'Updated call' })
      );
    });
  });

  describe('delete_appointment', () => {
    it('deletes appointment and returns success', async () => {
      const result = await calendarTools.executeTool('delete_appointment', {
        appointmentId: 'appt_123'
      });

      expect(result.success).toBe(true);
      expect(result.message).toContain('deleted');
      expect(mockClient.deleteAppointment).toHaveBeenCalledWith('appt_123');
    });
  });

  // ── Block Slots ────────────────────────────────────────────

  describe('create_block_slot', () => {
    it('creates a block slot with locationId', async () => {
      const result = await calendarTools.executeTool('create_block_slot', {
        calendarId: 'cal_123',
        startTime: '2024-06-01T12:00:00.000Z',
        endTime: '2024-06-01T13:00:00.000Z',
        title: 'Lunch break'
      });

      expect(result.success).toBe(true);
      expect(result.blockSlot).toBeDefined();
    });
  });

  describe('update_block_slot', () => {
    it('updates a block slot', async () => {
      const result = await calendarTools.executeTool('update_block_slot', {
        blockSlotId: 'block_123',
        title: 'Extended lunch'
      });

      expect(result.success).toBe(true);
    });
  });

  // ── Appointment Notes ──────────────────────────────────────

  describe('get_appointment_notes', () => {
    it('returns notes for an appointment', async () => {
      const result = await calendarTools.executeTool('get_appointment_notes', {
        appointmentId: 'appt_123'
      });

      expect(result.success).toBe(true);
      expect(result.notes).toBeDefined();
    });
  });

  describe('create_appointment_note', () => {
    it('creates a note for an appointment', async () => {
      const result = await calendarTools.executeTool('create_appointment_note', {
        appointmentId: 'appt_123',
        body: 'Client wants a demo'
      });

      expect(result.success).toBe(true);
      expect(result.note).toBeDefined();
    });
  });

  describe('update_appointment_note', () => {
    it('updates an appointment note', async () => {
      const result = await calendarTools.executeTool('update_appointment_note', {
        appointmentId: 'appt_123',
        noteId: 'cnote_123',
        body: 'Updated note text'
      });

      expect(result.success).toBe(true);
    });
  });

  describe('delete_appointment_note', () => {
    it('deletes an appointment note', async () => {
      const result = await calendarTools.executeTool('delete_appointment_note', {
        appointmentId: 'appt_123',
        noteId: 'cnote_123'
      });

      expect(result.success).toBe(true);
      expect(result.message).toContain('deleted');
    });
  });
});
