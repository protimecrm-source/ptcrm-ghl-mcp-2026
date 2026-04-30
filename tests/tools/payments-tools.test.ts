/**
 * Unit Tests for PaymentsTools
 * Covers: orders, transactions, subscriptions, coupons,
 * integration providers, custom payment providers.
 * PaymentsTools uses handleToolCall() pattern.
 */

import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { PaymentsTools } from '../../src/tools/payments-tools.js';

// ─── Shared mock data ─────────────────────────────────────────

const mockOrder = {
  id: 'ord_123',
  contactId: 'contact_123',
  currency: 'USD',
  amount: 299.99,
  status: 'completed'
};

const mockTransaction = {
  id: 'txn_123',
  orderId: 'ord_123',
  amount: 299.99,
  currency: 'USD',
  status: 'succeeded'
};

const mockSubscription = {
  id: 'sub_123',
  contactId: 'contact_123',
  productId: 'prod_123',
  status: 'active'
};

const mockCoupon = {
  id: 'coup_123',
  name: 'Summer Sale',
  code: 'SUMMER20',
  discountType: 'percentage',
  discountValue: 20
};

const mockProvider = {
  id: 'prov_123',
  uniqueName: 'stripe-custom',
  title: 'Custom Stripe',
  provider: 'stripe'
};

// ─── Mock client factory ──────────────────────────────────────

function makeMockClient() {
  return {
    // Integration providers
    createWhiteLabelIntegrationProvider: jest.fn().mockResolvedValue({
      data: { provider: mockProvider }
    }),
    listWhiteLabelIntegrationProviders: jest.fn().mockResolvedValue({
      data: { providers: [mockProvider], total: 1 }
    }),

    // Orders
    listOrders: jest.fn().mockResolvedValue({
      data: { orders: [mockOrder], total: 1 }
    }),
    getOrderById: jest.fn().mockResolvedValue({ data: { order: mockOrder } }),
    createOrderFulfillment: jest.fn().mockResolvedValue({
      data: { fulfillment: { id: 'ful_123', orderId: 'ord_123' } }
    }),
    listOrderFulfillments: jest.fn().mockResolvedValue({
      data: { fulfillments: [], total: 0 }
    }),

    // Transactions
    listTransactions: jest.fn().mockResolvedValue({
      data: { transactions: [mockTransaction], total: 1 }
    }),
    getTransactionById: jest.fn().mockResolvedValue({ data: { transaction: mockTransaction } }),

    // Subscriptions
    listSubscriptions: jest.fn().mockResolvedValue({
      data: { subscriptions: [mockSubscription], total: 1 }
    }),
    getSubscriptionById: jest.fn().mockResolvedValue({ data: { subscription: mockSubscription } }),

    // Coupons
    listCoupons: jest.fn().mockResolvedValue({
      data: { coupons: [mockCoupon], total: 1 }
    }),
    createCoupon: jest.fn().mockResolvedValue({ data: { coupon: mockCoupon } }),
    updateCoupon: jest.fn().mockResolvedValue({ data: { coupon: mockCoupon } }),
    deleteCoupon: jest.fn().mockResolvedValue({ data: { success: true } }),
    getCoupon: jest.fn().mockResolvedValue({ data: { coupon: mockCoupon } }),

    // Custom providers
    createCustomProviderIntegration: jest.fn().mockResolvedValue({ data: { provider: mockProvider } }),
    deleteCustomProviderIntegration: jest.fn().mockResolvedValue({ data: { success: true } }),
    getCustomProviderConfig: jest.fn().mockResolvedValue({ data: { config: {} } }),
    createCustomProviderConfig: jest.fn().mockResolvedValue({ data: { config: {} } }),
    disconnectCustomProviderConfig: jest.fn().mockResolvedValue({ data: { success: true } }),

    // Generic makeRequest for order notes / record payment
    makeRequest: jest.fn().mockResolvedValue({ data: { notes: [] } })
  };
}

// ─── Tests ────────────────────────────────────────────────────

