/**
 * Extended ContactTools tests — the 24 tools not covered in the original suite:
 * Tasks (6), Notes (5), Advanced ops (4), Bulk ops (2),
 * Followers (2), Campaign management (3), Workflow management (2)
 */

import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { ContactTools } from '../../src/tools/contact-tools.js';

// ─── Shared mock data ─────────────────────────────────────────

const mockTask = {
  id: 'task_123',
  contactId: 'contact_123',
  title: 'Follow up call',
  body: 'Call the client',
  dueDate: '2024-06-01T10:00:00.000Z',
  completed: false,
  assignedTo: 'user_123'
};

const mockNote = {
  id: 'note_123',
  contactId: 'contact_123',
  body: 'Left a voicemail',
  userId: 'user_123',
  dateAdded: '2024-01-01T00:00:00.000Z'
};

const mockContact = {
  id: 'contact_123',
  locationId: 'test_location_123',
  firstName: 'John',
  lastName: 'Doe',
  email: 'john@example.com',
  phone: '+1-555-123-4567',
  tags: ['vip']
};

// ─── Mock client factory ──────────────────────────────────────

function makeMockClient() {
  return {
    getConfig: jest.fn().mockReturnValue({ locationId: 'test_location_123' }),

    // Task methods
    getContactTasks: jest.fn().mockResolvedValue({ success: true, data: [mockTask] }),
    createContactTask: jest.fn().mockResolvedValue({ success: true, data: { ...mockTask, id: 'task_new' } }),
    getContactTask: jest.fn().mockResolvedValue({ success: true, data: mockTask }),
    updateContactTask: jest.fn().mockResolvedValue({ success: true, data: { ...mockTask, title: 'Updated task' } }),
    deleteContactTask: jest.fn().mockResolvedValue({ success: true, data: { succeded: true } }),
    updateTaskCompletion: jest.fn().mockResolvedValue({ success: true, data: { ...mockTask, completed: true } }),

    // Note methods
    getContactNotes: jest.fn().mockResolvedValue({ success: true, data: [mockNote] }),
    createContactNote: jest.fn().mockResolvedValue({ success: true, data: { ...mockNote, id: 'note_new' } }),
    getContactNote: jest.fn().mockResolvedValue({ success: true, data: mockNote }),
    updateContactNote: jest.fn().mockResolvedValue({ success: true, data: { ...mockNote, body: 'Updated note' } }),
    deleteContactNote: jest.fn().mockResolvedValue({ success: true, data: { succeded: true } }),

    // Advanced ops
    upsertContact: jest.fn().mockResolvedValue({
      success: true,
      data: { contact: mockContact, new: false }
    }),
    getDuplicateContact: jest.fn().mockResolvedValue({ success: true, data: mockContact }),
    getContactsByBusiness: jest.fn().mockResolvedValue({
      success: true,
      data: { contacts: [mockContact], total: 1 }
    }),
    getContactAppointments: jest.fn().mockResolvedValue({
      success: true,
      data: [{ id: 'appt_1', contactId: 'contact_123' }]
    }),

    // Bulk ops
    bulkUpdateContactTags: jest.fn().mockResolvedValue({
      success: true,
      data: { successCount: 2, failedCount: 0 }
    }),
    bulkUpdateContactBusiness: jest.fn().mockResolvedValue({
      success: true,
      data: { successCount: 3, failedCount: 0 }
    }),

    // Followers
    addContactFollowers: jest.fn().mockResolvedValue({
      success: true,
      data: { followers: ['user_1', 'user_2'] }
    }),
    removeContactFollowers: jest.fn().mockResolvedValue({
      success: true,
      data: { followers: ['user_1'] }
    }),

    // Campaign management
    addContactToCampaign: jest.fn().mockResolvedValue({ success: true, data: { succeded: true } }),
    removeContactFromCampaign: jest.fn().mockResolvedValue({ success: true, data: { succeded: true } }),
    removeContactFromAllCampaigns: jest.fn().mockResolvedValue({ success: true, data: { succeded: true } }),

    // Workflow management
    addContactToWorkflow: jest.fn().mockResolvedValue({ success: true, data: { succeded: true } }),
    removeContactFromWorkflow: jest.fn().mockResolvedValue({ success: true, data: { succeded: true } })
  };
}

