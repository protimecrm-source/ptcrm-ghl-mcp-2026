/**
 * Unit Tests for InvoicesTools
 * Covers invoice templates, invoice management, estimates, and utility tools.
 * InvoicesTools uses handleToolCall() pattern and delegates to this.client methods.
 */

import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { InvoicesTools } from '../../src/tools/invoices-tools.js';

// ─── Shared mock data ─────────────────────────────────────────

const mockInvoiceTemplate = {
  _id: 'tmpl_123',
  name: 'Standard Invoice',
  status: 'draft',
  currency: 'USD'
};

const mockInvoice = {
  _id: 'inv_123',
  title: 'Service Invoice',
  status: 'draft',
  contactDetails: { id: 'contact_123' },
  currency: 'USD',
  amount: 1500
};

const mockEstimate = {
  _id: 'est_123',
  title: 'Project Estimate',
  status: 'draft',
  contactId: 'contact_123'
};

// ─── Mock client factory ──────────────────────────────────────

function makeMockClient() {
  return {
    // Invoice template methods
    createInvoiceTemplate: jest.fn().mockResolvedValue({ data: { template: mockInvoiceTemplate } }),
    listInvoiceTemplates: jest.fn().mockResolvedValue({ data: { templates: [mockInvoiceTemplate], total: 1 } }),
    getInvoiceTemplate: jest.fn().mockResolvedValue({ data: { template: mockInvoiceTemplate } }),
    updateInvoiceTemplate: jest.fn().mockResolvedValue({ data: { template: mockInvoiceTemplate } }),
    deleteInvoiceTemplate: jest.fn().mockResolvedValue({ data: { success: true } }),

    // Invoice schedule methods
    createInvoiceSchedule: jest.fn().mockResolvedValue({ data: { schedule: { id: 'sched_123' } } }),
    listInvoiceSchedules: jest.fn().mockResolvedValue({ data: { schedules: [], total: 0 } }),
    getInvoiceSchedule: jest.fn().mockResolvedValue({ data: { schedule: { id: 'sched_123' } } }),

    // Invoice methods
    createInvoice: jest.fn().mockResolvedValue({ data: { invoice: mockInvoice } }),
    listInvoices: jest.fn().mockResolvedValue({ data: { invoices: [mockInvoice], total: 1 } }),
    getInvoice: jest.fn().mockResolvedValue({ data: { invoice: mockInvoice } }),
    sendInvoice: jest.fn().mockResolvedValue({ data: { success: true } }),

    // Estimate methods
    createEstimate: jest.fn().mockResolvedValue({ data: { estimate: mockEstimate } }),
    listEstimates: jest.fn().mockResolvedValue({ data: { estimates: [mockEstimate], total: 1 } }),
    sendEstimate: jest.fn().mockResolvedValue({ data: { success: true } }),
    createInvoiceFromEstimate: jest.fn().mockResolvedValue({ data: { invoice: mockInvoice } }),

    // Utility methods
    generateInvoiceNumber: jest.fn().mockResolvedValue({ data: { invoiceNumber: 'INV-001' } }),
    generateEstimateNumber: jest.fn().mockResolvedValue({ data: { estimateNumber: 'EST-001' } })
  };
}

// ─── Tests ────────────────────────────────────────────────────

