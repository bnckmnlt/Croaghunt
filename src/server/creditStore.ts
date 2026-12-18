import crypto from 'crypto';
import type { CreditAccountState } from '../types/domain';

export interface CreditReservation {
  sessionId: string;
  deviceId: string;
  reservedAtUtc: string;
  wasTrialCredit: boolean;
  refunded: boolean;
}

export interface DeviceRecord {
  deviceId: string;
  label: string;
  platform: string;
  lastActiveUtc: string;
}

export interface PolarProductSpec {
  productId: 'collector_monthly' | 'pro_monthly' | 'pack_15' | 'pack_50';
  name: string;
  credits: number;
  priceUsd: string;
  billingCadence: string;
  planName: 'Pay-As-You-Go' | 'Collector Monthly' | 'Investigator Pro';
  maxCardsPerSession: number;
  highlightNote: string;
}

export const POLAR_PRODUCTS: Record<PolarProductSpec['productId'], PolarProductSpec> = {
  collector_monthly: {
    productId: 'collector_monthly',
    name: 'Collector Pass',
    credits: 25,
    priceUsd: '$9.00',
    billingCadence: 'per month',
    planName: 'Collector Monthly',
    maxCardsPerSession: 200,
    highlightNote: 'Rolls over up to 50 credits / 2 devices',
  },
  pro_monthly: {
    productId: 'pro_monthly',
    name: 'Investigator Pro',
    credits: 80,
    priceUsd: '$19.00',
    billingCadence: 'per month',
    planName: 'Investigator Pro',
    maxCardsPerSession: 220,
    highlightNote: 'Priority Flash glare OCR / rolls over up to 160 / 3 devices',
  },
  pack_15: {
    productId: 'pack_15',
    name: '15-Credit Mailday Pack',
    credits: 15,
    priceUsd: '$7.99',
    billingCadence: 'One-time',
    planName: 'Pay-As-You-Go',
    maxCardsPerSession: 200,
    highlightNote: 'Never expires / works standalone or as top-up',
  },
  pack_50: {
    productId: 'pack_50',
    name: '50-Credit Vault Pack',
    credits: 50,
    priceUsd: '$19.99',
    billingCadence: 'One-time',
    planName: 'Pay-As-You-Go',
    maxCardsPerSession: 220,
    highlightNote: 'Never expires / seasonal set-release reserve',
  },
};

export class CreditStore {
  private creditsRemaining: number;
  private isTrialTier: boolean;
  private planName: CreditAccountState['planName'];
  private accountEmail: string;
  private readonly maxDevices = 3;
  private readonly activeDevicesMap = new Map<string, DeviceRecord>();
  private readonly reservations = new Map<string, CreditReservation>();
  private readonly processedPolarOrders = new Set<string>();
  private readonly transactions: CreditAccountState['recentTransactions'] = [];

  constructor(initialCredits = 3, accountEmail = 'collector@croaghunt.local') {
    this.creditsRemaining = initialCredits;
    this.isTrialTier = true;
    this.planName = 'Starter Trial';
    this.accountEmail = accountEmail;
    this.transactions.push({
      id: `tx_${crypto.randomBytes(4).toString('hex')}`,
      type: 'TRIAL_GRANT',
      delta: initialCredits,
      label: 'Email-verified starter trial credits',
      timestampUtc: new Date().toISOString(),
    });
  }

  public setAccountEmail(email: string): void {
    const trimmed = email.trim();
    if (trimmed.length > 0 && trimmed.length <= 180) {
      this.accountEmail = trimmed;
    }
  }

  public getState(): CreditAccountState {
    return {
      accountEmail: this.accountEmail,
      creditsRemaining: this.creditsRemaining,
      isTrialTier: this.isTrialTier,
      planName: this.planName,
      activeDevices: Math.max(1, this.activeDevicesMap.size),
      maxDevices: this.maxDevices,
      recentTransactions: [...this.transactions].slice(0, 12),
    };
  }

  public listDevices(): DeviceRecord[] {
    return Array.from(this.activeDevicesMap.values());
  }

  public revokeDevice(deviceId: string): boolean {
    return this.activeDevicesMap.delete(deviceId);
  }

  public getReservation(sessionId: string): CreditReservation | undefined {
    return this.reservations.get(sessionId);
  }

