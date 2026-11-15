export type PartnerStatusKind =
  | 'available'
  | 'cool_down'
  | 'unavailable'
  | 'reply_by';

export interface PartnerStatus {
  user_id: string;
  kind: PartnerStatusKind;
  created_at: string;
  expires_at: string;
}

export interface PartnerStatusCollection {
  mine: PartnerStatus | null;
  partner: PartnerStatus | null;
}

export interface PartnerStatusTransport {
  load: () => Promise<PartnerStatusCollection>;
  set: (
    kind: PartnerStatusKind,
    expiresAt?: string,
  ) => Promise<PartnerStatus>;
  clear: () => Promise<void>;
}
