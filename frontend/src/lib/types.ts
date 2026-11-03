export type EmailStatus = "SCHEDULED" | "RATE_LIMITED" | "SENDING" | "SENT" | "FAILED";
export type ListType = "scheduled" | "sent";

export interface SenderRef {
  name: string;
  email: string;
}

export interface EmailListItem {
  id: string;
  recipient: string;
  subject: string;
  preview: string;
  status: EmailStatus;
  scheduledAt: string;
  sentAt: string | null;
  error: string | null;
  sender: SenderRef;
}

export interface EmailDetail extends Omit<EmailListItem, "preview"> {
  body: string;
  messageId: string | null;
  previewUrl: string | null;
  createdAt: string;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface EmailCounts {
  scheduled: number;
  sent: number;
}

export interface Sender extends SenderRef {
  id: string;
  sentThisHour: number;
}

export interface SendersResponse {
  senders: Sender[];
  limits: {
    maxPerHourPerSender: number;
    maxCampaignHourlyLimit: number;
    minDelayBetweenEmailsMs: number;
    maxRecipients: number;
  };
}

export interface SchedulePayload {
  senderId: string;
  subject: string;
  body: string;
  recipients: string[];
  startTime: string;
  delayBetweenEmailsSec: number;
  hourlyLimit: number;
}

export interface ScheduleResponse {
  campaignId: string;
  count: number;
  firstSendAt: string;
}

export interface SlackStatus {
  configured: boolean;
  connected: boolean;
  teamName?: string;
  channel?: string;
}