describe('PaymentsTools', () => {
  let paymentsTools: PaymentsTools;
  let mockClient: ReturnType<typeof makeMockClient>;

  beforeEach(() => {
    mockClient = makeMockClient();
    paymentsTools = new PaymentsTools(mockClient as any);
  });

  describe('getTools', () => {
    it('returns tool definitions', () => {
      const tools = paymentsTools.getTools();
      expect(tools.length).toBeGreaterThan(0);
    });

    it('includes core payment tool names', () => {
      const names = paymentsTools.getTools().map(t => t.name);
      expect(names).toContain('list_orders');
      expect(names).toContain('get_order_by_id');
      expect(names).toContain('list_transactions');
      expect(names).toContain('list_subscriptions');
      expect(names).toContain('create_coupon');
      expect(names).toContain('list_coupons');
    });
  });

  describe('handleToolCall — routing', () => {
    it('throws for unknown tool name', async () => {
      await expect(paymentsTools.handleToolCall('unknown_payment_tool', {}))
        .rejects.toThrow('Unknown tool: unknown_payment_tool');
    });
  });

  // ── Integration Providers ──────────────────────────────────

  describe('create_whitelabel_integration_provider', () => {
    it('delegates to client with args', async () => {
      const args = {
        altId: 'loc_123',
        altType: 'location' as const,
        uniqueName: 'stripe-custom',
        title: 'Custom Stripe',
        provider: 'stripe'
      };
      await paymentsTools.handleToolCall('create_whitelabel_integration_provider', args);

      expect(mockClient.createWhiteLabelIntegrationProvider).toHaveBeenCalledWith(args);
    });
  });

  describe('list_whitelabel_integration_providers', () => {
    it('returns provider list', async () => {
      const result = await paymentsTools.handleToolCall(
        'list_whitelabel_integration_providers', { altId: 'loc_123' }
      );

      expect(mockClient.listWhiteLabelIntegrationProviders).toHaveBeenCalled();
      expect(result.data.providers).toHaveLength(1);
    });
  });

  // ── Orders ─────────────────────────────────────────────────

  describe('list_orders', () => {
    it('returns orders list', async () => {
      const result = await paymentsTools.handleToolCall('list_orders', {
        altId: 'loc_123',
        altType: 'location'
      });

      expect(mockClient.listOrders).toHaveBeenCalled();
      expect(result.data.orders).toHaveLength(1);
    });
  });

  describe('get_order_by_id', () => {
    it('passes orderId and remaining params to client', async () => {
      const args = { orderId: 'ord_123', altId: 'loc_123' };
      await paymentsTools.handleToolCall('get_order_by_id', args);

      expect(mockClient.getOrderById).toHaveBeenCalledWith('ord_123', args);
    });
  });

  describe('create_order_fulfillment', () => {
    it('extracts orderId and passes fulfillment data separately', async () => {
      const args = {
        orderId: 'ord_123',
        trackingNumber: 'TRACK_123',
        trackingUrl: 'https://track.example.com/TRACK_123'
      };
      await paymentsTools.handleToolCall('create_order_fulfillment', args);

      expect(mockClient.createOrderFulfillment).toHaveBeenCalledWith(
        'ord_123',
        { trackingNumber: 'TRACK_123', trackingUrl: 'https://track.example.com/TRACK_123' }
      );
    });
  });

  describe('list_order_fulfillments', () => {
    it('passes orderId separately to client', async () => {
      const args = { orderId: 'ord_123', altId: 'loc_123' };
      await paymentsTools.handleToolCall('list_order_fulfillments', args);

      expect(mockClient.listOrderFulfillments).toHaveBeenCalledWith('ord_123', args);
    });
  });

  // ── Transactions ───────────────────────────────────────────

  describe('list_transactions', () => {
    it('returns transactions list', async () => {
      const result = await paymentsTools.handleToolCall('list_transactions', {
        altId: 'loc_123'
      });

      expect(mockClient.listTransactions).toHaveBeenCalled();
      expect(result.data.transactions).toHaveLength(1);
    });
  });

  describe('get_transaction_by_id', () => {
    it('passes transactionId and params to client', async () => {
      const args = { transactionId: 'txn_123', altId: 'loc_123' };
      await paymentsTools.handleToolCall('get_transaction_by_id', args);

      expect(mockClient.getTransactionById).toHaveBeenCalledWith('txn_123', args);
    });
  });

  // ── Subscriptions ──────────────────────────────────────────

  describe('list_subscriptions', () => {
    it('returns subscriptions list', async () => {
      const result = await paymentsTools.handleToolCall('list_subscriptions', {
        altId: 'loc_123'
      });

      expect(mockClient.listSubscriptions).toHaveBeenCalled();
      expect(result.data.subscriptions).toHaveLength(1);
    });
  });

  describe('get_subscription_by_id', () => {
    it('passes subscriptionId and params to client', async () => {
      const args = { subscriptionId: 'sub_123', altId: 'loc_123' };
      await paymentsTools.handleToolCall('get_subscription_by_id', args);

      expect(mockClient.getSubscriptionById).toHaveBeenCalledWith('sub_123', args);
    });
  });

  // ── Coupons ────────────────────────────────────────────────

  describe('list_coupons', () => {
    it('returns coupon list', async () => {
      const result = await paymentsTools.handleToolCall('list_coupons', {
        altId: 'loc_123', altType: 'location'
      });

      expect(mockClient.listCoupons).toHaveBeenCalled();
      expect(result.data.coupons).toHaveLength(1);
    });
  });

  describe('create_coupon', () => {
    it('creates coupon with all required fields', async () => {
      const args = {
        altId: 'loc_123',
        altType: 'location' as const,
        name: 'Summer Sale',
        code: 'SUMMER20',
        discountType: 'percentage' as const,
        discountValue: 20,
        startDate: '2024-06-01T00:00:00Z'
      };
      const result = await paymentsTools.handleToolCall('create_coupon', args);

      expect(mockClient.createCoupon).toHaveBeenCalledWith(args);
      expect(result.data.coupon).toBeDefined();
    });
  });

  describe('update_coupon', () => {
    it('updates coupon and returns updated data', async () => {
      const args = {
        id: 'coup_123',
        altId: 'loc_123',
        altType: 'location' as const,
        name: 'Updated Sale'
      };
      await paymentsTools.handleToolCall('update_coupon', args);

      expect(mockClient.updateCoupon).toHaveBeenCalledWith(args);
    });
  });

  describe('delete_coupon', () => {
    it('deletes coupon', async () => {
      const args = { id: 'coup_123', altId: 'loc_123', altType: 'location' as const };
      await paymentsTools.handleToolCall('delete_coupon', args);

      expect(mockClient.deleteCoupon).toHaveBeenCalledWith(args);
    });
  });

  describe('get_coupon', () => {
    it('retrieves coupon by params', async () => {
      const args = { altId: 'loc_123', code: 'SUMMER20' };
      const result = await paymentsTools.handleToolCall('get_coupon', args);

      expect(mockClient.getCoupon).toHaveBeenCalledWith(args);
      expect(result.data.coupon).toBeDefined();
    });
  });

  // ── Custom Providers ───────────────────────────────────────

  describe('create_custom_provider_integration', () => {
    it('extracts locationId and passes remaining data', async () => {
      const args = {
        locationId: 'loc_123',
        name: 'My Provider',
        description: 'Custom payment processor'
      };
      await paymentsTools.handleToolCall('create_custom_provider_integration', args);

      expect(mockClient.createCustomProviderIntegration).toHaveBeenCalledWith(
        'loc_123',
        { name: 'My Provider', description: 'Custom payment processor' }
      );
    });
  });

  describe('delete_custom_provider_integration', () => {
    it('passes locationId to client', async () => {
      await paymentsTools.handleToolCall('delete_custom_provider_integration', {
        locationId: 'loc_123'
      });

      expect(mockClient.deleteCustomProviderIntegration).toHaveBeenCalledWith('loc_123');
    });
  });

  describe('get_custom_provider_config', () => {
    it('retrieves provider config for a location', async () => {
      await paymentsTools.handleToolCall('get_custom_provider_config', {
        locationId: 'loc_123'
      });

      expect(mockClient.getCustomProviderConfig).toHaveBeenCalledWith('loc_123');
    });
  });

  describe('create_custom_provider_config', () => {
    it('extracts locationId and passes config data', async () => {
      const args = {
        locationId: 'loc_123',
        liveMode: true,
        apiKey: 'sk_live_xxx'
      };
      await paymentsTools.handleToolCall('create_custom_provider_config', args);

      expect(mockClient.createCustomProviderConfig).toHaveBeenCalledWith(
        'loc_123',
        { liveMode: true, apiKey: 'sk_live_xxx' }
      );
    });
  });

  describe('disconnect_custom_provider_config', () => {
    it('extracts locationId and passes disconnect data', async () => {
      const args = { locationId: 'loc_123', deleteProvider: true };
      await paymentsTools.handleToolCall('disconnect_custom_provider_config', args);

      expect(mockClient.disconnectCustomProviderConfig).toHaveBeenCalledWith(
        'loc_123',
        { deleteProvider: true }
      );
    });
  });

  // ── Order-level operations ─────────────────────────────────

  describe('get_order_notes', () => {
    it('calls makeRequest GET with correct path including orderId', async () => {
      await paymentsTools.handleToolCall('get_order_notes', {
        orderId: 'ord_123',
        altId: 'loc_123',
        altType: 'location'
      });

      expect(mockClient.makeRequest).toHaveBeenCalledWith(
        'GET',
        expect.stringContaining('/payments/orders/ord_123/notes')
      );
    });
  });

  describe('record_order_payment', () => {
    it('calls makeRequest POST with orderId path and payment data', async () => {
      const args = {
        orderId: 'ord_123',
        amount: 299.99,
        currency: 'USD'
      };
      await paymentsTools.handleToolCall('record_order_payment', args);

      expect(mockClient.makeRequest).toHaveBeenCalledWith(
        'POST',
        expect.stringContaining('/payments/orders/ord_123/record-payment'),
        expect.objectContaining({ amount: 299.99, currency: 'USD' })
      );
    });
  });

  // ── Error handling ─────────────────────────────────────────

  describe('error propagation', () => {
    it('re-throws client errors for coupon creation', async () => {
      mockClient.createCoupon.mockRejectedValueOnce(new Error('Duplicate coupon code'));

      await expect(
        paymentsTools.handleToolCall('create_coupon', {
          altId: 'loc_123',
          altType: 'location',
          name: 'Test',
          code: 'DUP',
          discountType: 'percentage',
          discountValue: 10,
          startDate: '2024-01-01'
        })
      ).rejects.toThrow('Duplicate coupon code');
    });

    it('re-throws client errors for order operations', async () => {
      mockClient.getOrderById.mockRejectedValueOnce(new Error('Order not found'));

      await expect(
        paymentsTools.handleToolCall('get_order_by_id', { orderId: 'bad_ord' })
      ).rejects.toThrow('Order not found');
    });
  });
});