describe('InvoicesTools', () => {
  let invoicesTools: InvoicesTools;
  let mockClient: ReturnType<typeof makeMockClient>;

  beforeEach(() => {
    mockClient = makeMockClient();
    invoicesTools = new InvoicesTools(mockClient as any);
  });

  describe('getTools', () => {
    it('returns tool definitions', () => {
      const tools = invoicesTools.getTools();
      expect(tools.length).toBeGreaterThan(0);
    });

    it('includes core invoice tool names', () => {
      const names = invoicesTools.getTools().map(t => t.name);
      expect(names).toContain('create_invoice');
      expect(names).toContain('list_invoices');
      expect(names).toContain('get_invoice');
      expect(names).toContain('send_invoice');
      expect(names).toContain('create_estimate');
      expect(names).toContain('list_estimates');
    });
  });

  describe('handleToolCall — routing', () => {
    it('throws for unknown tool', async () => {
      await expect(invoicesTools.handleToolCall('unknown_tool', {}))
        .rejects.toThrow('Unknown invoices tool: unknown_tool');
    });
  });

  // ── Invoice Templates ─────────────────────────────────────

  describe('create_invoice_template', () => {
    it('delegates to client.createInvoiceTemplate with args', async () => {
      const args = { altId: 'loc_123', name: 'Standard Template', currency: 'USD' };
      const result = await invoicesTools.handleToolCall('create_invoice_template', args);

      expect(mockClient.createInvoiceTemplate).toHaveBeenCalledWith(args);
      expect(result).toBeDefined();
    });
  });

  describe('list_invoice_templates', () => {
    it('delegates to client.listInvoiceTemplates', async () => {
      const args = { altId: 'loc_123', limit: '10', offset: '0' };
      await invoicesTools.handleToolCall('list_invoice_templates', args);

      expect(mockClient.listInvoiceTemplates).toHaveBeenCalledWith(args);
    });
  });

  describe('get_invoice_template', () => {
    it('passes templateId and remaining args to client', async () => {
      const args = { templateId: 'tmpl_123', altId: 'loc_123' };
      await invoicesTools.handleToolCall('get_invoice_template', args);

      expect(mockClient.getInvoiceTemplate).toHaveBeenCalledWith('tmpl_123', args);
    });
  });

  describe('update_invoice_template', () => {
    it('extracts templateId and passes update data separately', async () => {
      const args = { templateId: 'tmpl_123', name: 'Updated Template', currency: 'EUR' };
      await invoicesTools.handleToolCall('update_invoice_template', args);

      expect(mockClient.updateInvoiceTemplate).toHaveBeenCalledWith(
        'tmpl_123',
        { name: 'Updated Template', currency: 'EUR' }
      );
    });
  });

  describe('delete_invoice_template', () => {
    it('passes templateId and args to client', async () => {
      const args = { templateId: 'tmpl_123', altId: 'loc_123' };
      await invoicesTools.handleToolCall('delete_invoice_template', args);

      expect(mockClient.deleteInvoiceTemplate).toHaveBeenCalledWith('tmpl_123', args);
    });
  });

  // ── Invoice Schedules ─────────────────────────────────────

  describe('create_invoice_schedule', () => {
    it('delegates to client.createInvoiceSchedule', async () => {
      const args = { altId: 'loc_123', contactId: 'contact_123', title: 'Monthly' };
      await invoicesTools.handleToolCall('create_invoice_schedule', args);

      expect(mockClient.createInvoiceSchedule).toHaveBeenCalledWith(args);
    });
  });

  describe('list_invoice_schedules', () => {
    it('returns schedule list', async () => {
      const result = await invoicesTools.handleToolCall('list_invoice_schedules', { altId: 'loc_123' });

      expect(mockClient.listInvoiceSchedules).toHaveBeenCalled();
      expect(result.data.schedules).toBeDefined();
    });
  });

  describe('get_invoice_schedule', () => {
    it('passes scheduleId to client', async () => {
      const args = { scheduleId: 'sched_123', altId: 'loc_123' };
      await invoicesTools.handleToolCall('get_invoice_schedule', args);

      expect(mockClient.getInvoiceSchedule).toHaveBeenCalledWith('sched_123', args);
    });
  });

  // ── Invoice Management ────────────────────────────────────

  describe('create_invoice', () => {
    it('delegates to client.createInvoice with full args', async () => {
      const args = {
        altId: 'loc_123',
        contactId: 'contact_123',
        title: 'Service Invoice',
        currency: 'USD'
      };
      const result = await invoicesTools.handleToolCall('create_invoice', args);

      expect(mockClient.createInvoice).toHaveBeenCalledWith(args);
      expect(result).toBeDefined();
    });
  });

  describe('list_invoices', () => {
    it('lists invoices and returns data', async () => {
      const args = { altId: 'loc_123', limit: '10', offset: '0' };
      const result = await invoicesTools.handleToolCall('list_invoices', args);

      expect(mockClient.listInvoices).toHaveBeenCalledWith(args);
      expect(result.data.invoices).toHaveLength(1);
    });
  });

  describe('get_invoice', () => {
    it('passes invoiceId to client', async () => {
      const args = { invoiceId: 'inv_123', altId: 'loc_123' };
      await invoicesTools.handleToolCall('get_invoice', args);

      expect(mockClient.getInvoice).toHaveBeenCalledWith('inv_123', args);
    });
  });

  describe('send_invoice', () => {
    it('extracts invoiceId and passes send data separately', async () => {
      const args = {
        invoiceId: 'inv_123',
        emailTo: 'client@example.com',
        subject: 'Your Invoice'
      };
      await invoicesTools.handleToolCall('send_invoice', args);

      expect(mockClient.sendInvoice).toHaveBeenCalledWith(
        'inv_123',
        { emailTo: 'client@example.com', subject: 'Your Invoice' }
      );
    });
  });

  // ── Estimates ─────────────────────────────────────────────

  describe('create_estimate', () => {
    it('creates estimate with args', async () => {
      const args = {
        altId: 'loc_123',
        contactId: 'contact_123',
        title: 'Project Estimate'
      };
      const result = await invoicesTools.handleToolCall('create_estimate', args);

      expect(mockClient.createEstimate).toHaveBeenCalledWith(args);
      expect(result).toBeDefined();
    });
  });

  describe('list_estimates', () => {
    it('lists estimates', async () => {
      const args = { altId: 'loc_123', limit: '10', offset: '0' };
      await invoicesTools.handleToolCall('list_estimates', args);

      expect(mockClient.listEstimates).toHaveBeenCalledWith(args);
    });
  });

  describe('send_estimate', () => {
    it('extracts estimateId and passes send data separately', async () => {
      const args = {
        estimateId: 'est_123',
        emailTo: 'prospect@example.com',
        subject: 'Your Estimate'
      };
      await invoicesTools.handleToolCall('send_estimate', args);

      expect(mockClient.sendEstimate).toHaveBeenCalledWith(
        'est_123',
        { emailTo: 'prospect@example.com', subject: 'Your Estimate' }
      );
    });
  });

  describe('create_invoice_from_estimate', () => {
    it('extracts estimateId and creates invoice from remaining data', async () => {
      const args = {
        estimateId: 'est_123',
        issueDate: '2024-06-01',
        dueDate: '2024-06-30'
      };
      await invoicesTools.handleToolCall('create_invoice_from_estimate', args);

      expect(mockClient.createInvoiceFromEstimate).toHaveBeenCalledWith(
        'est_123',
        { issueDate: '2024-06-01', dueDate: '2024-06-30' }
      );
    });
  });

  // ── Utility tools ─────────────────────────────────────────

  describe('generate_invoice_number', () => {
    it('generates an invoice number', async () => {
      const result = await invoicesTools.handleToolCall('generate_invoice_number', {
        altId: 'loc_123'
      });

      expect(mockClient.generateInvoiceNumber).toHaveBeenCalled();
      expect(result.data.invoiceNumber).toBe('INV-001');
    });
  });

  describe('generate_estimate_number', () => {
    it('generates an estimate number', async () => {
      const result = await invoicesTools.handleToolCall('generate_estimate_number', {
        altId: 'loc_123'
      });

      expect(mockClient.generateEstimateNumber).toHaveBeenCalled();
      expect(result.data.estimateNumber).toBe('EST-001');
    });
  });

  // ── Error handling ────────────────────────────────────────

  describe('error propagation', () => {
    it('re-throws client errors for invoice operations', async () => {
      mockClient.createInvoice.mockRejectedValueOnce(new Error('Validation failed'));

      await expect(
        invoicesTools.handleToolCall('create_invoice', { contactId: 'c1' })
      ).rejects.toThrow('Validation failed');
    });

    it('re-throws client errors for estimate operations', async () => {
      mockClient.sendEstimate.mockRejectedValueOnce(new Error('Email delivery failed'));

      await expect(
        invoicesTools.handleToolCall('send_estimate', {
          estimateId: 'est_123',
          emailTo: 'test@example.com'
        })
      ).rejects.toThrow('Email delivery failed');
    });
  });
});