  public reserveCredit(
    sessionId: string,
    deviceId: string,
    platform = 'Desktop Web',
    options?: { unmetered?: boolean }
  ):
    | { ok: true; reservation: CreditReservation; creditsRemaining: number; unmetered: boolean }
    | { ok: false; status: 402 | 403; error: string } {
    // Device activation cap (max 3 devices)
    if (!this.activeDevicesMap.has(deviceId)) {
      if (this.activeDevicesMap.size >= this.maxDevices) {
        return {
          ok: false,
          status: 403,
          error: `Device activation cap reached (maximum ${this.maxDevices} devices per account).`,
        };
      }
      this.activeDevicesMap.set(deviceId, {
        deviceId,
        label: deviceId.startsWith('croaghunt-') ? 'Croaghunt Desktop' : `Device ${deviceId.slice(0, 16)}`,
        platform,
        lastActiveUtc: new Date().toISOString(),
      });
    } else {
      const existingDev = this.activeDevicesMap.get(deviceId)!;
      existingDev.lastActiveUtc = new Date().toISOString();
    }

    // Idempotent check for active non-refunded reservation on same session
    const existing = this.reservations.get(sessionId);
    if (existing && !existing.refunded) {
      return {
        ok: true,
        reservation: existing,
        creditsRemaining: this.creditsRemaining,
        unmetered: Boolean(options?.unmetered),
      };
    }

    // Unmetered mode when explicitly authenticated with local_builtin (Own Server Environment Key)
    if (options?.unmetered) {
      const reservation: CreditReservation = {
        sessionId,
        deviceId,
        reservedAtUtc: new Date().toISOString(),
        wasTrialCredit: false,
        refunded: false,
      };
      this.reservations.set(sessionId, reservation);
      return {
        ok: true,
        reservation,
        creditsRemaining: this.creditsRemaining,
        unmetered: true,
      };
    }

    if (this.creditsRemaining < 1) {
      return {
        ok: false,
        status: 402,
        error:
          'Insufficient Verification Credits. Purchase a Credit Pack or Monthly Pro subscription, or switch to Own Server Key mode.',
      };
    }

    // Atomic deduction
    this.creditsRemaining -= 1;
    const reservation: CreditReservation = {
      sessionId,
      deviceId,
      reservedAtUtc: new Date().toISOString(),
      wasTrialCredit: this.isTrialTier,
      refunded: false,
    };
    this.reservations.set(sessionId, reservation);
    this.transactions.unshift({
      id: `tx_${crypto.randomBytes(4).toString('hex')}`,
      type: 'RESERVE',
      delta: -1,
      label: `Reserved for Verification Session ${sessionId.slice(0, 8)}`,
      timestampUtc: reservation.reservedAtUtc,
    });

    return {
      ok: true,
      reservation,
      creditsRemaining: this.creditsRemaining,
      unmetered: false,
    };
  }

  public refundCredit(sessionId: string, reason: string): boolean {
    const existing = this.reservations.get(sessionId);
    if (!existing || existing.refunded) {
      return false;
    }
    existing.refunded = true;
    this.creditsRemaining += 1;
    this.transactions.unshift({
      id: `tx_${crypto.randomBytes(4).toString('hex')}`,
      type: 'REFUND',
      delta: 1,
      label: `Auto-refund (${reason})`,
      timestampUtc: new Date().toISOString(),
    });
    return true;
  }

  public fulfillPolarPurchase(params: {
    productId: PolarProductSpec['productId'];
    orderId: string;
  }): { credited: number; alreadyProcessed: boolean; state: CreditAccountState } {
    if (this.processedPolarOrders.has(params.orderId)) {
      return { credited: 0, alreadyProcessed: true, state: this.getState() };
    }
    const spec = POLAR_PRODUCTS[params.productId];
    this.processedPolarOrders.add(params.orderId);
    this.creditsRemaining += spec.credits;
    this.isTrialTier = false;
    this.planName = spec.planName;
    this.transactions.unshift({
      id: `tx_${crypto.randomBytes(4).toString('hex')}`,
      type: 'PURCHASE',
      delta: spec.credits,
      label: `Polar.sh: ${spec.name}`,
      timestampUtc: new Date().toISOString(),
    });
    return { credited: spec.credits, alreadyProcessed: false, state: this.getState() };
  }
}