// ─── Tests ────────────────────────────────────────────────────

describe('ContactTools — extended coverage (24 previously untested tools)', () => {
  let contactTools: ContactTools;
  let mockClient: ReturnType<typeof makeMockClient>;

  beforeEach(() => {
    mockClient = makeMockClient();
    contactTools = new ContactTools(mockClient as any);
  });

  // ── Task Management ────────────────────────────────────────

  describe('get_contact_tasks', () => {
    it('returns task list for a contact', async () => {
      const result = await contactTools.executeTool('get_contact_tasks', {
        contactId: 'contact_123'
      });

      expect(Array.isArray(result)).toBe(true);
      expect(result[0].id).toBe('task_123');
      expect(mockClient.getContactTasks).toHaveBeenCalledWith('contact_123');
    });

    it('propagates API errors', async () => {
      mockClient.getContactTasks.mockRejectedValueOnce(new Error('API Error'));
      await expect(contactTools.executeTool('get_contact_tasks', { contactId: 'c1' }))
        .rejects.toThrow();
    });
  });

  describe('create_contact_task', () => {
    it('creates a task and returns it', async () => {
      const result = await contactTools.executeTool('create_contact_task', {
        contactId: 'contact_123',
        title: 'Follow up call',
        body: 'Call the client',
        dueDate: '2024-06-01T10:00:00.000Z',
        assignedTo: 'user_123'
      });

      expect(result.id).toBe('task_new');
      expect(mockClient.createContactTask).toHaveBeenCalledWith(
        'contact_123',
        expect.objectContaining({ title: 'Follow up call', completed: false })
      );
    });

    it('defaults completed to false', async () => {
      await contactTools.executeTool('create_contact_task', {
        contactId: 'contact_123',
        title: 'Task'
      });

      const taskArg = (mockClient.createContactTask.mock.calls[0] as any)[1];
      expect(taskArg.completed).toBe(false);
    });
  });

  describe('get_contact_task', () => {
    it('fetches a specific task by contactId and taskId', async () => {
      const result = await contactTools.executeTool('get_contact_task', {
        contactId: 'contact_123',
        taskId: 'task_123'
      });

      expect(result.id).toBe('task_123');
      expect(mockClient.getContactTask).toHaveBeenCalledWith('contact_123', 'task_123');
    });
  });

  describe('update_contact_task', () => {
    it('updates and returns the modified task', async () => {
      const result = await contactTools.executeTool('update_contact_task', {
        contactId: 'contact_123',
        taskId: 'task_123',
        title: 'Updated task'
      });

      expect(result.title).toBe('Updated task');
      expect(mockClient.updateContactTask).toHaveBeenCalledWith(
        'contact_123', 'task_123',
        expect.objectContaining({ title: 'Updated task' })
      );
    });
  });

  describe('delete_contact_task', () => {
    it('deletes task and returns succeded flag', async () => {
      const result = await contactTools.executeTool('delete_contact_task', {
        contactId: 'contact_123',
        taskId: 'task_123'
      });

      expect(result.succeded).toBe(true);
      expect(mockClient.deleteContactTask).toHaveBeenCalledWith('contact_123', 'task_123');
    });
  });

  describe('update_task_completion', () => {
    it('marks a task as complete', async () => {
      const result = await contactTools.executeTool('update_task_completion', {
        contactId: 'contact_123',
        taskId: 'task_123',
        completed: true
      });

      expect(result.completed).toBe(true);
      expect(mockClient.updateTaskCompletion).toHaveBeenCalledWith(
        'contact_123', 'task_123', true
      );
    });

    it('marks a task as incomplete', async () => {
      mockClient.updateTaskCompletion.mockResolvedValueOnce({
        success: true, data: { ...mockTask, completed: false }
      });

      await contactTools.executeTool('update_task_completion', {
        contactId: 'contact_123',
        taskId: 'task_123',
        completed: false
      });

      expect(mockClient.updateTaskCompletion).toHaveBeenCalledWith(
        'contact_123', 'task_123', false
      );
    });
  });

  // ── Note Management ────────────────────────────────────────

  describe('get_contact_notes', () => {
    it('returns notes array for a contact', async () => {
      const result = await contactTools.executeTool('get_contact_notes', {
        contactId: 'contact_123'
      });

      expect(Array.isArray(result)).toBe(true);
      expect(result[0].id).toBe('note_123');
      expect(mockClient.getContactNotes).toHaveBeenCalledWith('contact_123');
    });
  });

  describe('create_contact_note', () => {
    it('creates a note and returns it', async () => {
      const result = await contactTools.executeTool('create_contact_note', {
        contactId: 'contact_123',
        body: 'Left a voicemail',
        userId: 'user_123'
      });

      expect(result.id).toBe('note_new');
      expect(mockClient.createContactNote).toHaveBeenCalledWith(
        'contact_123',
        expect.objectContaining({ body: 'Left a voicemail', userId: 'user_123' })
      );
    });
  });

  describe('get_contact_note', () => {
    it('fetches a specific note', async () => {
      const result = await contactTools.executeTool('get_contact_note', {
        contactId: 'contact_123',
        noteId: 'note_123'
      });

      expect(result.id).toBe('note_123');
      expect(mockClient.getContactNote).toHaveBeenCalledWith('contact_123', 'note_123');
    });
  });

  describe('update_contact_note', () => {
    it('updates and returns the note', async () => {
      const result = await contactTools.executeTool('update_contact_note', {
        contactId: 'contact_123',
        noteId: 'note_123',
        body: 'Updated note'
      });

      expect(result.body).toBe('Updated note');
      expect(mockClient.updateContactNote).toHaveBeenCalledWith(
        'contact_123', 'note_123',
        expect.objectContaining({ body: 'Updated note' })
      );
    });
  });

  describe('delete_contact_note', () => {
    it('deletes note and returns succeded flag', async () => {
      const result = await contactTools.executeTool('delete_contact_note', {
        contactId: 'contact_123',
        noteId: 'note_123'
      });

      expect(result.succeded).toBe(true);
      expect(mockClient.deleteContactNote).toHaveBeenCalledWith('contact_123', 'note_123');
    });
  });

  // ── Advanced Operations ────────────────────────────────────

  describe('upsert_contact', () => {
    it('upserts contact and returns upsert response', async () => {
      const result = await contactTools.executeTool('upsert_contact', {
        email: 'john@example.com',
        firstName: 'John',
        lastName: 'Doe'
      });

      expect(result).toBeDefined();
      expect(mockClient.upsertContact).toHaveBeenCalledWith(
        expect.objectContaining({
          locationId: 'test_location_123',
          email: 'john@example.com'
        })
      );
    });

    it('propagates API errors', async () => {
      mockClient.upsertContact.mockRejectedValueOnce(new Error('Validation error'));
      await expect(contactTools.executeTool('upsert_contact', { email: 'bad' }))
        .rejects.toThrow();
    });
  });

  describe('get_duplicate_contact', () => {
    it('checks for duplicate by email', async () => {
      const result = await contactTools.executeTool('get_duplicate_contact', {
        email: 'john@example.com'
      });

      expect(result).toBeDefined();
      expect(mockClient.getDuplicateContact).toHaveBeenCalledWith(
        'john@example.com', undefined
      );
    });

    it('checks for duplicate by phone', async () => {
      await contactTools.executeTool('get_duplicate_contact', {
        phone: '+1-555-123-4567'
      });

      expect(mockClient.getDuplicateContact).toHaveBeenCalledWith(
        undefined, '+1-555-123-4567'
      );
    });
  });

  describe('get_contacts_by_business', () => {
    it('returns contacts for a business', async () => {
      const result = await contactTools.executeTool('get_contacts_by_business', {
        businessId: 'biz_123',
        limit: 10,
        skip: 0
      });

      expect(result.contacts).toBeDefined();
      expect(mockClient.getContactsByBusiness).toHaveBeenCalledWith(
        'biz_123',
        expect.objectContaining({ limit: 10, skip: 0 })
      );
    });
  });

  describe('get_contact_appointments', () => {
    it('returns appointments for a contact', async () => {
      const result = await contactTools.executeTool('get_contact_appointments', {
        contactId: 'contact_123'
      });

      expect(Array.isArray(result)).toBe(true);
      expect(mockClient.getContactAppointments).toHaveBeenCalledWith('contact_123');
    });
  });

  // ── Bulk Operations ────────────────────────────────────────

  describe('bulk_update_contact_tags', () => {
    it('bulk-adds tags across multiple contacts', async () => {
      const result = await contactTools.executeTool('bulk_update_contact_tags', {
        contactIds: ['c1', 'c2'],
        tags: ['vip', 'hot-lead'],
        operation: 'add'
      });

      expect(result.successCount).toBe(2);
      expect(mockClient.bulkUpdateContactTags).toHaveBeenCalledWith(
        ['c1', 'c2'], ['vip', 'hot-lead'], 'add', undefined
      );
    });

    it('passes removeAllTags flag when set', async () => {
      await contactTools.executeTool('bulk_update_contact_tags', {
        contactIds: ['c1'],
        tags: [],
        operation: 'remove',
        removeAllTags: true
      });

      expect(mockClient.bulkUpdateContactTags).toHaveBeenCalledWith(
        ['c1'], [], 'remove', true
      );
    });
  });

  describe('bulk_update_contact_business', () => {
    it('assigns multiple contacts to a business', async () => {
      const result = await contactTools.executeTool('bulk_update_contact_business', {
        contactIds: ['c1', 'c2', 'c3'],
        businessId: 'biz_123'
      });

      expect(result.successCount).toBe(3);
      expect(mockClient.bulkUpdateContactBusiness).toHaveBeenCalledWith(
        ['c1', 'c2', 'c3'], 'biz_123'
      );
    });
  });

  // ── Followers Management ───────────────────────────────────

  describe('add_contact_followers', () => {
    it('adds followers and returns updated list', async () => {
      const result = await contactTools.executeTool('add_contact_followers', {
        contactId: 'contact_123',
        followers: ['user_2']
      });

      expect(result.followers).toBeDefined();
      expect(mockClient.addContactFollowers).toHaveBeenCalledWith(
        'contact_123', ['user_2']
      );
    });
  });

  describe('remove_contact_followers', () => {
    it('removes followers and returns updated list', async () => {
      const result = await contactTools.executeTool('remove_contact_followers', {
        contactId: 'contact_123',
        followers: ['user_2']
      });

      expect(result.followers).toBeDefined();
      expect(mockClient.removeContactFollowers).toHaveBeenCalledWith(
        'contact_123', ['user_2']
      );
    });
  });

  // ── Campaign Management ────────────────────────────────────

  describe('add_contact_to_campaign', () => {
    it('enrolls contact in a campaign', async () => {
      const result = await contactTools.executeTool('add_contact_to_campaign', {
        contactId: 'contact_123',
        campaignId: 'camp_456'
      });

      expect(result.succeded).toBe(true);
      expect(mockClient.addContactToCampaign).toHaveBeenCalledWith(
        'contact_123', 'camp_456'
      );
    });

    it('propagates API errors', async () => {
      mockClient.addContactToCampaign.mockRejectedValueOnce(new Error('Not found'));
      await expect(
        contactTools.executeTool('add_contact_to_campaign', {
          contactId: 'c1', campaignId: 'bad'
        })
      ).rejects.toThrow();
    });
  });

  describe('remove_contact_from_campaign', () => {
    it('removes contact from a specific campaign', async () => {
      const result = await contactTools.executeTool('remove_contact_from_campaign', {
        contactId: 'contact_123',
        campaignId: 'camp_456'
      });

      expect(result.succeded).toBe(true);
      expect(mockClient.removeContactFromCampaign).toHaveBeenCalledWith(
        'contact_123', 'camp_456'
      );
    });
  });

  describe('remove_contact_from_all_campaigns', () => {
    it('removes contact from all campaigns', async () => {
      const result = await contactTools.executeTool('remove_contact_from_all_campaigns', {
        contactId: 'contact_123'
      });

      expect(result.succeded).toBe(true);
      expect(mockClient.removeContactFromAllCampaigns).toHaveBeenCalledWith('contact_123');
    });
  });

  // ── Workflow Management ────────────────────────────────────

  describe('add_contact_to_workflow', () => {
    it('enrolls contact in a workflow', async () => {
      const result = await contactTools.executeTool('add_contact_to_workflow', {
        contactId: 'contact_123',
        workflowId: 'wf_789'
      });

      expect(result.succeded).toBe(true);
      expect(mockClient.addContactToWorkflow).toHaveBeenCalledWith(
        'contact_123', 'wf_789', undefined
      );
    });

    it('passes eventStartTime when provided', async () => {
      await contactTools.executeTool('add_contact_to_workflow', {
        contactId: 'contact_123',
        workflowId: 'wf_789',
        eventStartTime: '2024-06-01T09:00:00.000Z'
      });

      expect(mockClient.addContactToWorkflow).toHaveBeenCalledWith(
        'contact_123', 'wf_789', '2024-06-01T09:00:00.000Z'
      );
    });
  });

  describe('remove_contact_from_workflow', () => {
    it('removes contact from a workflow', async () => {
      const result = await contactTools.executeTool('remove_contact_from_workflow', {
        contactId: 'contact_123',
        workflowId: 'wf_789'
      });

      expect(result.succeded).toBe(true);
      expect(mockClient.removeContactFromWorkflow).toHaveBeenCalledWith(
        'contact_123', 'wf_789', undefined
      );
    });

    it('passes eventStartTime when provided', async () => {
      await contactTools.executeTool('remove_contact_from_workflow', {
        contactId: 'contact_123',
        workflowId: 'wf_789',
        eventStartTime: '2024-06-02T09:00:00.000Z'
      });

      expect(mockClient.removeContactFromWorkflow).toHaveBeenCalledWith(
        'contact_123', 'wf_789', '2024-06-02T09:00:00.000Z'
      );
    });
  });

  // ── Error handling across all tools ───────────────────────

  describe('error propagation', () => {
    it('re-throws errors from task operations', async () => {
      mockClient.getContactTasks.mockRejectedValueOnce(new Error('Task DB error'));
      await expect(
        contactTools.executeTool('get_contact_tasks', { contactId: 'c1' })
      ).rejects.toThrow('Task DB error');
    });

    it('re-throws errors from note operations', async () => {
      mockClient.getContactNotes.mockRejectedValueOnce(new Error('Note DB error'));
      await expect(
        contactTools.executeTool('get_contact_notes', { contactId: 'c1' })
      ).rejects.toThrow('Note DB error');
    });

    it('re-throws errors from bulk operations', async () => {
      mockClient.bulkUpdateContactTags.mockRejectedValueOnce(new Error('Bulk error'));
      await expect(
        contactTools.executeTool('bulk_update_contact_tags', {
          contactIds: ['c1'],
          tags: ['t1'],
          operation: 'add'
        })
      ).rejects.toThrow();
    });
  });
});
